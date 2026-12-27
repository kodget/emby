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
