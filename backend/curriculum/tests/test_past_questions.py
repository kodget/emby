import json
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from curriculum.models import (PersonalDocument, PersonalSection, Slide, SlideContent, SubBlock, Topic,
                               QuizAttempt)
from curriculum.past_questions import paper_examples
from curriculum.tests.test_slide_processing import ProcessingFixture
from curriculum.services.document_extraction import source_key
from curriculum.tests.test_bank_recovery import mcq, theory, BODY, QUOTE
from curriculum.tests.test_upload_receipts import UploadFixture
from learning.generation_dispatch import request_generation


def data(text, slide=None):
    return {'pages': [{'page_number': 1, 'text': text, 'extraction_status': 'complete'}],
            'text_extraction': {'version': 1, 'status': 'complete', 'total_pages': 1,
                                'source_sha256': 'fixture', 'source_key': source_key(slide) if slide else ''}}


@override_settings(ROOT_URLCONF='curriculum.urls')
class PaperTests(UploadFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.api = APIClient()
        self.api.force_authenticate(self.user)
        self.sub = SubBlock.objects.create(block=self.block, id='hand', name='Hand')
        self.other = SubBlock.objects.create(block=self.block, id='arm', name='Arm')
        self.slide.block, self.slide.sub_block = self.block, self.sub
        self.slide.save()
        self.payload = {'subject': self.slide.subject_id, 'all_topics': True, 'configuration': {
            'question_source': 'ai', 'difficulty': 'medium', 'mcq_count': 1, 'theory_count': 0}}

    def paper(self, name, block=None, sub=None):
        row = Slide.objects.create(id=name, subject=self.slide.subject, block=block, sub_block=sub,
            class_group=self.slide.class_group, title=name, document_kind='past_question')
        SlideContent.objects.create(slide=row, content_data=data(f'Outline the findings in {name} with a diagram.', row))
        return row

    def test_paper_upload_no_topic_and_no_independent_bank(self):
        with patch('curriculum.views.upload_asset', side_effect=self.store) as store:
            result = self.upload(document_kind='past_question', block='')
            self.assertEqual(result.status_code, 201, result.data)
            self.assertEqual(result.data['document_kind'], 'past_question')
            row = Slide.objects.get(pk=result.data['id'])
            self.assertIsNone(row.block)
            self.assertFalse(Topic.objects.exists())
            self.assertFalse(request_generation(row, requested=True))
            self.assertEqual(self.upload(document_kind='slides', block='').status_code, 400)
            self.assertEqual(self.upload(document_kind='other').status_code, 400)
            self.assertEqual(self.upload(document_kind='slides').status_code, 409)
            store.assert_called_once()
        self.assertNotIn(row.pk, [s['id'] for s in self.api.get('/slides/').data])
        self.assertEqual(self.api.get('/slides/?document_kind=past_question').data[0]['id'], row.pk)
        self.assertNotIn(row.pk, [x['id'] for x in self.api.get('/quiz-attempts/practice-catalogue/').data['files']])

    def test_matching_session_hides_key_and_preserves_proof(self):
        for name, block, sub in [('course-paper', None, None), ('block-paper', self.block, None),
                                 ('hand-paper', self.block, self.sub), ('sibling-paper', self.block, self.other)]:
            self.paper(name, block, sub)
        foreign = self.paper('other-class')
        Slide.objects.filter(pk=foreign.pk).update(class_group=None)
        for params in [{'subject': self.slide.subject_id, 'all_topics': 'true'},
                       {'block': self.block.pk, 'all_topics': 'true'},
                       {'sub_block': self.sub.pk, 'all_topics': 'true'}, {'slide': self.slide.pk}]:
            options = self.api.get('/quiz-attempts/practice-options/', params)
            self.assertEqual(options.data['generation']['papers'], 3, options.data)
        with patch('curriculum.llm.chat', return_value=(json.dumps([mcq(difficulty='medium')]), 65)) as ai:
            result = self.api.post('/quiz-attempts/', self.payload, format='json')
            self.assertEqual(result.status_code, 201, result.data)
            prompt = str(ai.call_args)
            for text in ('course-paper', 'block-paper', 'hand-paper', QUOTE):
                self.assertIn(text, prompt)
            for text in ('sibling-paper', 'other-class'):
                self.assertNotIn(text, prompt)
        first = result.data['questions'][0]
        self.assertNotIn('correct_option', first)
        self.assertNotIn('source_text', first)
        path = '/quiz-attempts/' + result.data['id'] + '/'
        self.assertEqual(self.api.post(path+'answer/', {'question_id': first['id'], 'selected_option': 'B'}).status_code, 200)
        self.assertEqual(self.api.post(path+'submit/').data['mcq_score'], 1)
        self.assertEqual(self.api.get(path+'result/').data['questions'][0]['source_text'], QUOTE)

    def test_theory_keeps_rubric_until_submission(self):
        self.paper('written')
        self.payload['configuration'].update(theory_count=1, mcq_count=0)
        with patch('curriculum.llm.chat', return_value=(json.dumps([theory(difficulty='medium')]), 68)) as ai:
            response = self.api.post('/quiz-attempts/', self.payload, format='json')
            self.assertEqual(response.status_code, 201, response.data)
            self.assertIn('findings in written', str(ai.call_args))
        q = response.data['questions'][0]
        self.assertNotIn('ideal_answer', q)
        self.assertNotIn('marking_rubric', q)
        path = '/quiz-attempts/' + response.data['id'] + '/'
        self.assertEqual(self.api.post(path+'answer/', {'question_id': q['id'], 'text_answer': 'My answer'}).status_code, 200)
        self.assertTrue(self.api.post(path+'submit/').data['theory_grading_pending'])
        self.assertEqual(self.api.get(path+'result/').data['questions'][0]['marking_rubric'][0]['marks'], 2)
        from curriculum.assessment_grading import run
        from curriculum.tests.test_assessment_grading import grade
        with patch('curriculum.llm.chat', return_value=json.dumps(grade(1.5))):
            self.assertTrue(run(response.data['id'])['completed'])
        result = self.api.get(path+'result/').data
        self.assertFalse(result['theory_grading_pending'])
        self.assertEqual(float(result['overall_percentage']), 75)
        self.assertEqual(result['questions'][0]['source_text'], QUOTE)

    def test_paper_alone_cannot_create_a_quiz_or_supply_proof(self):
        paper = self.paper('paper')
        with patch('curriculum.llm.chat') as ai:
            result = self.api.post('/quiz-attempts/', {**self.payload, 'slide': paper.id}, format='json')
            self.assertEqual(result.status_code, 400)
            ai.assert_not_called()
        for key in ('source_quote', 'question_text'):
            bad = {**mcq(difficulty='medium'), key: 'Outline the findings in paper with a diagram.'}
            with patch('curriculum.llm.chat', return_value=(json.dumps([bad]), 20)), patch(
                    'credits.services.CreditManager.refund_credits') as refund:
                result = self.api.post('/quiz-attempts/', self.payload, format='json')
                self.assertEqual(result.status_code, 400)
                refund.assert_called_once()
        self.assertFalse(QuizAttempt.objects.exists())


@override_settings(ROOT_URLCONF='curriculum.urls')
class PrivatePaperTests(TestCase):
    def setUp(self):
        self.owner, self.stranger = User.objects.create_user('solo'), User.objects.create_user('other')
        self.owner.profile.onboarding_completed = True
        self.owner.profile.save()
        self.api = APIClient()
        self.api.force_authenticate(self.owner)
        self.root = PersonalSection.objects.create(owner=self.owner, name='Anatomy', kind='subject')
        self.block = PersonalSection.objects.create(owner=self.owner, name='Arm', kind='block', parent=self.root)
        self.sub = PersonalSection.objects.create(owner=self.owner, name='Hand', kind='sub-block', parent=self.block)
        self.topic = PersonalSection.objects.create(owner=self.owner, name='Nerves', kind='topic', parent=self.sub)

    @patch('curriculum.document_index.request_index')
    @patch('curriculum.personal_documents.cloudinary.uploader.upload')
    def test_private_upload_requires_an_owned_subject_block_or_sub_block(self, store, index):
        other = PersonalSection.objects.create(owner=self.stranger, name='Foreign', kind='subject')
        store.side_effect = lambda file, **kwargs: kwargs

        def upload(section):
            return self.api.post('/personal-documents/', {'title': '2025', 'document_kind': 'past_question',
                'file': SimpleUploadedFile('paper.pdf', b'%PDF-1.7'), 'pages': 1, 'section': str(section)},
                format='multipart')

        self.assertEqual(upload('').status_code, 400)
        self.assertEqual(upload(other.pk).status_code, 404)
        self.assertEqual(upload(self.topic.pk).status_code, 400)
        store.assert_not_called()
        response = upload(self.sub.pk)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['document_kind'], 'past_question')
        index.assert_called_once()
        url = '/personal-documents/' + response.data['id'] + '/'
        self.assertEqual(self.api.patch(url, {'section': None}, format='json').status_code, 400)
        self.assertEqual(self.api.patch(url, {'section': str(self.root.pk)}, format='json').status_code, 200)
        self.assertEqual(self.api.post(url+'study/', {'action': 'theory'}, format='json').status_code, 400)

    def test_private_path_and_theory_review(self):
        def doc(name, who, section, text, kind='past_question'):
            return PersonalDocument.objects.create(owner=who, title=name, public_id=name, section=section,
                file_type='pdf', size=10, pages=1, content_data=data(text), document_kind=kind)
        doc('exam', self.owner, self.root, 'Private examination example A')
        doc('exam2', self.owner, self.block, 'Block examination example B')
        doc('foreign', self.stranger, self.block, 'Never share a private exam')
        slide = doc('lecture', self.owner, self.topic, BODY, 'slides')
        self.assertEqual(len(paper_examples(slide)), 2)
        url = f'/personal-documents/{slide.pk}/study/'
        self.assertEqual(self.api.get(url).data['past_questions'], 2)
        for fmt, row in [('quiz', mcq), ('theory', theory)]:
            with patch('curriculum.llm.chat', return_value=(json.dumps([row(difficulty='medium')]), 83)) as ai:
                result = self.api.post(url, {'action': fmt, 'count': 1}, format='json')
                self.assertEqual(result.status_code, 200, result.data)
                self.assertIn('Private examination example A', str(ai.call_args))
                self.assertIn('Block examination example B', str(ai.call_args))
                self.assertNotIn('Never share', str(ai.call_args))
        item = result.data['items'][0]
        self.assertEqual(item['rubric'][0]['marks'], 2)
        self.assertEqual(self.api.post(url, {'action': 'review', 'item': item['id'], 'known': True}, format='json').status_code, 204)
        self.assertTrue(self.api.get(url).data['study']['theory'][0]['known'])


class ScannedPaperTests(ProcessingFixture, TestCase):
    @patch('curriculum.document_index.llm.supports_vision', return_value=True)
    def test_visual_paper_finishes_without_starting_a_bank(self, vision):
        from curriculum import document_index, slide_processing
        from curriculum.models import DocumentIndexJob
        self.mocks()
        self.slide.document_kind = 'past_question'
        self.slide.save()
        for page in self.result['pages']:
            page.update(extraction_method='ocr', text='Past exam question one.')
        self.assertTrue(slide_processing.process(self.slide.pk)['success'])
        lecture = Slide.objects.create(id='lecture', title='Lecture', subject=self.slide.subject,
                                       class_group=self.group)
        scanned = 'Discuss the structures labelled A and B.'
        with patch.object(document_index, 'page_image', return_value='owned'), patch(
                'curriculum.llm.chat_with_image', return_value=json.dumps({'status': 'readable', 'text': scanned})):
            self.assertTrue(document_index.run(DocumentIndexJob.objects.get(slide=self.slide).pk))
        self.state.refresh_from_db()
        self.assertEqual(self.state.status, 'completed')
        self.assertIn(scanned, paper_examples(lecture)[0])
        self.generate.assert_not_called()
