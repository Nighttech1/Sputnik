"""
MemoryManager — RAG-слой памяти для Кортаны.
Сохраняет диалоги в 04_Raw_Logs (по датам), индексирует в ChromaDB (05_Vector_Index),
подгружает user_profile + system_rules и делает семантический поиск по истории.
"""

import json
import os
from pathlib import Path
from datetime import datetime
from typing import Optional
import threading

try:
    import chromadb
    from chromadb.config import Settings as ChromaSettings
    CHROMA_AVAILABLE = True
except ImportError:
    CHROMA_AVAILABLE = False

def _get_embedding_function():
    """Опционально: sentence-transformers для эмбеддингов (если установлен)."""
    try:
        from chromadb.utils import embedding_functions
        return embedding_functions.SentenceTransformerEmbeddingFunction(
            model_name="all-MiniLM-L6-v2"
        )
    except Exception:
        return None

# Базовый путь к Memory — относительно корня проекта (родитель текущего файла)
_BASE = Path(__file__).resolve().parent.parent / "Memory"
_DIRS = {
    "core": _BASE / "01_Core_Context",
    "entities": _BASE / "02_Entities",
    "projects": _BASE / "02_Entities" / "Projects",
    "summaries": _BASE / "03_Summaries",
    "raw_logs": _BASE / "04_Raw_Logs",
    "vector_index": _BASE / "05_Vector_Index",
}
_COLLECTION_NAME = "cortana_turns"


def _ensure_dirs() -> None:
    """Создаёт все нужные директории, если их ещё нет."""
    for d in _DIRS.values():
        d.mkdir(parents=True, exist_ok=True)


def _load_json(path: Path) -> dict:
    """Безопасно загружает JSON; при ошибке возвращает пустой dict."""
    if not path.exists():
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return {}


def _save_json(path: Path, data: dict) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


class MemoryManager:
    """
    Управление памятью Кортаны: сырые логи по датам + векторный индекс для RAG.
    """

    def __init__(self, memory_root: Optional[Path] = None):
        self._root = memory_root or _BASE
        self._dirs = {k: self._root / p.relative_to(_BASE) for k, p in _DIRS.items()}
        _ensure_dirs()
        self._client = None
        self._collection = None
        self._lock = threading.Lock()
        self._init_vector_db()

    def _init_vector_db(self) -> None:
        """Инициализирует ChromaDB в 05_Vector_Index (персистентно)."""
        if not CHROMA_AVAILABLE:
            return
        try:
            persist_dir = str(self._dirs["vector_index"])
            self._client = chromadb.PersistentClient(
                path=persist_dir,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            emb = _get_embedding_function()
            if emb is not None:
                self._collection = self._client.get_or_create_collection(
                    _COLLECTION_NAME,
                    embedding_function=emb,
                    metadata={"description": "Cortana dialogue turns"},
                )
            else:
                self._collection = None
        except Exception:
            self._client = None
            self._collection = None

    def save_turn(self, user_message: str, ai_response: str) -> None:
        """
        Сохраняет один ход диалога: добавляет в 04_Raw_Logs/YYYY-MM-DD.json
        и асинхронно обновляет векторный индекс (если ChromaDB доступен).
        """
        _ensure_dirs()
        today = datetime.now().strftime("%Y-%m-%d")
        log_file = self._dirs["raw_logs"] / f"{today}.json"
        entry = {
            "ts": datetime.now().isoformat(),
            "user": user_message,
            "assistant": ai_response,
        }
        with self._lock:
            data = _load_json(log_file)
            turns = data.get("turns", [])
            turns.append(entry)
            data["turns"] = turns
            _save_json(log_file, data)
        # Обновление векторного индекса в фоне (один кусок = один ход для поиска)
        if self._collection is not None and CHROMA_AVAILABLE:
            text_for_embed = f"User: {user_message}\nCortana: {ai_response}"
            try:
                id_ = f"{today}_{len(entry)}"
                self._collection.add(
                    documents=[text_for_embed],
                    ids=[id_],
                    metadatas=[{"date": today}],
                )
            except Exception:
                pass

    def retrieve_context(self, user_query: str, top_k: int = 3) -> str:
        """
        Каскадный контекст: всегда user_profile + system_rules,
        затем топ-k релевантных кусков из векторной базы (диалоги/саммари).
        """
        parts = []
        profile_path = self._dirs["core"] / "user_profile.json"
        rules_path = self._dirs["core"] / "system_rules.json"
        profile = _load_json(profile_path)
        rules = _load_json(rules_path)
        if profile:
            parts.append("[Профиль пользователя]")
            parts.append(json.dumps(profile, ensure_ascii=False))
        if rules:
            parts.append("[Системные правила Кортаны]")
            parts.append(rules.get("systemPrompt", ""))
        if self._collection is not None and CHROMA_AVAILABLE and user_query.strip():
            try:
                n = self._collection.count()
                if n == 0:
                    return "\n\n".join(parts) if parts else ""
                results = self._collection.query(
                    query_texts=[user_query],
                    n_results=min(top_k, n),
                )
                if results and results["documents"] and results["documents"][0]:
                    parts.append("[Релевантные фрагменты из памяти]")
                    for doc in results["documents"][0]:
                        parts.append(doc)
            except Exception:
                pass
        return "\n\n".join(parts) if parts else ""
