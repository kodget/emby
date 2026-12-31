"""Only an authenticated owner can list, retrieve or remove these originals."""
import logging
import uuid

import cloudinary.uploader
import cloudinary.utils
import requests
from django.db import transaction
from django.http import HttpResponse, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import DocumentKind, PersonalDocument, PersonalSection
from .private_media import PrivateMediaResponseMixin
from .slide_uploads import validate_slide_file

logger = logging.getLogger(__name__)


class PersonalFile(serializers.ModelSerializer):
    class Meta:
        model = PersonalDocument
        fields = ('id', 'title', 'file_type', 'size', 'pages', 'page', 'updated', 'section', 'document_kind')
        read_only_fields = fields


class SectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonalSection
        fields = ('id', 'kind', 'name', 'parent')

    def get_fields(self):
        fields = super().get_fields()
        fields['parent'].queryset = PersonalSection.objects.filter(owner=self.context['request'].user)
        return fields

    def validate(self, attrs):
        if self.instance and set(attrs) != {'name'}:
            raise ValidationError('Only the name can change.')
        parent = attrs.get('parent') if not self.instance else self.instance.parent
        kind = attrs.get('kind') if not self.instance else self.instance.kind
        allowed = {None: ('subject',), 'subject': ('block',), 'block': ('sub-block', 'topic'),
                   'sub-block': ('topic',)}
        if kind not in allowed.get(parent.kind if parent else None, ()):
            raise ValidationError('Choose a valid curriculum level.')
        existing = PersonalSection.objects.filter(owner=self.context['request'].user, parent=parent,
                                                   name__iexact=attrs['name'], kind=kind)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise ValidationError('That name is already in this section.')
        return attrs


def owner(request):
    user = request.user
    if not user.is_active or not getattr(getattr(user, 'profile', None), 'onboarding_completed', False):
        raise PermissionDenied()
    return user


class PersonalCurriculum(PrivateMediaResponseMixin, viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = SectionSerializer
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']
    pagination_class = None
    lookup_value_regex = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'

    def get_queryset(self):
        return PersonalSection.objects.filter(owner=owner(self.request))

    def perform_create(self, serializer):
        serializer.save(owner=owner(self.request))


class StorageError(APIException):
    status_code = 503
    default_detail = 'Your private file could not be accessed. Please try again.'


class PersonalDocuments(PrivateMediaResponseMixin, viewsets.ViewSet):
    permission_classes = [IsAuthenticated]
    lookup_value_regex = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'

    def owned(self):
        return PersonalDocument.objects.filter(owner=owner(self.request))

    def placement(self, value, kind):
        section = self.section(value)
        if kind == DocumentKind.PAST and (not section or section.kind not in ('subject', 'block', 'sub-block')):
            raise ValidationError('Choose a subject, block or sub-block for past questions.')
        return section

    def section(self, value):
        if value is None or value == '':
            return None
        key = serializers.UUIDField().run_validation(value)
        return get_object_or_404(PersonalSection, pk=key, owner=owner(self.request))

    @action(detail=True, methods=['get', 'post'])
    def study(self, request, pk=None):
        from .document_study import study_response
        return study_response(request, get_object_or_404(self.owned(), pk=pk))

    @action(detail=True, methods=['get'], url_path=r'preview/(?P<number>[0-9]{1,4})')
    def preview(self, request, pk=None, number=None):
        document = get_object_or_404(self.owned().exclude(file_type='pdf'), pk=pk)
        image = get_object_or_404(document.images, number=int(number))
        return HttpResponse(bytes(image.jpeg), content_type='image/jpeg')

    def list(self, request):
        return Response(PersonalFile(self.owned().defer('content_data', 'study'), many=True).data)

    def create(self, request):
        self.owned()
        class Upload(serializers.Serializer):
            document_kind = serializers.ChoiceField(choices=DocumentKind.choices, default=DocumentKind.SLIDES)
            file = serializers.FileField()
            title = serializers.CharField(max_length=200)
            pages = serializers.IntegerField(min_value=1, max_value=2000)

        if set(request.data) - {'file', 'title', 'pages', 'section', 'document_kind', 'folder'}:
            raise ValidationError('A personal document cannot be assigned to a class or another owner.')
        form = Upload(data=request.data)
        form.is_valid(raise_exception=True)
        data = dict(form.validated_data)
        from .folder_import import Placement, file_digest
        file = data.pop('file')
        kind = validate_slide_file(file)
        data['source_digest'] = file_digest(file)
        placement = None
        if 'folder' in request.data:
            if 'section' in request.data:
                raise ValidationError('Choose one destination.')
            placement = Placement(request, 'personal', data['source_digest'], data['document_kind'])
        else:
            data['section'] = self.placement(request.data.get('section'), data['document_kind'])
        identity = f'emby/personal/{uuid.uuid4().hex}.{kind}'
        try:
            result = cloudinary.uploader.upload(file, public_id=identity, resource_type='raw',
                                                type='authenticated', overwrite=False, timeout=120)
            if (result.get('public_id') != identity or result.get('type') != 'authenticated'
                    or result.get('resource_type') != 'raw' or result.get('existing')):
                raise StorageError()
        except Exception:
            raise StorageError() from None
        try:
            from .document_index import request_index
            with transaction.atomic():
                if placement:
                    data['section'] = placement.resolve()
                row = PersonalDocument.objects.create(owner=request.user, file_type=kind,
                                                      size=file.size, public_id=identity, **data)
                request_index(row, requested=True)
        except Exception:
            self.remove_original(identity)
            raise
        return Response(PersonalFile(row).data, status=status.HTTP_201_CREATED)

    def retrieve(self, request, pk=None):
        row = get_object_or_404(self.owned(), pk=pk)
        # Stream the bytes only after checking ownership. No provider URL or key in the client.
        try:
            url = cloudinary.utils.private_download_url(row.public_id, '', resource_type='raw',
                                                        type='authenticated', attachment=True)
            upstream = requests.get(url, stream=True, timeout=(5, 90))
            if upstream.status_code != 200:
                upstream.close()
                raise StorageError()
        except Exception:
            raise StorageError() from None
        def chunks():
            try:
                yield from upstream.iter_content(65536)
            finally:
                upstream.close()
        response = StreamingHttpResponse(chunks(), content_type='application/octet-stream')
        response['Content-Disposition'] = 'attachment'
        response['X-Content-Type-Options'] = 'nosniff'
        return response

    def partial_update(self, request, pk=None):
        row = get_object_or_404(self.owned(), pk=pk)
        if set(request.data) == {'section'}:
            row.section = self.placement(request.data['section'], row.document_kind)
            row.save(update_fields=['section'])
            return Response(PersonalFile(row).data)
        page = request.data.get('page')
        if set(request.data) != {'page'} or type(page) is not int or not 1 <= page <= row.pages:
            raise ValidationError('Choose a page in this document.')
        row.page = page
        row.save(update_fields=['page', 'updated'])
        return Response(PersonalFile(row).data)

    @staticmethod
    def remove_original(identity):
        try:
            result = cloudinary.uploader.destroy(identity, resource_type='raw', type='authenticated', invalidate=True)
            if result.get('result') not in ('ok', 'not found'):
                raise StorageError()
        except Exception:
            logger.warning('Removal of a personal document failed.')
            raise StorageError() from None

    @transaction.atomic
    def destroy(self, request, pk=None):
        row = get_object_or_404(self.owned().select_for_update(), pk=pk)
        self.remove_original(row.public_id)
        row.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
