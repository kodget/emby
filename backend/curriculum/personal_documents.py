"""Only an authenticated owner can list, retrieve or remove these originals."""
import logging
import uuid

import cloudinary.uploader
import cloudinary.utils
import requests
from django.db import transaction
from django.http import StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status, viewsets
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import PersonalDocument
from .private_media import PrivateMediaResponseMixin
from .slide_uploads import validate_slide_file

logger = logging.getLogger(__name__)


class PersonalFile(serializers.ModelSerializer):
    class Meta:
        model = PersonalDocument
        fields = ('id', 'title', 'file_type', 'size', 'pages', 'page', 'updated')
        read_only_fields = fields


class StorageError(APIException):
    status_code = 503
    default_detail = 'Your private file could not be accessed. Please try again.'


class PersonalDocuments(PrivateMediaResponseMixin, viewsets.ViewSet):
    permission_classes = [IsAuthenticated]
    lookup_value_regex = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'

    def owned(self):
        user = self.request.user
        if not user.is_active or not getattr(getattr(user, 'profile', None), 'onboarding_completed', False):
            raise PermissionDenied()
        return PersonalDocument.objects.filter(owner=user)

    def list(self, request):
        return Response(PersonalFile(self.owned(), many=True).data)

    def create(self, request):
        self.owned()
        class Upload(serializers.Serializer):
            file = serializers.FileField()
            title = serializers.CharField(max_length=200)
            pages = serializers.IntegerField(min_value=1, max_value=2000)

        if set(request.data) - {'file', 'title', 'pages'}:
            raise ValidationError('A personal document cannot be assigned to a class or another owner.')
        form = Upload(data=request.data)
        form.is_valid(raise_exception=True)
        data = dict(form.validated_data)
        file = data.pop('file')
        kind = validate_slide_file(file)
        if kind not in ('pdf', 'pptx', 'docx'):
            raise ValidationError('Use a PDF, PPTX or DOCX file.')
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
            row = PersonalDocument.objects.create(owner=request.user, file_type=kind,
                                                  size=file.size, public_id=identity, **data)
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
