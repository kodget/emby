"""Provide two disposable, signed-in accounts for the browser integration test."""
import contextlib
import json
import os
import secrets
import sys
from datetime import timedelta


def students():
    os.environ["DJANGO_SETTINGS_MODULE"] = "tests.integration_settings"
    os.environ.pop("EMBY_TEST_POSTGRES", None)
    import django
    django.setup()
    from django.contrib.auth.models import User
    from django.core.management import call_command
    from django.db import connection
    from django.utils import timezone
    from rest_framework.test import APIClient
    from accounts.models import ClassGroup, School

    if connection.settings_dict["NAME"] != ":memory:":
        raise RuntimeError("The browser fixtures require disposable SQLite")
    call_command("migrate", verbosity=0, interactive=False)
    school = School.objects.create(name="Example Medical School")
    group = ClassGroup.objects.create(school=school, set_name="Invictus", code="293145")
    profiles = []
    for name in ("Amaka", "Victor"):
        email = f"{name.lower()}@example.test"
        password = secrets.token_urlsafe()
        user = User.objects.create_user(email, email, password, first_name=name)
        p = user.profile
        p.email_verified = p.onboarding_completed = True
        p.study_phase, p.study_stage, p.on_posting = "preclinical", "bms", False
        p.subscription_tier = "premium"
        p.subscription_expires_at = timezone.now() + timedelta(days=1)
        if name == "Amaka":
            p.school, p.class_group, p.set_name = school, group, group.set_name
        p.save()
        client = APIClient()
        login = client.post("/auth/login/", {"email": email, "password": password}, format="json")
        if login.status_code != 200:
            raise RuntimeError("Fixture login failed")
        client.credentials(HTTP_AUTHORIZATION="Bearer " + login.json()["tokens"]["access"])
        profile = client.get("/auth/profile/")
        if profile.status_code != 200 or not profile.json().get("is_premium"):
            raise RuntimeError("The signed-in student's profile could not be loaded")
        profiles.append(profile.json())
    return profiles


if __name__ == "__main__":
    with contextlib.redirect_stdout(sys.stderr):
        accounts = students()
    # Only the public test profile contract is needed. Never export session tokens.
    print(json.dumps(accounts))
