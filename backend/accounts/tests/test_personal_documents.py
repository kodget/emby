from unittest.mock import patch
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from accounts.models import ClassGroup, School
from accounts.onboarding import join_student_class
from curriculum.models import PersonalDocument, SlideDeck, Slide


@override_settings(ROOT_URLCONF='curriculum.urls')
class PersonalDocumentTests(TestCase):
    def setUp(self):
        self.group = ClassGroup.objects.create(school=School.objects.create(name='Emby School'),
                                               set_name='Final', code='123123')
        self.student = User.objects.create_user('independent')
        self.peer = User.objects.create_user('classmate')
        for user in (self.student, self.peer):
            user.profile.onboarding_completed = True
            user.profile.save()
        self.api = APIClient()
        self.api.force_authenticate(self.student)
        self.url = '/personal-documents/'

    def upload(self, **extra):
        return self.api.post(self.url, {'title': 'Lecture', 'file': SimpleUploadedFile('lecture.pdf', b'%PDF-1.7'),
                                        'pages': 2, **extra}, format='multipart')

    @patch('curriculum.personal_documents.cloudinary.uploader.destroy', return_value={'result': 'ok'})
    @patch('curriculum.personal_documents.requests.get')
    @patch('curriculum.personal_documents.cloudinary.utils.private_download_url', return_value='https://storage.invalid')
    @patch('curriculum.personal_documents.cloudinary.uploader.upload')
    def test_private_before_and_after_joining(self, put, signed, download, remove):
        put.side_effect = lambda file, **kwargs: kwargs
        made = self.upload()
        self.assertEqual(made.status_code, 201, made.data)
        self.assertEqual(put.call_args.kwargs['type'], 'authenticated')
        self.assertNotIn('public_id', made.data)
        path = self.url + made.data['id'] + '/'
        self.assertEqual(self.api.patch(path, {'page': 2}, format='json').status_code, 200)
        for user in (self.student, self.peer):
            join_student_class(user.pk, self.group.code)
            user.refresh_from_db()
        self.api.force_authenticate(self.peer)
        self.assertEqual(self.api.get(self.url).data, [])
        self.assertEqual(self.api.get(path).status_code, 404)
        self.assertEqual(self.api.patch(path, {'page': 1}, format='json').status_code, 404)
        self.assertEqual(self.api.delete(path).status_code, 404)
        signed.assert_not_called()
        remove.assert_not_called()
        self.api.force_authenticate(self.student)
        self.assertEqual(self.api.get(self.url).data[0]['page'], 2)
        download.return_value.status_code = 200
        download.return_value.iter_content.return_value = [b'%PDF-1.7']
        result = self.api.get(path)
        self.assertIn('no-store', result['Cache-Control'])
        self.assertEqual(b''.join(result.streaming_content), b'%PDF-1.7')
        self.assertEqual(self.upload().status_code, 201)
        self.assertFalse(SlideDeck.objects.exists() or Slide.objects.exists())
        self.assertEqual(self.api.delete(path).status_code, 204)
        self.assertEqual(PersonalDocument.objects.count(), 1)

    @patch('curriculum.personal_documents.cloudinary.uploader.upload')
    def test_cannot_assign_owner_or_share_or_save_a_public_original(self, put):
        self.assertEqual(self.upload(owner=self.peer.pk).status_code, 400)
        self.assertEqual(self.upload(class_group=self.group.pk).status_code, 400)
        put.assert_not_called()
        put.return_value = {'type': 'upload', 'public_id': 'untrusted'}
        self.assertEqual(self.upload().status_code, 503)
        self.assertFalse(PersonalDocument.objects.exists())
