"""C-164: operating protocols loaded into system_for_turn."""

from __future__ import annotations

from cortana_service.agent.prompts import (
    SYSTEM_PROMPT,
    coaching_directives_block,
    load_coaching_directives,
)
from cortana_service.services.retrieval_turn import system_for_turn


def test_directives_file_loaded():
    body = load_coaching_directives()
    assert "18:30" in body
    assert "1.5" in body
    assert "One Big Thing" in body or "одна задача" in body.lower()
    assert "свидан" in body.lower()


def test_system_prompt_bridges_protocols():
    assert "OPERATING_PROTOCOLS" in SYSTEM_PROMPT or "18:30" in SYSTEM_PROMPT
    assert "сократическ" in SYSTEM_PROMPT.lower() or "коуч" in SYSTEM_PROMPT.lower()


def test_system_for_turn_includes_full_directives():
    block = coaching_directives_block()
    assert "OPERATING_PROTOCOLS" in block
    assert "18:30" in block
    sys_p = system_for_turn()
    assert "OPERATING_PROTOCOLS" in sys_p
    assert "18:30" in sys_p
    assert "Множитель" in sys_p or "1.5" in sys_p
    # persona + anti-hallucination still present
    assert "Алик" in sys_p
    assert "need_vector_search" in sys_p or "FILTERED_CONTEXT" in sys_p or "выдумыв" in sys_p.lower()
