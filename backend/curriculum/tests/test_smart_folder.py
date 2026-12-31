import base64
import hashlib
import io
import json
from unittest.mock import patch
import uuid

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from curriculum.models import PersonalDocument, PersonalSection, Slide, Subject, SubBlock, Topic
from curriculum.tests.test_upload_receipts import UploadFixture


def part(name, pk=None):
    return {'name': name, **({'id': str(pk)} if pk else {})}


def sample(path, content=b'%PDF-1.7\noriginal', **kwargs):
    return {'path': path, 'digest': hashlib.sha256(content).hexdigest(), **kwargs}


@override_settings(ROOT_URLCONF='curriculum.urls')
class FolderTests(UploadFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.api = APIClient()
        self.api.force_authenticate(self.user)
        self.user.profile.onboarding_completed = True
        self.user.profile.save()
        self.group = self.user.profile.class_group_id
        self.sub = SubBlock.objects.create(id='arm', block=self.block, name='Arm')
        self.shared = {'scope': 'class', 'class_group': self.group, 'user_id': self.user.pk}
        self.private = {'scope': 'personal', 'user_id': self.user.pk}
        self.path = [part('Anatomy', self.slide.subject_id), part('Module', self.block.pk), part('Arm', 'arm')]
        self.new = [part('Physiology'), part('Circulation'), part('Heart')]
        self.preview_url = '/folder-import/preview/'
        self.source = b'%PDF-1.7\noriginal'

    def preview(self, target, *files, **flags):
        return self.api.post(self.preview_url, {**target, 'files': files, **flags}, format='json')

    def upload_item(self, target, path, kind='slides', **changes):
        data = {'file': SimpleUploadedFile('lecture.pdf', self.source), 'title': 'Lecture', 'document_kind': kind,
                'folder': json.dumps({**target, 'path': path, 'digest': hashlib.sha256(self.source).hexdigest()})}
        if target['scope'] == 'class':
            data['request_id'] = str(uuid.uuid4())
            url = '/slides/upload_and_process/'
        else:
            data['pages'] = 1
            url = '/personal-documents/'
        return self.api.post(url, {**data, **changes}, format='multipart')

    def test_nested_paths_and_duplicates_do_not_write(self):
        row = sample('Semester 1/Slides/01 Anatomy/Module/Arm/Lecture.pdf')
        response = self.preview(self.shared, row, sample('Anatomy/Module/Arm/Past Questions/2025.pdf', b'B'),
                                row, sample('Past questions/Anatomy/2026.pdf', b'C'), use_ai=False)
        self.assertEqual(response.status_code, 200, response.data)
        a, b, c, d = response.data['files']
        self.assertEqual(a['path'], self.path)
        self.assertEqual(a['document_kind'], 'slides')
        self.assertEqual((b['path'], b['document_kind'], b['review']), (self.path, 'past_question', False))
        self.assertEqual(c, {'duplicate': True})
        self.assertEqual(d['path'], self.path[:1])
        self.assertFalse(response.data['can_create'])
        self.assertEqual(Slide.objects.count(), 1)
        self.assertFalse(Topic.objects.exists())

    def test_personal_create_reuse_retry_and_no_class_leak(self):
        def store(file, **kwargs):
            return {key: kwargs[key] for key in ['public_id', 'type', 'resource_type']}
        preview = self.preview(self.private, sample('Semester 1/Physiology/Circulation/Heart/Slides/a.pdf'))
        self.assertEqual(preview.data['paths'], [])
        self.assertEqual(preview.data['files'][0]['path'], self.new)
        self.assertFalse(PersonalSection.objects.exists())
        with patch('curriculum.personal_documents.cloudinary.uploader.upload', side_effect=store) as storage, \
                patch('curriculum.document_index.request_index') as index:
            first = self.upload_item(self.private, self.new)
            self.assertEqual(first.status_code, 201, first.data)
            dup = self.upload_item(self.private, self.new)
            self.assertEqual((dup.status_code, dup.data['code']), (409, 'duplicate_file'))
            self.assertTrue(self.preview(self.private, sample('a.pdf')).data['files'][0]['duplicate'])
            self.assertFalse(self.preview(self.shared, sample('a.pdf')).data['files'][0].get('duplicate'))
            self.source += b'2'
            paper = self.upload_item(self.private, self.new, 'past_question')
            self.assertEqual(paper.status_code, 201, paper.data)
            self.assertEqual(paper.data['section'], first.data['section'])
            self.assertEqual(paper.data['document_kind'], 'past_question')
            self.assertEqual(index.call_count, 2)
            self.assertEqual(storage.call_count, 2)
        self.assertEqual(PersonalSection.objects.count(), 3)
        self.assertEqual(PersonalDocument.objects.filter(owner=self.user).count(), 2)
        self.assertFalse(Subject.objects.filter(name='Physiology').exists())

    @patch('curriculum.slide_uploads.dispatch_slide_processing')
    def test_class_head_creates_missing_sections_only_on_confirm_and_queues(self, dispatch):
        self.user.profile.class_role = 'class_head'
        self.user.profile.class_head_verified = True
        self.user.profile.save()
        with patch('curriculum.views.upload_asset', side_effect=self.store), self.captureOnCommitCallbacks(execute=True):
            result = self.upload_item(self.shared, self.new)
            self.assertEqual(result.status_code, 201, result.data)
            row = Slide.objects.get(pk=result.data['id'])
            self.assertEqual((row.subject.name, row.block.name, row.sub_block.name),
                             ('Physiology', 'Circulation', 'Heart'))
            self.assertEqual(row.subject.class_group_id, self.group)
            self.assertEqual(row.topic.sub_block, row.sub_block)
            self.assertEqual(self.upload_item(self.shared, self.new).status_code, 409)
            self.source += b'2'
            paper = self.upload_item(self.shared, self.new, 'past_question')
            self.assertEqual(paper.status_code, 201, paper.data)
            self.assertIsNone(paper.data['topic'])
            self.assertEqual(str(paper.data['sub_block']), row.sub_block.pk)
        self.assertEqual(dispatch.call_count, 2)

    def test_scoped_checks_precede_storage_and_inference(self):
        foreign = User.objects.create_user('other')
        section = PersonalSection.objects.create(owner=foreign, kind='subject', name='Secret')
        with patch('curriculum.views.upload_asset') as storage, patch('curriculum.llm.chat_json') as ai, \
                patch('curriculum.personal_documents.cloudinary.uploader.upload') as private:
            self.assertEqual(self.upload_item(self.shared, self.new).status_code, 403)
            self.assertEqual(self.upload_item(self.shared, self.path[:1]).status_code, 400)
            self.assertEqual(self.upload_item(self.shared, [self.path[0], self.path[2]]).status_code, 400)
            self.assertEqual(self.upload_item(self.private, [part('Secret', section.pk)]).status_code, 400)
            self.assertEqual(self.upload_item(self.shared, self.path, folder='{}').status_code, 400)
            self.assertEqual(self.upload_item(self.shared, self.path,
                file=SimpleUploadedFile('changed.pdf', b'%PDF-changed')).status_code, 400)
            self.assertEqual(self.preview(dict(self.private, user_id=foreign.pk), sample('a.pdf')).status_code, 403)
            self.assertEqual(self.preview(dict(self.shared, class_group=self.group+1), sample('a.pdf')).status_code, 403)
            self.user.profile.class_role = 'student'
            self.user.profile.save()
            self.assertEqual(self.preview(self.shared, sample('a.pdf')).status_code, 403)
            self.assertEqual(self.upload_item(self.shared, self.path).status_code, 403)
            storage.assert_not_called()
            private.assert_not_called()
            ai.assert_not_called()

    @patch('curriculum.llm.is_configured', return_value=True)
    @patch('curriculum.llm.supports_vision', return_value=True)
    def test_scanned_preview_uses_vision_and_rejects_invented_class_paths(self, *_):
        image = io.BytesIO()
        Image.new('RGB', (80, 80), 'white').save(image, format='JPEG')
        row = sample('scan.pdf', image=base64.b64encode(image.getvalue()).decode())
        guess = {'index': 0, 'kind': 'past_question', 'path': ['Anatomy', 'Module', 'Arm'], 'confident': True}
        with patch('curriculum.llm.chat_json', return_value={'files': [guess]}) as ai:
            response = self.preview(self.shared, row)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertTrue(ai.call_args.kwargs['vision'])
            self.assertEqual(response.data['files'][0], {'source': 'ai', 'document_kind': 'past_question',
                                                        'path': self.path, 'review': False})
            guess['path'] = ['Invented']
            self.assertTrue(self.preview(self.shared, row).data['files'][0]['review'])
            ai.reset_mock()
            self.preview(self.shared, row, use_ai=False)
            ai.assert_not_called()

    def test_copy_known_hashes_and_keep_older_unindexed_files(self):
        from django.apps import apps
        from django.db import connection
        from importlib import import_module
        from types import SimpleNamespace
        from curriculum.models import SlideContent
        digest = hashlib.sha256(self.source).hexdigest()
        data = {'text_extraction': {'source_sha256': digest}}
        SlideContent.objects.filter(slide=self.slide).update(content_data=data)
        old = PersonalDocument.objects.create(owner=self.user, title='Before', file_type='pdf',
                                              public_id='old', size=10, pages=1, content_data=data)
        unknown = PersonalDocument.objects.create(owner=self.user, title='Unprocessed', file_type='pdf',
                                                  public_id='other', size=10, pages=1)
        migration = import_module('curriculum.migrations.0037_folder_import_digests')
        migration.copy_known_fingerprints(apps, SimpleNamespace(connection=connection))
        self.slide.refresh_from_db()
        old.refresh_from_db()
        unknown.refresh_from_db()
        self.assertEqual((self.slide.source_digest, old.source_digest, unknown.source_digest), (digest, digest, None))
        for target in [self.shared, self.private]:
            self.assertTrue(self.preview(target, sample('renamed.pdf')).data['files'][0]['duplicate'])

    def test_class_upload_matches_existing_and_survives_lost_response(self):
        with patch('curriculum.views.upload_asset', side_effect=self.store) as store:
            first = self.upload_item(self.shared, self.path, 'past_question')
            self.assertEqual(first.status_code, 201, first.data)
            self.assertEqual(self.upload_item(self.shared, self.path, 'past_question').status_code, 409)
            store.assert_called_once()
            self.assertFalse(Topic.objects.exists())
            self.assertTrue(self.preview(self.shared, sample('renamed.pdf')).data['files'][0]['duplicate'])
            self.assertFalse(self.preview(self.private, sample('private.pdf')).data['files'][0].get('duplicate'))

    def test_ambiguous_names_offline_detection_and_batch_limit(self):
        from curriculum import llm
        other = Subject.objects.create(pk='more', class_group=self.user.profile.class_group, name='Other')
        other.blocks.create(pk='second', name='Module')
        with patch('curriculum.llm.is_configured', return_value=True), patch(
                'curriculum.llm.chat_json', side_effect=llm.LLMNotConfigured()):
            response = self.preview(self.shared, sample('Module/a.pdf'),
                sample('Anatomy/Module/Clinical examination.pdf', b'2', text='Examination of the hand'),
                sample('Anatomy 2024 Exam.pdf', b'3'), sample('misc.pdf', b'4', text='Time allowed 60 minutes'))
            a, b, c, d = response.data['files']
            self.assertTrue(a['review'])
            self.assertEqual(b['document_kind'], 'slides')
            self.assertEqual(c['document_kind'], 'past_question')
            self.assertEqual(d['document_kind'], 'past_question')
            self.assertEqual(self.preview(self.shared, *([sample('a.pdf')] * 13)).status_code, 400)

    def test_failed_private_index_rolls_back_new_sections_and_removes_original(self):
        def store(file, **kwargs):
            return {key: kwargs[key] for key in ['public_id', 'type', 'resource_type']}
        with patch('curriculum.personal_documents.cloudinary.uploader.upload', side_effect=store), \
                patch('curriculum.document_index.request_index', side_effect=RuntimeError()), \
                patch('curriculum.personal_documents.PersonalDocuments.remove_original') as remove:
            with self.assertRaises(RuntimeError):
                self.upload_item(self.private, self.new)
            remove.assert_called_once()
        self.assertFalse(PersonalSection.objects.exists())
        self.assertFalse(PersonalDocument.objects.exists())
