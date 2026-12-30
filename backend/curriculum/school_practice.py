"""Generate a new, private practice attempt without replacing the class bank."""
import logging
import uuid
from datetime import timedelta

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from credits.services import CreditManager, InsufficientCreditsError
from learning.bank_sources import evidence
from learning.generation import extracted_source, normalized_stem, valid_row
from learning.source_sampling import assessment_source
from .class_access import visible
from .models import DocumentKind, Material, QuizAttempt, Slide
from .past_questions import paper_examples
from .practice_scope import resolve
from .services.ai_question_generator import AIQuestionGenerator

logger = logging.getLogger(__name__)
MAX_QUESTIONS = 5


class NoCredits(ValidationError):
    status_code = 402


def lectures(user, scope):
    parents, file, _ = scope
    if isinstance(file, Material):
        return Slide.objects.none()
    rows = visible(Slide, user).filter(document_kind=DocumentKind.SLIDES,
        **{key: value for key, value in parents.items() if value})
    if file:
        rows = rows.filter(pk=file.pk)
    return rows.filter(content__content_data__text_extraction__status='complete')


def ready_papers(user):
    return visible(Slide, user).filter(document_kind=DocumentKind.PAST, topic=None,
        content__content_data__text_extraction__status='complete')


def availability(user, scope):
    rows = lectures(user, scope)
    if not rows.exists():
        return None
    # Count a paper once even when several lectures share its path.
    papers = ready_papers(user).filter(
        Q(block=None, sub_block=None) & Exists(rows.filter(subject_id=OuterRef('subject_id'))) |
        Q(block__isnull=False, sub_block=None) & Exists(rows.filter(
            subject_id=OuterRef('subject_id'), block_id=OuterRef('block_id'))) |
        Q(sub_block__isnull=False) & Exists(rows.filter(
            subject_id=OuterRef('subject_id'), block_id=OuterRef('block_id'),
            sub_block_id=OuterRef('sub_block_id'))))
    return {'papers': papers.count(), 'maximum': MAX_QUESTIONS}


def sources(user, scope, count):
    # Prefer lectures with matching papers. Keep each prompt within one lecture's
    # curriculum path, even for practice across a whole subject.
    linked = ready_papers(user).filter(subject_id=OuterRef('subject_id')).filter(
        Q(block=None, sub_block=None) | Q(block_id=OuterRef('block_id'), sub_block=None) |
        Q(block_id=OuterRef('block_id'), sub_block_id=OuterRef('sub_block_id')))
    selected = []
    rows = lectures(user, scope).annotate(guided=Exists(linked)).order_by('-guided', '?')
    for slide in rows[:12]:
        text, digest = extracted_source(slide.pk)
        if text and digest:
            selected.append((slide, text, digest, paper_examples(slide)))
        if len(selected) == min(3, count):
            break
    return selected


def generate_set(selected, count, kind, difficulty):
    generate = (AIQuestionGenerator.generate_theory_from_text if kind == 'theory'
                else AIQuestionGenerator.generate_mcqs_from_text)
    snapshots, usage, seen = [], [], set()
    used_papers = False
    for i, (slide, text, _, examples) in enumerate(selected):
        want = count // len(selected) + int(i < count % len(selected))
        sample = assessment_source(text, count=want)
        if not sample:
            continue
        rows = generate(sample, slide, slide.topic, want, difficulty, past_questions=examples,
                        on_usage=usage.append, exclude_questions=[q['question_text'] for q in snapshots])
        for row in rows[:want]:
            if row.get('needs_review') is not False or not valid_row(row, kind, difficulty):
                continue
            citation = evidence(row, sample)
            stem = normalized_stem(row['question_text'])
            if not citation or not stem or stem in seen:
                continue
            seen.add(stem)
            used_papers |= bool(examples)
            area = slide.topic or slide.sub_block or slide.block or slide.subject
            snapshots.append(dict(id='practice_' + uuid.uuid4().hex, question_type=kind,
                source_slide=slide.pk, source_page=citation[0], source_text=citation[1],
                coverage_key=f'{type(area).__name__}:{area.pk}', coverage_name=area.name,
                **{k: v for k, v in row.items() if k in ('question_text', 'option_a', 'option_b',
                    'option_c', 'option_d', 'correct_option', 'ideal_answer', 'marking_rubric',
                    'maximum_marks', 'explanation', 'difficulty')}))
    if not snapshots:
        raise ValueError('No verified questions')
    return snapshots, sum(usage), used_papers


def create(user, data):
    config = data['configuration']
    mcqs, theory = config.get('mcq_count'), config.get('theory_count')
    difficulty = config.get('difficulty')
    if (type(mcqs) is not int or type(theory) is not int or min(mcqs, theory) != 0
            or not 1 <= mcqs + theory <= MAX_QUESTIONS or difficulty not in ('easy', 'medium', 'hard')):
        raise ValidationError({'error': 'Choose 1–5 MCQs or 1–5 theory questions and a difficulty.'})
    timed, minutes = data.get('is_timed', False), data.get('duration_minutes')
    if (type(timed) is not bool or (timed and (type(minutes) is not int or not 1 <= minutes <= 180))
            or (not timed and minutes is not None)):
        raise ValidationError({'error': 'Check your practice timer.'})
    scope = resolve(user, data)
    count = mcqs + theory
    selected = sources(user, scope, count)
    if not selected:
        raise ValidationError({'error': 'Choose a lecture with readable pages before generating practice.'})
    try:
        reservation = CreditManager.reserve_credits(user, 'GENERATE_THEORY' if theory else 'GENERATE_MCQ')
    except InsufficientCreditsError as exc:
        raise NoCredits({'error': str(exc)}) from exc
    try:
        questions, tokens, guided = generate_set(selected, count, 'theory' if theory else 'mcq', difficulty)
        with transaction.atomic():
            user.refresh_from_db()
            current = resolve(user, data)
            parents, file, label = current
            path = ('class_group_id', 'subject_id', 'block_id', 'sub_block_id', 'topic_id')
            for slide, _, digest, examples in sorted(selected, key=lambda s: s[0].pk):
                fresh = lectures(user, current).select_for_update(of=('self',)).get(pk=slide.pk)
                if (any(getattr(slide, k) != getattr(fresh, k) for k in path)
                        or extracted_source(fresh.pk)[1] != digest or paper_examples(fresh) != examples):
                    raise ValueError('Source changed')
            actual = len(questions)
            attempt = QuizAttempt.objects.create(id='practice-' + uuid.uuid4().hex, user=user,
                exam_type='practice', snapshot_class=parents['subject'].class_group, **parents,
                slide=file, is_timed=timed, duration_minutes=minutes,
                deadline=timezone.now() + timedelta(minutes=minutes) if timed else None,
                mcq_total=0 if theory else actual, theory_total=actual if theory else 0,
                question_ids=[q['id'] for q in questions], question_snapshots=questions,
                configuration={'scope_label': label, 'difficulty': difficulty, 'question_source': 'ai',
                    'mcq_count': 0 if theory else actual, 'theory_count': actual if theory else 0,
                    'used_past_questions': guided})
            CreditManager.commit_usage(user, reservation, tokens)
            return attempt
    except Exception as exc:
        logger.warning('Practice generation failed (%s)', type(exc).__name__)
        CreditManager.refund_credits(user, reservation['reserved_amount'], action='REFUND_STUDY_ERROR',
                                     reservation_id=reservation['reservation_id'])
        raise ValidationError({'error': 'Axo couldn’t verify this set. Your credits were returned. Try again.'}) from exc
