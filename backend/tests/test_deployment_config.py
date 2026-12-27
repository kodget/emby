import unittest
from django.core.exceptions import ImproperlyConfigured
from backend.deployment_config import validate_deployment


class DeploymentConfigTests(unittest.TestCase):
    def test_render_fails_closed_without_revealing_credentials(self):
        env = {'RENDER': 'true', 'DEBUG': 'true', 'SECRET_KEY': 'dont-print-me',
               'CELERY_TASK_ALWAYS_EAGER': 'true'}
        with self.assertRaises(ImproperlyConfigured) as error:
            validate_deployment(env)
        self.assertNotIn('dont-print-me', str(error.exception))
        for name in ('DEBUG', 'SECRET_KEY', 'REDIS_URL', 'CELERY_TASK_ALWAYS_EAGER'):
            self.assertIn(name, str(error.exception))

    def test_valid_configuration_and_local_development(self):
        validate_deployment({'RENDER': 'true', 'DEBUG': 'False',
                             'SECRET_KEY': 'a' * 50, 'REDIS_URL': 'redis://example.test'})
        validate_deployment({'DEBUG': 'true'})

    def test_vps_requires_production_settings_and_an_explicit_host(self):
        config = {'EMBY_API_HOST': 'api.example.test', 'SECRET_KEY': 'a' * 50,
                  'ALLOWED_HOSTS': 'old.example.test, api.example.test',
                  'FRONTEND_URL': 'https://emby.example.test', 'REDIS_URL': 'redis://cache'}
        validate_deployment(config)
        for key, value in [('ALLOWED_HOSTS', '*'), ('ALLOWED_HOSTS', 'old.example.test'),
                           ('FRONTEND_URL', 'http://localhost'), ('SECRET_KEY', ''),
                           ('REDIS_URL', ''), ('CELERY_TASK_ALWAYS_EAGER', 'true'), ('DEBUG', '1')]:
            with self.subTest(key=key, value=value), self.assertRaises(ImproperlyConfigured) as error:
                validate_deployment({**config, key: value})
            self.assertIn(key, str(error.exception))
