from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any


@dataclass
class PendingHitl:
    thread_id: str
    proposal_id: str
    proposal_card: dict[str, Any]
    awaiting_correction: bool = False


@dataclass
class SessionStore:
    """In-memory TG sessions (single bot process)."""

    threads: dict[str, str] = field(default_factory=dict)
    pending_by_chat: dict[str, PendingHitl] = field(default_factory=dict)
    pending_by_proposal: dict[str, PendingHitl] = field(default_factory=dict)
    last_text_by_chat: dict[str, str] = field(default_factory=dict)
    dialog_by_chat: dict[str, deque[str]] = field(default_factory=dict)
    awaiting_event_day: dict[str, str] = field(default_factory=dict)
    awaiting_calendar_link: set[str] = field(default_factory=set)
    awaiting_schedule_constraints: set[str] = field(default_factory=set)
    awaiting_schedule_review: set[str] = field(default_factory=set)
    awaiting_psych_portrait: set[str] = field(default_factory=set)
    _dialog_maxlen: int = 16

    def begin_psych_portrait(self, chat_id: str | int) -> None:
        self.awaiting_psych_portrait.add(str(chat_id))

    def clear_psych_portrait(self, chat_id: str | int) -> None:
        self.awaiting_psych_portrait.discard(str(chat_id))

    def is_awaiting_psych_portrait(self, chat_id: str | int) -> bool:
        return str(chat_id) in self.awaiting_psych_portrait

    def begin_calendar_link(self, chat_id: str | int) -> None:
        self.awaiting_calendar_link.add(str(chat_id))

    def clear_calendar_link(self, chat_id: str | int) -> None:
        self.awaiting_calendar_link.discard(str(chat_id))

    def is_awaiting_calendar_link(self, chat_id: str | int) -> bool:
        return str(chat_id) in self.awaiting_calendar_link

    def begin_schedule_constraints(self, chat_id: str | int) -> None:
        self.awaiting_schedule_constraints.add(str(chat_id))
        self.awaiting_schedule_review.discard(str(chat_id))

    def clear_schedule_constraints(self, chat_id: str | int) -> None:
        self.awaiting_schedule_constraints.discard(str(chat_id))

    def is_awaiting_schedule_constraints(self, chat_id: str | int) -> bool:
        return str(chat_id) in self.awaiting_schedule_constraints

    def begin_schedule_review(self, chat_id: str | int) -> None:
        self.awaiting_schedule_review.add(str(chat_id))
        self.awaiting_schedule_constraints.discard(str(chat_id))

    def clear_schedule_review(self, chat_id: str | int) -> None:
        self.awaiting_schedule_review.discard(str(chat_id))

    def is_awaiting_schedule_review(self, chat_id: str | int) -> bool:
        return str(chat_id) in self.awaiting_schedule_review

    def chat_thread(self, chat_id: str | int) -> str:
        key = str(chat_id)
        if key not in self.threads:
            self.threads[key] = f"tg-{key}"
        return self.threads[key]

    def remember_text(self, chat_id: str | int, text: str) -> None:
        self.last_text_by_chat[str(chat_id)] = text

    def previous_text(self, chat_id: str | int) -> str | None:
        return self.last_text_by_chat.get(str(chat_id))

    def _dialog(self, chat_id: str | int) -> deque[str]:
        key = str(chat_id)
        if key not in self.dialog_by_chat:
            self.dialog_by_chat[key] = deque(maxlen=self._dialog_maxlen)
        return self.dialog_by_chat[key]

    def remember_dialog_turn(
        self,
        chat_id: str | int,
        *,
        user_text: str | None = None,
        assistant_text: str | None = None,
    ) -> None:
        buf = self._dialog(chat_id)
        if user_text and user_text.strip():
            buf.append(f"Алик: {user_text.strip()[:500]}")
        if assistant_text and assistant_text.strip():
            buf.append(f"Кортана: {assistant_text.strip()[:700]}")

    def dialog_recent_text(self, chat_id: str | int, *, limit: int = 12) -> str:
        buf = list(self._dialog(chat_id))
        if not buf:
            return ""
        return "\n".join(buf[-limit:])

    def set_pending(self, chat_id: str | int, pending: PendingHitl) -> None:
        key = str(chat_id)
        self.pending_by_chat[key] = pending
        self.pending_by_proposal[pending.proposal_id] = pending

    def get_pending_by_chat(self, chat_id: str | int) -> PendingHitl | None:
        return self.pending_by_chat.get(str(chat_id))

    def get_pending_by_proposal(self, proposal_id: str) -> PendingHitl | None:
        return self.pending_by_proposal.get(proposal_id)

    def mark_awaiting_correction(self, proposal_id: str) -> PendingHitl | None:
        pending = self.pending_by_proposal.get(proposal_id)
        if not pending:
            return None
        pending.awaiting_correction = True
        return pending

    def clear_pending(self, chat_id: str | int, proposal_id: str | None = None) -> None:
        key = str(chat_id)
        old = self.pending_by_chat.pop(key, None)
        pid = proposal_id or (old.proposal_id if old else None)
        if pid:
            self.pending_by_proposal.pop(pid, None)
