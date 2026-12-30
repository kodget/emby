"""Page-grounded study sets for private files and standalone class decks.

Access is checked by the reader view before entry. Never accept text, image URLs,
membership or ownership from the client, or publish private material to class banks.
"""
import hashlib
import logging
import re
from types import SimpleNamespace

from django.db import transaction
from rest_framework import serializers
from rest_framework.response import Response

from credits.services import CreditManager, InsufficientCreditsError
from learning.bank_sources import evidence
from learning.generation import valid_row
from learning.source_sampling import assessment_source
from . import document_index as index, llm, youtube_service
from .ai_service import slide_ai
from .class_access import visible
from .models import DeckReadingProgress, DocumentKind, PersonalDocument, SlideDeck
from .past_questions import paper_examples
from .services.ai_flashcard_generator import AIFlashcardGenerator
from .services.ai_question_generator import AIQuestionGenerator
from .services.document_extraction import content_text, is_complete

logger = logging.getLogger(__name__)
ACTIONS = {'chat': 'CHAT', 'resources': 'GENERATE_RESOURCES',
           'quiz': 'GENERATE_MCQ', 'theory': 'GENERATE_THEORY', 'flashcards': 'GENERATE_FLASHCARDS'}


class StudyRequest(serializers.Serializer):
    action = serializers.ChoiceField(choices=[*ACTIONS, 'retry', 'review'])
    count = serializers.IntegerField(min_value=1, max_value=5, default=5)
    page = serializers.IntegerField(min_value=1, max_value=2000, default=1)
    message = serializers.CharField(max_length=4000, required=False)
    item = serializers.IntegerField(required=False)
    known = serializers.BooleanField(required=False)
    retry_missing = serializers.BooleanField(default=False)


def version(data):
    return hashlib.sha256(content_text(data).encode()).hexdigest()


def saved(record, digest):
    if record and record.study.get('version') == digest:
        return record.study
    # Personal originals are immutable. Early page conversations can outlive
    # OCR of the other pages. Generated sets always require matching content.
    if isinstance(record, PersonalDocument) and record.study.get('history'):
        return {'version': digest, 'history': record.study['history']}
    return {'version': digest}


def locked_record(user, source, digest, *, page_chat=False):
    if isinstance(source, PersonalDocument):
        current = PersonalDocument.objects.select_for_update().get(pk=source.pk, owner=user)
        if page_chat and current.public_id == source.public_id:
            return current
        record = current
    else:
        current = visible(SlideDeck, user).select_for_update(of=('self',)).get(pk=source.pk)
        record, _ = DeckReadingProgress.objects.select_for_update().get_or_create(user=user, deck=current)
    if version(index.source_data(current)) != digest:
        raise ValueError('The document changed during preparation.')
    return record


def generate_items(action, text, title, existing, count, examples=None):
    sample = assessment_source(text, count=count, used_pages=[row['page'] for row in existing])
    if not sample:
        raise ValueError('No usable passages.')
    slide = SimpleNamespace(subject=None, title=title)
    avoid = [row['question'] for row in existing[-20:]]
    flash = action == 'flashcards'
    if flash:
        rows, tokens = AIFlashcardGenerator.generate_flashcards_from_text(
            sample, slide, None, count, return_usage=True, exclude_fronts=avoid, cite=True)
    else:
        usage = []
        generate = (AIQuestionGenerator.generate_theory_from_text if action == 'theory'
                    else AIQuestionGenerator.generate_mcqs_from_text)
        rows = generate(
            sample, slide, SimpleNamespace(name=title), count, 'medium', on_usage=usage.append,
            exclude_questions=avoid, past_questions=examples)
        tokens = sum(usage)
    items = []
    seen = {item['id'] for item in existing}
    for row in rows:
        citation = evidence(row, sample)
        if not citation or row.get('needs_review') is not False:
            continue
        if flash:
            question, answer, options = row['front'], row['back'], []
        elif action == 'theory':
            if not valid_row(row, 'theory', 'medium'):
                continue
            question, answer, options = row['question_text'], row['ideal_answer'], []
        else:
            if not valid_row(row, 'mcq', 'medium'):
                continue
            options = [row['option_' + letter].strip() for letter in 'abcd']
            question, answer = row['question_text'], options['ABCD'.index(row['correct_option'])]
        key = action + ' '.join(question.casefold().split())
        item_id = -int(hashlib.sha256(key.encode()).hexdigest()[:12], 16)
        if item_id not in seen:
            items.append({'id': item_id, 'page': citation[0], 'quote': citation[1], 'question': question,
                          'answer': answer, 'options': options, 'explanation': row.get('explanation', '')})
            if action == 'theory':
                items[-1].update(rubric=row['marking_rubric'], marks=row['maximum_marks'])
            seen.add(item_id)
    if not items:
        raise ValueError('No new items with verifiable quotations.')
    return items, tokens


def resources(title, text):
    result = slide_ai.generate_resources({'title': title, 'text': text}, return_usage=True)
    if result.get('error'):
        raise ValueError('Resource generation failed.')
    def clean(key, fields):
        rows = result.get(key)
        if not isinstance(rows, list):
            return []
        return [{field: row[field].strip()[:500] for field in fields if isinstance(row.get(field), str)}
                for row in rows[:5] if isinstance(row, dict) and isinstance(row.get('title'), str)
                and row['title'].strip()]
    books = clean('textbooks', ['title', 'author', 'chapter', 'reason'])
    videos = clean('youtube', ['title', 'query', 'reason'])
    if not books and not videos:
        raise ValueError('No suggestions.')
    if videos and youtube_service.is_configured():
        matches = {}
        for video in videos[:2]:
            for hit in youtube_service.search_videos(video.get('query') or video['title'], max_results=3) or []:
                if re.fullmatch(r'[\w-]{11}', hit.get('video_id', '')):
                    matches[hit['video_id']] = hit
        videos = list(matches.values())[:5] or videos
    return {'books': books, 'videos': videos}, result.get('total_tokens', 0)


def study_response(request, source):
    user = request.user
    personal = isinstance(source, PersonalDocument)
    if not personal and source.processing_status != 'completed':
        return Response({'error': 'Wait for the slide pages to finish loading.'}, status=409)
    params = {}
    if request.method == 'POST':
        form = StudyRequest(data=request.data)
        form.is_valid(raise_exception=True)
        params = form.validated_data
    action = params.get('action')
    paper = personal and source.document_kind == DocumentKind.PAST
    if paper and action in ('quiz', 'theory'):
        return Response({'error': 'Open lecture slides in Practice to use this paper.'}, status=400)
    if action is None or action == 'retry':
        if index.request_index(source, requested=True, force=action == 'retry'):
            source.refresh_from_db()
    data = index.source_data(source)
    digest = version(data)
    record = source if personal else DeckReadingProgress.objects.filter(user=user, deck=source).first()
    study = saved(record, digest)
    ready = is_complete(data)
    examples = []
    if not paper and action in (None, 'retry', 'quiz', 'theory'):
        lecture = source if personal else source.curriculum_slide
        if lecture and (personal or visible(type(lecture), user).filter(pk=lecture.pk).exists()):
            examples = paper_examples(lecture)
    if action is None or action == 'retry':
        return Response({'index': index.status_for(source), 'summary': data.get('text_extraction', {}),
                         'pages': [p.get('text', '') for p in data.get('pages', [])] if personal else [],
                         'ready': ready, 'study': study, 'past_questions': len(examples),
                         'is_paper': paper, 'theory_available': not paper})
    image = None
    text = content_text(data)
    if action == 'chat':
        if not personal or not params.get('message') or params['page'] > len(data.get('pages', [])):
            return Response({'error': 'Choose an available personal page and enter a question.'}, status=400)
        if not ready:
            # Answer from the selected page while the rest is still being indexed.
            page = data['pages'][params['page'] - 1]
            text = content_text({'pages': [page]})
            if page.get('extraction_status') not in {'complete', 'blank'} and llm.supports_vision():
                try:
                    image = index.page_image(source, page)
                except index.IndexUnavailable:
                    pass
            if not text and not image:
                return Response({'error': 'Axo is still reading this page. Try again shortly.'}, status=409)
    if (not ready and action != 'chat') or (not text.strip() and not image):
        return Response({'error': 'Axo needs readable pages first. Check the document status and try again.'},
                        status=409)
    if action == 'review':
        if 'item' not in params or 'known' not in params:
            return Response({'error': 'Select a question or flashcard.'}, status=400)
        with transaction.atomic():
            record = locked_record(user, source, digest)
            study = saved(record, digest)
            for key in ('quiz', 'theory', 'flashcards'):
                for item in study.get(key, []):
                    if item['id'] == params['item']:
                        item['known'] = params['known']
                        record.study = study
                        record.save(update_fields=['study'])
                        return Response(status=204)
        return Response({'error': 'This study item has changed.'}, status=409)
    if action == 'resources' and study.get('resources'):
        if not params['retry_missing'] or all(study['resources'].values()):
            return Response({'study': study})
    try:
        reservation = CreditManager.reserve_credits(user, ACTIONS[action])
    except InsufficientCreditsError as exc:
        return Response({'error': str(exc)}, status=402)
    try:
        if action == 'chat':
            result = slide_ai.chat(params['message'], {'title': source.title, 'text': text,
                'slide_index': params['page'], 'total_slides': len(data['pages'])},
                slide_image_base64=image, conversation_history=study.get('history', []), return_usage=True)
            if result.get('error') or not result.get('response'):
                raise ValueError('No answer.')
            output = [{'role': 'user', 'content': params['message']},
                      {'role': 'assistant', 'content': result['response']}]
            tokens = result.get('total_tokens', 0)
        elif action == 'resources':
            output, tokens = resources(source.title, text)
        else:
            output, tokens = generate_items(action, text, source.title, study.get(action, []), params['count'], examples)
        with transaction.atomic():
            record = locked_record(user, source, digest, page_chat=action == 'chat')
            if personal and action in ('quiz', 'theory') and (
                    record.section_id != source.section_id or paper_examples(record) != examples):
                raise ValueError('Curriculum or matching papers changed.')
            if action == 'chat':
                digest = version(index.source_data(record))
            study = saved(record, digest)
            if action == 'chat':
                study['history'] = (study.get('history', []) + output)[-50:]
            elif action == 'resources':
                previous = study.get('resources', {})
                if previous and not any(output[key] and not previous.get(key) for key in output):
                    raise ValueError('No additional suggestions.')
                study[action] = {key: previous.get(key) or items for key, items in output.items()}
            else:
                known = {row['id'] for row in study.get(action, [])}
                output = [row for row in output if row['id'] not in known]
                if not output:
                    raise ValueError('Duplicate set.')
                study[action] = study.get(action, []) + output
            record.study = study
            record.save(update_fields=['study'])
            CreditManager.commit_usage(user, reservation, tokens)
        return Response({'study': study, 'items': output if action in ('quiz', 'theory', 'flashcards') else [],
                         'response': result['response'] if action == 'chat' else None})
    except Exception as exc:
        logger.warning('Document study failed (%s, %s)', action, type(exc).__name__)
        CreditManager.refund_credits(user, reservation['reserved_amount'], action='REFUND_STUDY_ERROR',
                                     reservation_id=reservation['reservation_id'])
        return Response({'error': 'Axo couldn’t produce a supported result. Your credits were returned. Try again.'},
                        status=502)
