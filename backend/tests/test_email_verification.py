import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import requests

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


class MarketResponse:
    status_code = 200

    def raise_for_status(self):
        pass

    def json(self):
        rows = [[index, 0, 0, 0, 100 + index, 0, 0, 1] for index in range(20)]
        return {"result": {"XXBTZUSD": rows}, "prices": [[i, 100 + i] for i in range(20)]}


# app.py loads market data during import; keep these tests offline and repeatable.
with patch.object(requests, "get", return_value=MarketResponse()):
    import app as backend


class MemoryCollection:
    def __init__(self):
        self.documents = []

    def find_one(self, query):
        for document in self.documents:
            matches = True
            for key, expected in query.items():
                if isinstance(expected, dict) and "$gt" in expected:
                    matches = matches and document.get(key) is not None and document[key] > expected["$gt"]
                else:
                    matches = matches and document.get(key) == expected
            if matches:
                return document.copy()
        return None

    def insert_one(self, document):
        self.documents.append(document.copy())

    def update_one(self, query, update):
        found = self.find_one(query)
        if not found:
            return
        document = next(item for item in self.documents if item["_id"] == found["_id"])
        document.update(update.get("$set", {}))
        for key in update.get("$unset", {}):
            document.pop(key, None)

    def find_one_and_update(self, query, update, return_document=False):
        found = self.find_one(query)
        if not found:
            return None
        self.update_one({"_id": found["_id"]}, update)
        return self.find_one({"_id": found["_id"]}) if return_document else found

    def delete_one(self, query):
        self.documents = [
            item for item in self.documents
            if not all(item.get(key) == value for key, value in query.items())
        ]


class EmailVerificationTests(unittest.TestCase):
    def setUp(self):
        self.auth = backend.AuthService.__new__(backend.AuthService)
        self.auth.users = MemoryCollection()
        self.auth.sessions = MemoryCollection()
        self.auth.chat_sessions = MemoryCollection()
        self.verification_emails = []
        self.admin_emails = []
        self.send_verification_patch = patch.object(
            backend, "send_verification_email",
            side_effect=lambda email, token: self.verification_emails.append((email, token)),
        )
        self.admin_patch = patch.object(
            backend, "send_email", side_effect=lambda *args: self.admin_emails.append(args)
        )
        self.send_verification_patch.start()
        self.admin_patch.start()

    def tearDown(self):
        self.send_verification_patch.stop()
        self.admin_patch.stop()

    def test_signup_is_unverified_and_token_is_single_use(self):
        result, status = self.auth.signup("user@example.com", "correct horse")
        self.assertEqual(status, 201)
        self.assertNotIn("token", result)
        self.assertFalse(self.auth.users.documents[0]["is_verified"])
        token = self.verification_emails[0][1]

        self.assertEqual(self.auth.verify_email(token)[1], 200)
        user = self.auth.users.documents[0]
        self.assertTrue(user["is_verified"])
        self.assertNotIn("verification_token_hash", user)
        self.assertEqual(self.auth.verify_email(token)[1], 400)
        self.assertEqual(self.auth.login("user@example.com", "correct horse")[1], 200)

    def test_unverified_login_is_forbidden(self):
        self.auth.signup("user@example.com", "correct horse")
        result, status = self.auth.login("user@example.com", "correct horse")
        self.assertEqual(status, 403)
        self.assertEqual(result["error"], "EMAIL_NOT_VERIFIED")

    def test_expired_token_is_rejected(self):
        self.auth.signup("user@example.com", "correct horse")
        self.auth.users.documents[0]["verification_expires_at"] = datetime.utcnow() - timedelta(seconds=1)
        self.assertEqual(self.auth.verify_email(self.verification_emails[0][1])[1], 400)

    def test_resend_obeys_cooldown(self):
        self.auth.signup("user@example.com", "correct horse")
        self.assertEqual(self.auth.resend_verification("user@example.com")[1], 429)

    def test_admin_notification_failure_does_not_reverse_verification(self):
        self.auth.signup("user@example.com", "correct horse")
        with patch.object(backend, "send_email", side_effect=RuntimeError("SMTP unavailable")):
            result, status = self.auth.verify_email(self.verification_emails[0][1])
        self.assertEqual(status, 200)
        self.assertTrue(self.auth.users.documents[0]["is_verified"])

    def test_signup_mail_failure_removes_unverified_account(self):
        with patch.object(backend, "send_verification_email", side_effect=RuntimeError("SMTP unavailable")):
            result, status = self.auth.signup("user@example.com", "correct horse")
        self.assertEqual(status, 502)
        self.assertEqual(self.auth.users.documents, [])

    def test_disposable_and_invalid_addresses_are_rejected(self):
        self.assertIn("Disposable", backend.validate_email_address("x@sub.mailinator.com"))
        self.assertIn("Invalid", backend.validate_email_address("not-an-email"))
        if backend.dns is not None:
            with patch.object(backend.dns.resolver, "resolve", side_effect=RuntimeError("NXDOMAIN")):
                self.assertIn("MX", backend.validate_email_address("x@example.invalid"))

    def test_email_domain_validation(self):
        for address in (
            "x@example..com",
            "x@-example.com",
            "x@example-.com",
            "x@.example.com",
            "x@" + "a" * 64 + ".com",
        ):
            self.assertIn("Invalid", backend.validate_email_address(address))
        with patch.object(backend.dns.resolver, "resolve", return_value=[object()]) if backend.dns is not None else patch.object(
            backend.socket, "getaddrinfo", return_value=[object()]
        ):
            self.assertIsNone(backend.validate_email_address("x@sub.example.com"))

    def test_unverified_users_are_forbidden_from_quota_and_chat(self):
        unverified = {"_id": "test-user", "email": "user@example.com", "is_verified": False}
        fake_auth = type("FakeAuth", (), {"verify_token": lambda _self, _token: unverified})()
        with patch.object(backend, "auth_service", fake_auth):
            quota = backend.app.test_client().get("/api/quota", headers={"Authorization": "Bearer test"})
            chat = backend.app.test_client().post(
                "/api/chat", json={"message": "hello"},
                headers={"Authorization": "Bearer test"},
            )
        self.assertEqual(quota.status_code, 403)
        self.assertEqual(chat.status_code, 403)
        self.assertEqual(quota.json["limit"], 0)
        self.assertEqual(chat.json["error"], "EMAIL_NOT_VERIFIED")

    def test_signup_rate_limit_returns_429_after_five_attempts(self):
        fake_auth = type("FakeAuth", (), {
            "signup_attempts": None,
            "signup_attempts_memory": {},
            "signup": lambda _self, *_args: ({"success": False}, 503),
        })()
        client = backend.app.test_client()
        with patch.object(backend, "auth_service", fake_auth), patch.object(
            backend, "validate_email_address", return_value=None
        ):
            statuses = [client.post("/auth/signup", json={"email": "u@example.com", "password": "123456"}).status_code for _ in range(6)]
        self.assertEqual(statuses, [503, 503, 503, 503, 503, 429])


if __name__ == "__main__":
    unittest.main()
