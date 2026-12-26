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
