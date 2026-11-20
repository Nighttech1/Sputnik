from cortana_service.agent.checkpointer import build_checkpointer
from langgraph.checkpoint.sqlite import SqliteSaver


def test_checkpointer_is_sqlite(tmp_path, monkeypatch):
    db = tmp_path / "cp.sqlite"
    monkeypatch.setenv("CORTANA_CHECKPOINT_DB", str(db))
    saver = build_checkpointer()
    assert isinstance(saver, SqliteSaver)
