"""Scope and validate one confirmed folder item. Never trust a preview as authority."""
import hashlib
import json
import uuid

from django.utils.text import slugify
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from accounts.permissions import can_manage_class
from .class_access import upload_class, visible
from .content_permissions import CanWriteUploadedContent
from .models import Block, DocumentKind, PersonalDocument, PersonalSection, Slide, Subject, SubBlock
from .personal_documents import owner

LEVELS = ('subject', 'block', 'sub-block')


def file_digest(upload):
    digest = hashlib.sha256()
    try:
        upload.seek(0)
        for chunk in upload.chunks():
            digest.update(chunk)
    finally:
        upload.seek(0)
    return digest.hexdigest()


class DuplicateFile(APIException):
    status_code = 409
    default_detail = {'code': 'duplicate_file', 'detail': 'This file is already in this library.'}


class Target(serializers.Serializer):
    scope = serializers.ChoiceField(choices=['personal', 'class'])
    user_id = serializers.IntegerField()
    class_group = serializers.IntegerField(required=False, allow_null=True)


class Part(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    id = serializers.CharField(max_length=64, required=False, allow_null=True)


class Destination(Target):
    path = serializers.ListField(child=Part(), min_length=1, max_length=3)
    digest = serializers.RegexField(r'^[a-f0-9]{64}$')


class Library:
    def __init__(self, request, target):
        self.user = request.user
        self.group = None
        if target['user_id'] != self.user.pk:
            raise PermissionDenied('Sign in again to import this folder.')
        if target['scope'] == 'class':
            if not CanWriteUploadedContent().has_permission(request, None):
                raise PermissionDenied()
            self.group = upload_class(self.user)
            if target.get('class_group') != self.group.pk:
                raise PermissionDenied('Your class changed. Start a new import.')
            self.can_create = can_manage_class(self.user.profile)
        else:
            owner(request)
            if target.get('class_group') is not None:
                raise ValidationError('Choose a private destination.')
            self.can_create = True

    def duplicates(self, hashes):
        rows = (visible(Slide, self.user) if self.group else
                PersonalDocument.objects.filter(owner=self.user))
        return set(rows.filter(source_digest__in=hashes).values_list('source_digest', flat=True))

    def children(self, level, parent):
        if not self.group:
            return PersonalSection.objects.filter(owner=self.user, kind=LEVELS[level], parent=parent)
        if level == 0:
            return Subject.objects.filter(class_group=self.group)
        return parent.blocks.all() if level == 1 else parent.sub_blocks.all()

    def paths(self):
        """Return only complete paths, including the subject and block choices themselves."""
        result = []
        parents = {None: []}
        for level, kind in enumerate(LEVELS):
            if self.group:
                model = (Subject, Block, SubBlock)[level]
                parent = ('class_group_id', 'subject_id', 'block_id')[level]
                rows = visible(model, self.user).values_list('pk', 'name', parent)
            else:
                rows = PersonalSection.objects.filter(owner=self.user, kind=kind).values_list('pk', 'name', 'parent_id')
            children = {}
            for key, name, parent_id in rows.order_by('name', 'pk'):
                prefix = parents.get(parent_id if level else None)
                if prefix is not None:
                    path = [*prefix, {'id': str(key), 'name': name}]
                    children[key] = path
                    result.append(path)
            parents = children
        return result


class Placement:
    def __init__(self, request, scope, digest, document_kind):
        try:
            raw = json.loads(request.data['folder'])
        except (TypeError, ValueError):
            raise ValidationError('Invalid folder selection.')
        form = Destination(data=raw)
        form.is_valid(raise_exception=True)
        target = form.validated_data
        if target['scope'] != scope or target['digest'] != digest:
            raise ValidationError('The file or destination changed. Review the folder again.')
        self.library = Library(request, target)
        self.digest = digest
        self.path = target['path']
        if scope == 'class' and document_kind != DocumentKind.PAST and len(self.path) < 2:
            raise ValidationError('Select a block for class slides.')
        for part in self.path:
            if not part.get('id') and not self.library.can_create:
                raise PermissionDenied('Only class heads can add curriculum sections.')
            name = part['name']
            if (name in ('.', '..') or '/' in name or '\\' in name or
                    (scope == 'class' and len(name) > 100)):
                raise ValidationError('Check the curriculum section names.')
        self.resolve(commit=False)

    def resolve(self, *, commit=True):
        """Check before storage. Lock only for the short final database transaction.

        Another file in the same batch may already have created the requested
        path, or a previous request may have succeeded despite a lost response.
        """
        library = self.library
        if commit:
            target = library.group or library.user
            type(target).objects.select_for_update().get(pk=target.pk)
        if library.duplicates([self.digest]):
            raise DuplicateFile()
        result = {}
        parent = None
        for level, part in enumerate(self.path):
            rows = library.children(level, parent)
            if part.get('id'):
                key = part['id']
                if not library.group:
                    key = serializers.UUIDField().run_validation(key)
                row = rows.filter(pk=key, name=part['name']).first()
                if not row:
                    raise ValidationError('This curriculum has changed. Review the folder again.')
            else:
                matches = list(rows.filter(name__iexact=part['name'])[:2])
                if len(matches) > 1:
                    raise ValidationError('More than one section has this name. Choose an existing section.')
                if matches:
                    row = matches[0]
                elif not commit:
                    if any(p.get('id') for p in self.path[level+1:]):
                        raise ValidationError('Select a valid curriculum path.')
                    break
                elif library.group:
                    model = (Subject, Block, SubBlock)[level]
                    relation = ('class_group', 'subject', 'block')[level]
                    key = (slugify(part['name'])[:16] or 'section') + '-' + uuid.uuid4().hex
                    row = model.objects.create(pk=key, name=part['name'], **{relation: parent or library.group})
                else:
                    row = PersonalSection.objects.create(owner=library.user, name=part['name'],
                                                         parent=parent, kind=LEVELS[level])
            parent = row
            result[LEVELS[level].replace('-', '_')] = row
        return result if library.group else parent
