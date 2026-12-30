from pathlib import Path
import json
import os
import tempfile
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from curriculum import document_index as index
from curriculum.models import (DocumentIndexJob, PersonalDocument, Slide, SlideContent, SlideDeck, SlidePage)
from curriculum.tests.test_bank_recovery import mcq
from curriculum.tests.test_document_extraction import pdf_bytes
from curriculum.tests.test_document_rendering import make_document
from curriculum.tests.test_slide_processing import ProcessingFixture
from curriculum.services.document_extraction import extraction_summary
from learning.generation import extracted_source

QUOTE = 'The labelled arrow points to the second chamber.'


@override_settings(ROOT_URLCONF='curriculum.urls')
class PersonalStudyTests(TestCase):
    def setUp(self):
        self.api = APIClient()
        self.owner = User.objects.create_user('solo')
        self.other = User.objects.create_user('other')
        for user in (self.owner, self.other):
            user.profile.onboarding_completed = True
            user.profile.save()
        self.api.force_authenticate(self.owner)
        self.doc = PersonalDocument.objects.create(owner=self.owner, file_type='pdf', title='Lecture',
                                                    public_id='private.pdf', size=100, pages=1)
        self.url = f'/personal-documents/{self.doc.pk}/'
        self.study = self.url + 'study/'

    def test_paper_reports_renderer_memory_limit_without_losing_original(self):
        from curriculum.services.document_rendering import DocumentRenderingError
        self.doc.document_kind = 'past_question'
        self.doc.save()
        self.api.get(self.study)
        job = DocumentIndexJob.objects.get(personal=self.doc)
        with patch('curriculum.personal_render.render_personal', side_effect=DocumentRenderingError('render_memory')):
            self.assertFalse(index.run(job.pk))
        state = self.api.get(self.study).data
        self.assertFalse(state['ready'])
        self.assertEqual(state['index']['error_code'], 'render_memory')
        self.doc.refresh_from_db()
        self.assertEqual(self.doc.public_id, 'private.pdf')

    def test_sections_and_assignments_belong_to_student(self):
        url = '/personal-curriculum/'
        parent = None
        for kind in ('subject', 'block', 'sub-block', 'topic'):
            res = self.api.post(url, {'kind': kind, 'name': kind, 'parent': parent}, format='json')
            self.assertEqual(res.status_code, 201, res.data)
            parent = str(res.data['id'])
        topic = url + parent + '/'
        self.assertEqual(self.api.patch(topic, {'name': 'Renamed'}).status_code, 200)
        self.assertEqual(self.api.patch(self.url, {'section': parent}).status_code, 200)
        self.assertEqual(self.api.post(url, {'name': 'Bad', 'kind': 'block', 'parent': parent}).status_code, 400)
        self.api.force_authenticate(self.other)
        self.assertEqual(self.api.get(url).data, [])
        self.assertEqual(self.api.patch(topic, {'name': 'Other'}).status_code, 404)
        self.assertEqual(self.api.post(url, {'name': 'Bad', 'kind': 'topic', 'parent': parent}).status_code, 400)
        self.assertEqual(self.api.get(self.study).status_code, 404)
        self.assertEqual(self.api.post(self.study, {'action': 'retry'}).status_code, 404)
        self.assertEqual(self.api.get(self.url + 'preview/1/').status_code, 404)
        self.api.force_authenticate(self.owner)
        self.assertEqual(self.api.delete(topic).status_code, 204)
        self.doc.refresh_from_db()
        self.assertIsNone(self.doc.section)
        self.assertFalse(self.owner.profile.class_group_id)

    def render(self, raw):
        self.assertEqual(self.api.get(self.study).data['index']['status'], 'pending')
        job = DocumentIndexJob.objects.get(personal=self.doc)
        with patch('curriculum.personal_render.download_source',
                   side_effect=lambda url, target: Path(target).write_bytes(raw)):
            index.run(job.pk)
        return job

    # Match the class Office conversion test. LibreOffice RSS varies between
    # CI images. The renderer's low-memory safeguards have their own tests.
    @patch.dict(os.environ, {'EMBY_RENDER_MEMORY_MB': '1024'})
    def test_real_office_preview_and_access(self):
        self.doc.file_type = 'pptx'
        self.doc.save()
        with tempfile.TemporaryDirectory() as directory:
            self.render(make_document(directory, 'pptx').read_bytes())
        state = self.api.get(self.study).data
        self.assertTrue(state['ready'], state)
        self.assertIn('Reader fixture page 3', state['pages'][2])
        preview = self.api.get(self.url + 'preview/3/')
        self.assertEqual(preview.status_code, 200)
        self.assertIn('no-store', preview['Cache-Control'])
        self.api.force_authenticate(self.other)
        self.assertEqual(self.api.get(self.url + 'preview/3/').status_code, 404)

    @patch('curriculum.document_index.llm.supports_vision', return_value=True)
    def test_scanned_pdf_through_all_tools_and_saved_review(self, vision):
        job = self.render(pdf_bytes(scanned=(1,), count=1))
        with patch('curriculum.document_index.llm.chat_with_image',
                   return_value=json.dumps({'status': 'readable', 'text': QUOTE})) as read:
            self.assertTrue(index.run(job.pk))
            read.assert_called_once()
        state = self.api.get(self.study).data
        self.assertIn('The heart pumps blood', state['pages'][0])
        self.assertIn(QUOTE, state['pages'][0])
        self.assertFalse(self.doc.images.exists())
        self.assertFalse(Slide.objects.exists() or SlideDeck.objects.exists())
        for action, output in [('chat', 'Look at the arrow [Page 1].'),
            ('resources', json.dumps({'textbooks': [{'title': 'Reading'}], 'youtube': [{'title': 'Watch'}]})),
            ('quiz', json.dumps([{**mcq(difficulty='medium'), 'source_quote': QUOTE}])),
            ('flashcards', json.dumps([{'front': 'Which chamber?', 'back': 'Second',
                                         'needs_review': False, 'source_page': 1, 'source_quote': QUOTE}]))]:
            with patch('curriculum.llm.chat', return_value=(output, 50)) as model:
                result = self.api.post(self.study, {'action': action, 'message': 'Explain this arrow.'}, format='json')
                self.assertEqual(result.status_code, 200, result.data)
                self.assertIn(QUOTE, str(model.call_args))
        item = result.data['study']['flashcards'][0]
        self.assertEqual(item['quote'], QUOTE)
        review = self.api.post(self.study, {'action': 'review', 'item': item['id'], 'known': True}, format='json')
        self.assertEqual(review.status_code, 204)
        self.assertTrue(self.api.get(self.study).data['study']['flashcards'][0]['known'])
        with patch('curriculum.llm.chat') as provider:
            self.assertEqual(self.api.post(self.study, {'action': 'resources'}).status_code, 200)
            self.api.force_authenticate(self.other)
            self.assertEqual(self.api.post(self.study, {'action': 'chat', 'message': 'slide'}).status_code, 404)
            provider.assert_not_called()

    @patch('curriculum.document_index.llm.supports_vision', return_value=True)
    def test_page_chat_before_indexing_and_text_only_retry(self, vision):
        from curriculum.llm import LLMRateLimited
        job = self.render(pdf_bytes(scanned=(1,), count=2))
        with patch('curriculum.llm.chat_with_image', return_value=('Look at Page 1.', 30)) as direct:
            response = self.api.post(self.study, {'action': 'chat', 'message': 'Explain the image.'})
            self.assertEqual(response.status_code, 200, response.data)
            direct.assert_called_once()
        with patch('curriculum.document_study.CreditManager') as credits:
            self.assertEqual(self.api.post(self.study, {'action': 'quiz'}).status_code, 409)
            credits.reserve_credits.assert_not_called()
        with patch('curriculum.llm.chat_with_image', side_effect=LLMRateLimited(retry_after=30)):
            self.assertTrue(index.run(job.pk))
        state = self.api.get(self.study).data
        self.assertEqual(state['summary']['text_only_pages'], [1])
        self.assertEqual(state['study']['history'][-1]['content'], 'Look at Page 1.')
        self.assertTrue(state['ready'])
        self.assertEqual(self.doc.images.count(), 1)
        self.assertFalse(self.api.post(self.study, {'action': 'retry'}).data['ready'])
        with patch('curriculum.llm.chat_with_image', return_value=json.dumps({'status': 'readable', 'text': QUOTE})):
            self.assertTrue(index.run(job.pk))
        state = self.api.get(self.study).data
        self.assertEqual(state['summary']['vision_pages'], [1])
        self.assertEqual(len(state['study']['history']), 2)
        self.assertFalse(self.doc.images.exists())

    def test_solo_library_uses_only_the_owners_prepared_pages(self):
        self.render(pdf_bytes(count=1))
        from curriculum.models import SlideChatMessage
        with patch('curriculum.llm.chat', return_value=('See the lecture [1].', 50)) as model:
            for user, expected in [(self.owner, 200), (self.other, 409)]:
                self.api.force_authenticate(user)
                response = self.api.post('/ai/chat/', {'scope': 'personal', 'message': 'Explain the heart.'})
                self.assertEqual(response.status_code, expected, response.data)
                if expected == 200:
                    self.assertEqual(response.data['sources'][0]['id'], str(self.doc.pk))
            model.assert_called_once()
            self.assertIn('The heart pumps blood', str(model.call_args))
            self.assertFalse(SlideChatMessage.objects.exists())

    def test_unsupported_page_evidence_is_refunded(self):
        self.render(pdf_bytes(count=1))
        with patch('curriculum.llm.chat', return_value=(json.dumps([mcq(difficulty='medium')]), 50)), \
             patch('curriculum.document_study.CreditManager') as credits:
            result = self.api.post(self.study, {'action': 'quiz'})
            self.assertEqual(result.status_code, 502)
            credits.refund_credits.assert_called_once()
            credits.commit_usage.assert_not_called()


@override_settings(ROOT_URLCONF='curriculum.urls')
class ClassReadingTests(ProcessingFixture, TestCase):
    @patch('curriculum.document_index.llm.supports_vision', return_value=True)
    def test_reopen_ocr_only_class_slides_and_decks(self, vision):
        self.mocks()
        for p in self.result['pages']:
            p.update(extraction_method='ocr')
        from curriculum.slide_processing import process
        process(self.slide.pk)
        content = SlideContent.objects.get(slide=self.slide)
        content.content_data['resources'] = {'youtube': ['stale']}
        content.save()
        self.assertTrue(index.request_index(self.slide, requested=True))
        with patch.object(index, 'page_image', return_value='owned'), \
                patch('curriculum.llm.chat_with_image', return_value=json.dumps({'status': 'readable', 'text': QUOTE})):
            self.assertTrue(index.run(DocumentIndexJob.objects.get(slide=self.slide).pk))
        self.assertIn(QUOTE, extracted_source(self.slide.pk)[0])
        content.refresh_from_db()
        self.assertNotIn('resources', content.content_data)
        self.assertFalse(index.request_index(self.slide, requested=True))
        pages = content.content_data['pages']
        deck = SlideDeck.objects.create(id='deck', title='Lecture', file_type='pdf', uploaded_by=self.user,
            class_group=self.group, page_count=2, processing_status='completed',
            text_extraction={**extraction_summary(pages, 'hash'), 'pages': pages})
        for p in pages:
            SlidePage.objects.create(deck=deck, slide_number=p['page_number'], extracted_text=p['text'],
                                     asset_id=p['asset_id'])
        api = APIClient()
        api.force_authenticate(self.user)
        with patch('curriculum.llm.chat', return_value=(json.dumps({'textbooks': [{'title': 'Reading'}]}), 50)) as model:
            response = api.post('/decks/deck/study/', {'action': 'resources'})
            self.assertEqual(response.status_code, 200, response.data)
            self.assertIn(QUOTE, str(model.call_args))
        with patch('curriculum.llm.chat', return_value=(json.dumps({'youtube': [{'title': 'Watch'}]}), 50)):
            response = api.post('/decks/deck/study/', {'action': 'resources', 'retry_missing': True})
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['study']['resources']['books'][0]['title'], 'Reading')
            self.assertEqual(response.data['study']['resources']['videos'][0]['title'], 'Watch')
        api.force_authenticate(User.objects.create_user('outside'))
        self.assertEqual(api.get('/decks/deck/study/').status_code, 404)
