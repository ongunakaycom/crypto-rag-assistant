import sys
import unittest
from datetime import datetime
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


class GoogleAuthTests(unittest.TestCase):
    VALID_ID_TOKEN = "valid.google.id.token"
    INVALID_ID_TOKEN = "invalid.google.id.token"

    def setUp(self):
        # A real AuthService instance (bypassing __init__ so no Mongo is needed)
        # with in-memory collections, patched in as the module-level auth_service
        # so the /auth/google route uses it.
        self.auth = backend.AuthService.__new__(backend.AuthService)
        self.auth.users = MemoryCollection()
        self.auth.sessions = MemoryCollection()
        self.auth.chat_sessions = MemoryCollection()
        self.auth_service_patch = patch.object(backend, "auth_service", self.auth)
        self.auth_service_patch.start()

        # Force client id resolution to a known value (env var path).
        self.client_id_patch = patch.object(
            backend.Config, "GOOGLE_CLIENT_ID",
            "139402313513-vd2ad8e4m2umup2ri5gp7s40072h6jam.apps.googleusercontent.com",
        )
        self.client_id_patch.start()

        # Mock google ID token verification.
        self.verify_patch = patch.object(backend.google_id_token, "verify_oauth2_token")
        self.mock_verify = self.verify_patch.start()
        self.mock_verify.return_value = {
            "iss": "accounts.google.com",
            "email_verified": True,
            "email": "user@gmail.com",
            "name": "User Name",
            "picture": "https://example.com/photo.jpg",
            "aud": backend.Config.GOOGLE_CLIENT_ID,
        }

    def tearDown(self):
        self.auth_service_patch.stop()
        self.client_id_patch.stop()
        self.verify_patch.stop()

    def _post_google(self, credential=VALID_ID_TOKEN):
        return backend.app.test_client().post(
            "/auth/google",
            json={"credential": credential},
            content_type="application/json",
        )

    def test_valid_google_login_creates_new_verified_user(self):
        result = self._post_google()
        self.assertEqual(result.status_code, 200)
        data = result.get_json()
        self.assertTrue(data["success"])
        self.assertTrue(data["token"])
        self.assertEqual(data["user"]["email"], "user@gmail.com")
        self.assertEqual(data["user"]["name"], "User Name")

        user = self.auth.users.documents[0]
        self.assertEqual(user["email"], "user@gmail.com")
        self.assertTrue(user["is_verified"])
        self.assertIsNone(user["password_hash"])  # OAuth-only, no password login
        self.assertEqual(user["oauth_provider"], "google")

    def test_google_login_returns_same_structure_as_login(self):
        result = self._post_google()
        data = result.get_json()
        self.assertIn("success", data)
        self.assertIn("token", data)
        self.assertIn("user", data)
        self.assertIsInstance(data["token"], str)
        self.assertIsInstance(data["user"], dict)
        self.assertEqual(data["user"]["id"], self.auth.users.documents[0]["_id"])

    def test_google_login_upgrades_existing_unverified_user(self):
        # Pre-existing email/password user, unverified, with empty name.
        self.auth.users.insert_one({
            "_id": "existing-user",
            "email": "user@gmail.com",
            "name": "",
            "password_hash": backend.generate_password_hash("password123"),
            "created_at": datetime.utcnow(),
            "is_verified": False,
            "photoURL": None,
        })
        result = self._post_google()
        self.assertEqual(result.status_code, 200)
        data = result.get_json()
        self.assertTrue(data["success"])
        user = self.auth.users.find_one({"email": "user@gmail.com"})
        self.assertTrue(user["is_verified"])  # upgraded by Google verification
        self.assertEqual(user["name"], "User Name")  # missing display name filled
        self.assertEqual(user["photoURL"], "https://example.com/photo.jpg")

    def test_google_login_existing_verified_user_keeps_session_structure(self):
        self.auth.users.insert_one({
            "_id": "existing-user",
            "email": "user@gmail.com",
            "name": "Existing",
            "password_hash": None,
            "created_at": datetime.utcnow(),
            "is_verified": True,
            "photoURL": None,
            "oauth_provider": "google",
        })
        result = self._post_google()
        self.assertEqual(result.status_code, 200)
        data = result.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["user"]["email"], "user@gmail.com")

    def test_invalid_google_token_rejected_401(self):
        self.mock_verify.side_effect = Exception("Token verification failed")
        result = self._post_google(credential=self.INVALID_ID_TOKEN)
        self.assertEqual(result.status_code, 401)
        data = result.get_json()
        self.assertFalse(data["success"])
        self.assertEqual(len(self.auth.users.documents), 0)  # no user created

    def test_unverified_issuer_rejected_401(self):
        self.mock_verify.return_value = {
            "iss": "https://not-google.example.com",
            "email_verified": True,
            "email": "evil@example.com",
            "name": "Evil",
            "aud": backend.Config.GOOGLE_CLIENT_ID,
        }
        result = self._post_google()
        self.assertEqual(result.status_code, 401)
        self.assertEqual(len(self.auth.users.documents), 0)

    def test_unverified_email_rejected_401(self):
        self.mock_verify.return_value = {
            "iss": "accounts.google.com",
            "email_verified": False,
            "email": "user@gmail.com",
            "name": "User",
            "aud": backend.Config.GOOGLE_CLIENT_ID,
        }
        result = self._post_google()
        self.assertEqual(result.status_code, 401)
        self.assertEqual(len(self.auth.users.documents), 0)

    def test_missing_audience_rejected_401(self):
        self.mock_verify.return_value = {
            "iss": "accounts.google.com",
            "email_verified": True,
            "email": "user@gmail.com",
            "name": "User",
            "aud": "wrong-audience",
        }
        result = self._post_google()
        self.assertEqual(result.status_code, 401)
        self.assertEqual(len(self.auth.users.documents), 0)

    def test_missing_credential_returns_400(self):
        result = backend.app.test_client().post(
            "/auth/google",
            json={"credential": ""},
            content_type="application/json",
        )
        self.assertEqual(result.status_code, 400)
        self.assertFalse(result.get_json()["success"])


if __name__ == "__main__":
    unittest.main()
