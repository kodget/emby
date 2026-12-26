import json
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from credits.services import CreditManager
from curriculum.integrated_cases import integrated_case
from curriculum.tests.test_bank_recovery import BankFixture


class IntegratedCaseTests(BankFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.user.profile.study_stage = 'path_pharm'
        self.user.profile.save()
        self.balance = CreditManager.get_user_balance(self.user)
        self.case = dict(stem='Which finding connects the two lectures?', options=['A', 'B', 'C', 'D'],
                         answer=0, rationale='Compare the two descriptions.', connections=[
                             dict(discipline=key, reasoning='Find this in the lecture.', citation=1)
                             for key in ['pharmacology', 'haematology']])

    def test_five_distinct_processed_sources_and_original_page_numbers(self):
        from curriculum.integrated_cases import DISCIPLINES
        from curriculum.library_tutor import library_context
        from curriculum.models import Slide, SlideContent, SlideDeck, SlidePage

        group = self.slide.class_group
        for i in range(5):
            slide = Slide.objects.create(id=f'case-{i}', title=f'Focus lecture {i}',
                subject=self.slide.subject, uploaded_by=self.user, class_group=group)
            SlideContent.objects.create(slide=slide, is_extracted=True, content_data={'pages': [
                {'text': 'Introduction'}, {}, {'text': f'Focus finding {i}'}]})
        deck = SlideDeck.objects.create(id='assigned', title='Focus duplicate', file_type='pdf',
            class_group=group, uploaded_by=self.user, processing_status='completed',
            curriculum_slide=slide)
        SlidePage.objects.create(deck=deck, slide_number=3, extracted_text='Focus finding 4')
        SlideContent.objects.filter(slide=self.slide).update(
            is_extracted=False, content_data={'text': 'Focus unfinished'})
        context, sources, _ = library_context(self.user, 'focus', matching_only=True,
                                              source_limit=len(DISCIPLINES))
        self.assertEqual({s['id'] for s in sources}, {f'case-{i}' for i in range(5)})
        self.assertEqual([s['page'] for s in sources], [3] * 5)
        self.assertNotIn('unfinished', context)
        self.assertNotIn('Introduction', context)
        SlideContent.objects.filter(slide_id='case-0').update(is_extracted=False)
        _, sources, _ = library_context(self.user, 'focus', matching_only=True,
                                        source_limit=len(DISCIPLINES))
        self.assertEqual(len(sources), 4)

    def generate(self, focus='specimen'):
        request = APIRequestFactory().post('/', {'focus': focus}, format='json')
        force_authenticate(request, self.user)
        return integrated_case(request)

    @patch('curriculum.integrated_cases.llm.chat')
    def test_only_supported_connections_and_class_source_labels_return(self, provider):
        provider.return_value = json.dumps(self.case), 300
        result = self.generate()
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['connections']['pharmacology']['title'], self.slide.title)
        self.assertEqual(CreditManager.get_user_balance(self.user), self.balance - 1)

    @patch('curriculum.integrated_cases.llm.chat')
    def test_missing_evidence_or_membership_never_sends_a_prompt(self, provider):
        self.assertEqual(self.generate('unmatched').status_code, 409)
        self.user.profile.class_group = None
        self.user.profile.save()
        self.assertEqual(self.generate().status_code, 403)
        provider.assert_not_called()
        self.assertEqual(CreditManager.get_user_balance(self.user), self.balance)

    @patch('curriculum.integrated_cases.llm.chat')
    def test_no_charge_for_invented_citation_or_provider_failure(self, provider):
        self.case['connections'][0]['citation'] = 100
        provider.side_effect = [(json.dumps(self.case), 200), RuntimeError('provider outage')]
        for _ in range(2):
            self.assertEqual(self.generate().status_code, 422)
            self.assertEqual(CreditManager.get_user_balance(self.user), self.balance)
