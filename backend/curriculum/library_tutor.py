"""Bounded, class-scoped retrieval over every processed upload in the library."""
import heapq
import re
from .class_access import visible
from .models import SlideContent, SlideDeck, SlidePage


def library_context(user, query, *, slide_filters=None, matching_only=False, source_limit=4, personal=False):
    terms = set(re.findall(r"[a-z0-9]{3,}", query.lower())) - {
        'the', 'and', 'for', 'that', 'this', 'with', 'what', 'how', 'explain', 'please',
    }
    candidates, sequence, documents = [], 0, set()

    def consider(kind, pk, title, page, text, *, assigned_slide=None):
        nonlocal sequence
        if not isinstance(text, str) or not text.strip():
            return
        documents.add((kind, pk))
        for start in range(0, len(text), 1800):
            excerpt = text[start:start + 2200]
            words = set(re.findall(r"[a-z0-9]{3,}", (title + ' ' + excerpt).lower()))
            score = len(terms & words)
            if matching_only:
                if not score:
                    continue
                # A lecture title matches every page. Prefer pages discussing the topic.
                body = set(re.findall(r"[a-z0-9]{3,}", excerpt.lower()))
                score = (score, len(terms & body))
            sequence += 1
            entry = (score, -sequence, {'kind': kind, 'id': str(pk), 'title': title,
                                      'page': page, 'text': excerpt})
            if matching_only:
                # An assigned PDF can also appear as a curriculum slide.
                key = ('slide', str(assigned_slide)) if assigned_slide else (kind, str(pk))
                entry[2]['document_key'] = key
                same = next((i for i, item in enumerate(candidates)
                             if item[2]['document_key'] == key), None)
                if same is not None:
                    if entry[:2] > candidates[same][:2]:
                        candidates[same] = entry
                        heapq.heapify(candidates)
                    continue
            if len(candidates) < (source_limit if matching_only else 12):
                heapq.heappush(candidates, entry)
            elif entry[:2] > candidates[0][:2]:
                heapq.heapreplace(candidates, entry)

    if personal:
        # Personal and class candidates never share the same search.
        from .models import PersonalDocument
        from .services.document_extraction import is_complete
        own = PersonalDocument.objects.filter(owner=user).only('id', 'title', 'content_data')
        for doc in own.iterator(chunk_size=10):
            if is_complete(doc.content_data):
                for page in doc.content_data['pages']:
                    consider('personal', doc.pk, doc.title, page['page_number'], page.get('text'))
    else:
        contents = visible(SlideContent, user).select_related('slide').order_by('slide_id')
        if matching_only:
            contents = contents.filter(is_extracted=True)
        if slide_filters:
            contents = contents.filter(**{'slide__' + key: value for key, value in slide_filters.items()})
        for content in contents.iterator():
            data = content.content_data if isinstance(content.content_data, dict) else {}
            pages = data.get('pages', [])
            readable = [(i, p) for i, p in enumerate(pages, 1)
                        if isinstance(p, dict) and (p.get('text') or p.get('extracted_text'))] if isinstance(pages, list) else []
            if readable:
                for index, page in readable:
                    consider('slide', content.slide_id, content.slide.title,
                             page.get('page_number', page.get('slide_number', index)),
                             page.get('text') or page.get('extracted_text'))
            else:
                consider('slide', content.slide_id, content.slide.title, None, data.get('text', ''))
        pages = SlidePage.objects.filter(deck__in=visible(SlideDeck, user).filter(
            processing_status='completed')).select_related('deck').order_by('deck_id', 'slide_number')
        if slide_filters:
            # Assigned documents are already represented by their curriculum SlideContent.
            pages = pages.none()
        for page in pages.iterator():
            consider('deck', page.deck_id, page.deck.title, page.slide_number, page.extracted_text,
                     assigned_slide=page.deck.curriculum_slide_id)
    sources, excerpts = [], []
    for index, (_, _, row) in enumerate(sorted(candidates, reverse=True), 1):
        excerpts.append(f"[{index}] {row['title']}" + (f" — Page {row['page']}" if row['page'] else '') + '\n' + row.pop('text'))
        row.pop('document_key', None)
        row['citation'] = index
        sources.append(row)
    return '\n\n'.join(excerpts), sources, len(documents)
