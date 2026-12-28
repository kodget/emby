from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from accounts.onboarding import complete_onboarding
from accounts.serializers import OnboardingSubmitSerializer
from accounts.views import update_profile


class StudyPathTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('student')
        self.path = dict(study_phase='clinical', study_stage='path_pharm', on_posting=False)

    def patch(self, data):
        request = APIRequestFactory().patch('/', data, format='json')
        force_authenticate(request, self.user)
        return update_profile(request)

    def test_onboard_then_change_stage_without_changing_class(self):
        form = OnboardingSubmitSerializer(data=dict(self.path, school_name='LASUCOM',
                                                   set_name='Invictus', class_role='student'))
        self.assertTrue(form.is_valid(), form.errors)
        profile, _ = complete_onboarding(self.user.pk, form.validated_data)
        self.assertEqual(profile.study_stage, 'path_pharm')
        self.assertIs(profile.on_posting, False)
        self.user.refresh_from_db()
        result = self.patch(dict(self.path, study_stage='final_year', on_posting=True, class_group=999))
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.data['user']['on_posting'])
        profile.refresh_from_db()
        self.assertEqual(profile.study_stage, 'final_year')
        self.assertIsNone(profile.class_group_id)

    def test_unknown_or_incomplete_choices_fail_and_legacy_profile_can_still_edit_name(self):
        for data in ({'study_stage': 'bms'}, dict(self.path, study_phase='x'),
                     dict(self.path, study_stage='unknown'), dict(self.path, on_posting=None)):
            self.assertEqual(self.patch(data).status_code, 400)
        self.assertIsNone(self.patch({'first_name': 'Victor'}).data['user']['on_posting'])

    def test_solo_student_can_join_later_without_acquiring_upload_rights(self):
        from accounts.models import ClassGroup, School
        from accounts.onboarding import join_student_class
        from accounts.permissions import can_upload_slides
        from curriculum.class_access import visible
        from curriculum.models import Flashcard, Subject, ScheduleItem
        group = ClassGroup.objects.create(school=School.objects.create(name='School'), set_name='Year 3', code='ABC123')
        course = Subject.objects.create(id='personal-test', name='Medicine', class_group=group)
        data = dict(self.path, school_name='School', set_name='Year 3', class_role='student')
        form = OnboardingSubmitSerializer(data=data)
        self.assertTrue(form.is_valid(), form.errors)
        profile, _ = complete_onboarding(self.user.pk, form.validated_data)
        self.assertTrue(profile.can_access_app)
        self.assertIsNone(profile.class_group_id)
        self.assertFalse(can_upload_slides(profile))
        other = User.objects.create_user('another-student')
        for user in [other, self.user]:
            Flashcard.objects.create(user=user, front='Personal', back='Answer')
            ScheduleItem.objects.create(user=user, title='Review', activity_type='quiz', scheduled_date='2026-01-01')
        Flashcard.objects.create(user=self.user, subject=course, front='Class', back='Answer')
        self.user.refresh_from_db()
        self.assertFalse(visible(Subject, self.user).exists())
        self.assertEqual(list(visible(Flashcard, self.user).values_list('front', flat=True)), ['Personal'])
        self.assertEqual(visible(ScheduleItem, self.user).count(), 1)
        join_student_class(self.user.pk, group.code)
        self.user.refresh_from_db()
        self.assertFalse(can_upload_slides(self.user.profile))
        self.assertEqual(visible(Subject, self.user).get(), course)
        self.assertEqual(visible(Flashcard, self.user).count(), 2)
        self.assertFalse(OnboardingSubmitSerializer(data=dict(data, class_code=group.code,
                                                             class_role='material_uploader')).is_valid())
