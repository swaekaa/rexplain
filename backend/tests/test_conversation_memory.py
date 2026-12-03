"""
Tests for thread-level conversation memory, chronological ordering,
bounded history windowing, and cross-user / cross-thread / cross-repo isolation.
"""

from __future__ import annotations

import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.routes.deps import get_current_user, get_optional_user
from app.services import conversation_context, llm_service


class FakeThreadStore:
    """In-memory multi-user, multi-repo thread & message store simulating user_db."""

    def __init__(self):
        self.threads: dict[str, dict] = {
            "thread-u1-repoA-1": {
                "id": "thread-u1-repoA-1",
                "user_id": "user-1",
                "repo_url": "https://github.com/acme/repo-a",
                "title": "Framework Q&A",
            },
            "thread-u1-repoA-2": {
                "id": "thread-u1-repoA-2",
                "user_id": "user-1",
                "repo_url": "https://github.com/acme/repo-a",
                "title": "Other thread same repo",
            },
            "thread-u1-repoB-1": {
                "id": "thread-u1-repoB-1",
                "user_id": "user-1",
                "repo_url": "https://github.com/acme/repo-b",
                "title": "Repo B thread",
            },
            "thread-u2-repoA-1": {
                "id": "thread-u2-repoA-1",
                "user_id": "user-2",
                "repo_url": "https://github.com/acme/repo-a",
                "title": "User 2 secret thread",
            },
            "thread-u1-empty": {
                "id": "thread-u1-empty",
                "user_id": "user-1",
                "repo_url": "https://github.com/acme/repo-a",
                "title": "New Conversation",
            },
        }
        self.messages: dict[str, list[dict]] = {
            "thread-u1-repoA-1": [
                {"id": "m1", "thread_id": "thread-u1-repoA-1", "role": "user", "content": "What framework does this project use?"},
                {"id": "m2", "thread_id": "thread-u1-repoA-1", "role": "assistant", "content": "The project uses FastAPI and React."},
                {"id": "m3", "thread_id": "thread-u1-repoA-1", "role": "user", "content": "Where is auth handled?"},
                {"id": "m4", "thread_id": "thread-u1-repoA-1", "role": "assistant", "content": "Auth is handled in backend/app/routes/auth.py."},
            ],
            "thread-u1-repoA-2": [
                {"id": "o1", "thread_id": "thread-u1-repoA-2", "role": "user", "content": "Unrelated thread topic: Docker setup"},
                {"id": "o2", "thread_id": "thread-u1-repoA-2", "role": "assistant", "content": "Uses Dockerfile with python:3.11-slim."},
            ],
            "thread-u1-repoB-1": [
                {"id": "b1", "thread_id": "thread-u1-repoB-1", "role": "user", "content": "Secret from repo B"},
                {"id": "b2", "thread_id": "thread-u1-repoB-1", "role": "assistant", "content": "Repo B uses Django."},
            ],
            "thread-u2-repoA-1": [
                {"id": "u2-1", "thread_id": "thread-u2-repoA-1", "role": "user", "content": "User 2 private question"},
                {"id": "u2-2", "thread_id": "thread-u2-repoA-1", "role": "assistant", "content": "User 2 private answer"},
            ],
            "thread-u1-empty": [],
        }
        self.counter = 0

    def get_thread(self, thread_id: str, user_id: str):
        t = self.threads.get(thread_id)
        if t and t["user_id"] == user_id:
            return t
        return None

    def get_messages(self, thread_id: str, user_id: str, limit: int | None = None):
        if self.get_thread(thread_id, user_id) is None:
            return []
        msgs = list(self.messages.get(thread_id, []))
        if limit and limit > 0:
            return msgs[-limit:]
        return msgs

    def add_message(self, thread_id: str, role: str, content: str, sources=None, confidence="medium"):
        self.counter += 1
        msg = {
            "id": f"new-{self.counter}",
            "thread_id": thread_id,
            "role": role,
            "content": content,
            "sources": sources or [],
            "confidence": confidence,
        }
        self.messages.setdefault(thread_id, []).append(msg)
        return msg

    def auto_title_thread(self, thread_id: str, user_id: str, first_message: str):
        return True

    def touch_thread_timestamp(self, thread_id: str):
        return True


class _FakeStore:
    size = 2


class _RecordingCompletions:
    def __init__(self, stream_tokens=None):
        self.calls: list[dict] = []
        self.stream_tokens = stream_tokens or ['{"answer": "Look in backend/app/routes.", "sources": ["backend/app/routes/analyze.py"], "confidence": "high"}']

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if kwargs.get("stream"):
            return iter([
                SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=tok))])
                for tok in self.stream_tokens
            ])
        payload = json.dumps({
            "answer": "API layer lives in backend/app/routes.",
            "sources": ["backend/app/routes/analyze.py"],
            "confidence": "high",
        })
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=payload))])


class ConversationMemoryTests(unittest.TestCase):
    def setUp(self):
        self.store = FakeThreadStore()
        self.user1 = {"id": "user-1", "email": "u1@example.com", "name": "User One"}
        self.active_user = self.user1

        app.dependency_overrides[get_optional_user] = lambda: self.active_user
        app.dependency_overrides[get_current_user] = lambda: self.active_user
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_load_thread_history_preserves_order_and_window(self):
        with patch.object(conversation_context, "user_db", self.store):
            full = conversation_context.load_thread_history(
                "thread-u1-repoA-1", self.user1, "https://github.com/acme/repo-a"
            )
            self.assertEqual(len(full), 4)
            self.assertEqual(
                [(m["role"], m["content"]) for m in full],
                [
                    ("user", "What framework does this project use?"),
                    ("assistant", "The project uses FastAPI and React."),
                    ("user", "Where is auth handled?"),
                    ("assistant", "Auth is handled in backend/app/routes/auth.py."),
                ],
            )

            windowed = conversation_context.load_thread_history(
                "thread-u1-repoA-1", self.user1, "https://github.com/acme/repo-a", window_size=2
            )
            self.assertEqual(len(windowed), 2)
            self.assertEqual(windowed[0]["content"], "Where is auth handled?")
            self.assertEqual(windowed[1]["content"], "Auth is handled in backend/app/routes/auth.py.")

    def test_empty_and_unthreaded_return_empty_history(self):
        with patch.object(conversation_context, "user_db", self.store):
            self.assertEqual(
                conversation_context.load_thread_history(None, self.user1, "https://github.com/acme/repo-a"),
                [],
            )
            self.assertEqual(
                conversation_context.load_thread_history("thread-u1-empty", self.user1, "https://github.com/acme/repo-a"),
                [],
            )

    def test_cross_user_cross_repo_and_unauthenticated_isolation(self):
        with patch.object(conversation_context, "user_db", self.store):
            # Cross-user access -> 404
            with self.assertRaises(Exception) as ctx_user:
                conversation_context.load_thread_history(
                    "thread-u2-repoA-1", self.user1, "https://github.com/acme/repo-a"
                )
            self.assertEqual(ctx_user.exception.status_code, 404)

            # Cross-repo access -> 400
            with self.assertRaises(Exception) as ctx_repo:
                conversation_context.load_thread_history(
                    "thread-u1-repoB-1", self.user1, "https://github.com/acme/repo-a"
                )
            self.assertEqual(ctx_repo.exception.status_code, 400)

            # Unauthenticated thread lookup -> 401
            with self.assertRaises(Exception) as ctx_anon:
                conversation_context.load_thread_history(
                    "thread-u1-repoA-1", None, "https://github.com/acme/repo-a"
                )
            self.assertEqual(ctx_anon.exception.status_code, 401)

    def test_post_chat_forwards_thread_history_to_llm(self):
        recorder = _RecordingCompletions()
        fake_client = SimpleNamespace(chat=SimpleNamespace(completions=recorder))

        with (
            patch.object(conversation_context, "user_db", self.store),
            patch("app.routes.chat.get_store", return_value=_FakeStore()),
            patch("app.routes.chat.get_model", return_value=object()),
            patch("app.routes.chat.query_store", return_value=[{"path": "backend/app/routes/analyze.py", "text": "router = APIRouter()"}]),
            patch.object(llm_service, "_get_client", return_value=fake_client),
        ):
            res = self.client.post("/chat/", json={
                "repo_url": "https://github.com/acme/repo-a",
                "question": "Where is the API layer?",
                "thread_id": "thread-u1-repoA-1",
            })

        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(recorder.calls), 1)
        sent_messages = recorder.calls[0]["messages"]
        self.assertEqual(sent_messages[0]["role"], "system")
        self.assertEqual(
            [(m["role"], m["content"]) for m in sent_messages[1:-1]],
            [
                ("user", "What framework does this project use?"),
                ("assistant", "The project uses FastAPI and React."),
                ("user", "Where is auth handled?"),
                ("assistant", "Auth is handled in backend/app/routes/auth.py."),
            ],
        )
        self.assertEqual(sent_messages[-1]["role"], "user")
        self.assertIn("Question: Where is the API layer?", sent_messages[-1]["content"])
        # Ensure messages from other threads / users / repos never leaked into prompt
        serialized = json.dumps(sent_messages)
        self.assertNotIn("User 2 private", serialized)
        self.assertNotIn("Docker setup", serialized)
        self.assertNotIn("Secret from repo B", serialized)

    def test_stream_chat_forwards_history_and_isolates_threads(self):
        recorder = _RecordingCompletions(stream_tokens=[
            '{"answer": "API routes live in routes/."',
            ', "sources": ["backend/app/routes/analyze.py"], "confidence": "high"}',
        ])
        fake_client = SimpleNamespace(chat=SimpleNamespace(completions=recorder))

        with (
            patch.object(conversation_context, "user_db", self.store),
            patch("app.routes.chat.get_store", return_value=_FakeStore()),
            patch("app.routes.chat.get_model", return_value=object()),
            patch("app.routes.chat.query_store", return_value=[{"path": "backend/app/routes/analyze.py", "text": "router = APIRouter()"}]),
            patch.object(llm_service, "_get_client", return_value=fake_client),
        ):
            res = self.client.get(
                "/chat/stream",
                params={
                    "repo_url": "https://github.com/acme/repo-a",
                    "question": "And where are the routes?",
                    "thread_id": "thread-u1-repoA-1",
                },
            )
            self.assertEqual(res.status_code, 200)
            self.assertIn("data: [DONE]", res.text)
            self.assertEqual(len(recorder.calls), 1)
            self.assertEqual(len(recorder.calls[0]["messages"]), 6)  # system + 4 history + current

            # Cross-user thread on /chat/stream must be rejected with 404
            forbidden = self.client.get(
                "/chat/stream",
                params={
                    "repo_url": "https://github.com/acme/repo-a",
                    "question": "Leak it",
                    "thread_id": "thread-u2-repoA-1",
                },
            )
            self.assertEqual(forbidden.status_code, 404)

    def test_thread_send_message_excludes_duplicate_current_turn(self):
        recorder = _RecordingCompletions()
        fake_client = SimpleNamespace(chat=SimpleNamespace(completions=recorder))

        with (
            patch("app.routes.threads.user_db", self.store),
            patch.object(conversation_context, "user_db", self.store),
            patch("app.services.retriever.get_store", return_value=_FakeStore()),
            patch("app.services.embeddings.get_model", return_value=object()),
            patch("app.services.retriever.query_store", return_value=[{"path": "backend/app/routes/analyze.py", "text": "router = APIRouter()"}]),
            patch.object(llm_service, "_get_client", return_value=fake_client),
        ):
            res = self.client.post("/threads/thread-u1-repoA-1/messages", json={
                "content": "Where is the API layer?",
            })

        self.assertEqual(res.status_code, 200)
        sent_messages = recorder.calls[0]["messages"]
        # Prior 4 turns only (current user prompt is the final message once, never duplicated)
        self.assertEqual(len(sent_messages), 6)
        self.assertEqual(
            [m["content"] for m in sent_messages[1:-1]],
            [
                "What framework does this project use?",
                "The project uses FastAPI and React.",
                "Where is auth handled?",
                "Auth is handled in backend/app/routes/auth.py.",
            ],
        )


if __name__ == "__main__":
    unittest.main()
