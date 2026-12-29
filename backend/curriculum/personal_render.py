"""Prepare an owner's original with the same isolated renderer as class slides."""
import time
from pathlib import Path
from tempfile import TemporaryDirectory

import cloudinary.utils
from django.db import transaction

from .models import DocumentIndexJob, PersonalDocument, PersonalPageImage
from .services.isolated_rendering import render_document_isolated
from .services.slide_conversion_pipeline import download_source


def render_personal(document, job):
    from .document_index import IndexUnavailable
    url = cloudinary.utils.private_download_url(
        document.public_id, '', resource_type='raw', type='authenticated',
        attachment=True, expires_at=int(time.time()) + 900)
    with TemporaryDirectory(prefix='emby-render-') as folder:
        original = Path(folder) / ('original.' + document.file_type)
        download_source(url, original)
        rendered = render_document_isolated(original, document.file_type, folder, timeout=330)
        pages = rendered['pages']
        paths = rendered['image_paths']
        if not 1 <= len(pages) <= 2000 or len(paths) != len(pages):
            raise IndexUnavailable('invalid_document')
        # PDF.js already shows the original PDF. Only stage scans for the worker.
        # Keep Office previews with their owner so page citations match the screen.
        previews = [(p['page_number'], Path(path)) for p, path in zip(pages, paths)
                    if document.file_type != 'pdf' or p['extraction_status'] not in ('complete', 'blank')]
        if sum(path.stat().st_size for _, path in previews) > 150 * 1024**2:
            raise IndexUnavailable('preview_too_large')
        with transaction.atomic():
            current = PersonalDocument.objects.select_for_update().filter(
                pk=document.pk, owner_id=document.owner_id, public_id=document.public_id).first()
            if not current or not DocumentIndexJob.objects.select_for_update().filter(
                    pk=job.pk, personal=current, status='running', lease_token=job.lease_token).exists():
                return None
            current.images.all().delete()
            for number, path in previews:
                PersonalPageImage.objects.create(document=current, number=number, jpeg=path.read_bytes())
            current.content_data = {'pages': pages, 'text_extraction': rendered['text_extraction']}
            current.pages = len(pages)
            current.page = min(current.page, current.pages)
            current.save(update_fields=['content_data', 'pages', 'page'])
            return current.content_data
