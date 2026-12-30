"""Past papers guide question style. Only a lecture can support an answer."""
import re
from itertools import zip_longest

from django.db.models import Q

from .models import DocumentKind, PersonalDocument, PersonalSection, Slide
from .services.document_extraction import is_complete, source_key

MAX_PAPERS = 4


def personal_scopes(source):
    # Follow only the owner's path, from the most specific level to its subject.
    path = []
    pk = source.section_id
    for _ in range(4):
        if not pk:
            break
        section = PersonalSection.objects.filter(pk=pk, owner_id=source.owner_id).first()
        if not section:
            return []
        if section.kind != 'topic':
            path.append(pk)
        pk = section.parent_id
    return path if not pk else []


def class_papers(slide):
    if not slide.class_group_id or not slide.subject_id:
        return Slide.objects.none()
    levels = Q(block=None, sub_block=None)
    if slide.block_id:
        levels |= Q(block_id=slide.block_id, block__subject_id=slide.subject_id, sub_block=None)
        if slide.sub_block_id:
            levels |= Q(block_id=slide.block_id, block__subject_id=slide.subject_id,
                        sub_block_id=slide.sub_block_id, sub_block__block_id=slide.block_id)
    return Slide.objects.filter(levels, document_kind=DocumentKind.PAST, class_group_id=slide.class_group_id,
        subject_id=slide.subject_id, subject__class_group_id=slide.class_group_id, topic=None
    ).filter(Q(asset=None) | Q(asset__class_group_id=slide.class_group_id))


def excerpts(rows):
    for row in rows.iterator(chunk_size=1):
        if isinstance(row, Slide):
            data = getattr(getattr(row, 'content', None), 'content_data', {}) or {}
            if (data.get('text_extraction') or {}).get('source_key') != source_key(row):
                continue
        else:
            data = row.content_data
        if not is_complete(data):
            continue
        pages = [' '.join((p.get('text') or p.get('content') or '').split()) for p in data['pages']]
        pages = [p for p in pages if len(p) >= 12]
        if not pages:
            continue
        selected = sorted({0, len(pages) // 2, len(pages) - 1})
        example = ' … '.join(pages[i][:900 // len(selected)] for i in selected)
        yield re.sub(r'\[Page \d+\]', '', example)


def paper_examples(source):
    """Sample one paper per applicable level before filling with recent papers."""
    if isinstance(source, PersonalDocument) and source.document_kind == DocumentKind.SLIDES:
        papers = PersonalDocument.objects.filter(owner_id=source.owner_id, document_kind=DocumentKind.PAST,
            content_data__text_extraction__status='complete')
        levels = [papers.filter(section_id=pk).order_by('-updated', 'pk') for pk in personal_scopes(source)]
    elif isinstance(source, Slide) and source.document_kind == DocumentKind.SLIDES:
        papers = class_papers(source).filter(content__content_data__text_extraction__status='complete'
            ).select_related('content').order_by('-created_at', 'pk')
        levels = [papers.filter(sub_block__isnull=False), papers.filter(sub_block=None, block__isnull=False),
                  papers.filter(block=None)]
    else:
        return []
    result = []
    for batch in zip_longest(*(excerpts(rows) for rows in levels)):
        for example in batch:
            if example and example not in result:
                result.append(example)
                if len(result) == MAX_PAPERS:
                    return result
    return result


def repeats_paper(stem, examples):
    def words(text):
        return ' '.join(re.findall(r'\w+', text.casefold()))
    phrase = words(stem)
    return bool(phrase) and any(phrase in words(example) for example in examples)
