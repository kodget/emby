"""One curriculum selection for the picker, question counts and session start."""
from django.db.models import Q
from rest_framework.exceptions import ValidationError

from .class_access import member_class, require_visible, visible
from .models import Block, Material, Slide, SubBlock, Subject, Topic


def catalogue(user):
    group = member_class(user)
    if not group:
        return {'group': None, 'subjects': [], 'blocks': [], 'sub_blocks': [], 'topics': [], 'files': []}

    def rows(model, *parents):
        return list(visible(model, user).order_by('name', 'pk').values('id', 'name', *parents))

    # Return only labels and ancestry. File URLs stay behind the normal reader checks.
    files = []
    for kind, model in [('slide', Slide), ('material', Material)]:
        queryset = visible(model, user)
        queryset = (queryset.filter(document_kind='slides') if model == Slide
                    else queryset.exclude(material_type='past_question'))
        files.extend(dict(row, kind=kind) for row in queryset.order_by('title', 'pk').values(
            'id', 'title', 'subject', 'block', 'sub_block', 'topic'))
    return {
        'group': {'id': group.pk, 'name': f'{group.school.name} · {group.set_name}'},
        'subjects': rows(Subject), 'blocks': rows(Block, 'subject'),
        'sub_blocks': rows(SubBlock, 'block'), 'topics': rows(Topic, 'block', 'sub_block'),
        'files': files,
        'past_questions': list(visible(Slide, user).filter(document_kind='past_question').order_by(
            '-created_at', 'pk').values('id', 'title', 'subject', 'block', 'sub_block')),
    }


def resolve(user, data, *, lock=False):
    group = member_class(user)
    if not group or ('class_group' in data and str(data['class_group']) != str(group.pk)):
        raise ValidationError({'error': 'Check your active class and choose your course again.'})
    if data.get('slide') and data.get('material'):
        raise ValidationError({'error': 'Choose just one file.'})

    def get(key, model):
        return require_visible(model, user, data[key]) if data.get(key) else None

    file = get('slide', Slide) or get('material', Material)
    if getattr(file, 'document_kind', None) == 'past_question' or getattr(file, 'material_type', None) == 'past_question':
        raise ValidationError({'error': 'Choose slides. Matching past questions are used automatically.'})
    if file and lock:
        # Same lock order as question preparation. Re-check ownership under the lock.
        type(file).objects.select_for_update().get(pk=file.pk)
        file = require_visible(type(file), user, file.pk)
    if not file and not data.get('topic') and str(data.get('all_topics')).lower() != 'true':
        raise ValidationError({'error': 'Choose a topic or explicitly select all topics.'})

    topic = file.topic if file else get('topic', Topic)
    sub = file.sub_block if file else topic.sub_block if topic else get('sub_block', SubBlock)
    block = file.block if file else sub.block if sub else topic.block if topic else get('block', Block)
    subject = file.subject if file else block.subject if block else get('subject', Subject)
    if not subject or subject.class_group_id != group.pk or not subject.name.strip():
        raise ValidationError({'error': 'Assign this file to a course before starting practice.'})
    parents = dict(subject=subject, block=block, sub_block=sub, topic=topic)
    if ((block and block.subject_id != subject.pk) or (sub and sub.block != block)
            or (topic and (topic.sub_block != sub or (topic.block_id and topic.block != block)))
            or any(data.get(key) and (not obj or str(data[key]) != str(obj.pk))
                   for key, obj in parents.items())):
        raise ValidationError({'error': 'The course, block, topic and file must belong together.'})
    labels = [group.set_name] + [obj.name for obj in parents.values() if obj]
    if file:
        labels.append(file.title)
    elif not topic:
        labels.append('All topics')
    return parents, file, ' · '.join(labels)


def questions(queryset, parents, file):
    queryset = queryset.filter(**{key: value for key, value in parents.items() if value and key != 'topic'})
    if isinstance(file, Slide):
        return queryset.filter(source_slide=file)
    if isinstance(file, Material):
        return queryset.filter(source_material=file)
    if topic := parents['topic']:
        queryset = queryset.filter(Q(source_slide__topic=topic) | Q(source_material__topic=topic))
    return queryset
