"""
conversation_context.py
-----------------------
Loads bounded, strictly isolated conversation history for a thread from PostgreSQL
and shapes it into LLM chat turns + follow-up-aware retrieval queries.

Isolation guarantees:
  - Enforces thread ownership via `user_db.get_thread(thread_id, user_id)`.
  - Verifies the thread's `repo_url` matches the requested repository URL so
    conversations from another repo cannot bleed into the current prompt.
  - Fetches only a recent chronological window (bounded by message count & chars),
    leaving a clean extension point for future rolling conversation summaries.
"""

from __future__ import annotations

from typing import Optional
from fastapi import HTTPException

from app.services import user_db

DEFAULT_HISTORY_WINDOW = 12
DEFAULT_MAX_HISTORY_CHARS = 8000
DEFAULT_MAX_TURN_CHARS = 1600


def _norm_repo(url: str) -> str:
    return (url or "").strip().rstrip("/").removesuffix(".git").lower()


def load_thread_history(
    thread_id: Optional[str],
    current_user: Optional[dict],
    repo_url: str,
    *,
    window_size: int = DEFAULT_HISTORY_WINDOW,
    max_chars: int = DEFAULT_MAX_HISTORY_CHARS,
    exclude_message_id: Optional[str] = None,
) -> list[dict[str, str]]:
    """
    Retrieve chronological `[{"role": "user"|"assistant", "content": "..."}]` turns
    for `thread_id`, enforcing user ownership and repository matching.

    Returns [] cleanly when no `thread_id` is supplied (anonymous/unthreaded chat).
    Raises 401 if `thread_id` is given without an authenticated user, 404 if the
    thread does not exist or belongs to another user, and 400 if the thread belongs
    to a different repository.
    """
    if not thread_id:
        return []

    if not current_user or not current_user.get("id"):
        raise HTTPException(
            status_code=401,
            detail="Authentication required to access thread history.",
        )

    user_id = current_user["id"]
    thread = user_db.get_thread(thread_id, user_id)
    if thread is None:
        raise HTTPException(status_code=404, detail="Thread not found.")

    if repo_url and _norm_repo(thread.get("repo_url", "")) != _norm_repo(repo_url):
        raise HTTPException(
            status_code=400,
            detail="Thread does not belong to the requested repository.",
        )

    fetch_limit = window_size + (1 if exclude_message_id else 0)
    raw_messages = user_db.get_messages(thread_id, user_id, limit=fetch_limit)
    if not raw_messages:
        return []

    # Future hook: prepend a persisted thread summary message before recent turns.
    bounded_reversed: list[dict[str, str]] = []
    used_chars = 0

    for msg in reversed(raw_messages):
        if exclude_message_id and msg.get("id") == exclude_message_id:
            continue

        role = msg.get("role")
        if role not in ("user", "assistant"):
            continue

        text = (msg.get("content") or "").strip()
        if not text:
            continue

        if len(text) > DEFAULT_MAX_TURN_CHARS:
            text = text[:DEFAULT_MAX_TURN_CHARS].rstrip() + "…"

        if used_chars + len(text) > max_chars and bounded_reversed:
            break

        bounded_reversed.append({"role": role, "content": text})
        used_chars += len(text)
        if len(bounded_reversed) >= window_size:
            break

    bounded_reversed.reverse()
    return bounded_reversed


def build_retrieval_query(
    question: str,
    history: Optional[list[dict[str, str]]],
) -> str:
    """
    Expand vague follow-up questions with recent user questions from the same
    thread so vector/TF-IDF retrieval stays anchored on the active subject.
    """
    q = (question or "").strip()
    if not history:
        return q

    recent_user_turns = [
        m["content"]
        for m in history
        if m.get("role") == "user" and m.get("content")
    ][-2:]
    if not recent_user_turns:
        return q

    prior_context = " | ".join(t[:240] for t in recent_user_turns)
    return f"{q}\nPrevious questions: {prior_context}"
