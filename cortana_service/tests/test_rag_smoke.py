"""Smoke: cortana_rag prototype still importable (wave 2 must not break RAG)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path


def test_cortana_rag_core_importable():
    root = Path(__file__).resolve().parents[2]
    rag_path = root / "cortana_rag" / "cortana_core.py"
    assert rag_path.exists()
    spec = importlib.util.spec_from_file_location("cortana_core_smoke", rag_path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    assert hasattr(module, "run_turn")
