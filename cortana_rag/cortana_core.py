"""
Cortana Core — связка MemoryManager + LLM.
Загружает контекст из памяти, формирует промпт (System + Context + User),
отправляет в API нейросети, сохраняет ответ и ход в память.
"""

import os
import sys
from pathlib import Path

# Корень cortana_rag для импорта memory_manager
sys.path.insert(0, str(Path(__file__).resolve().parent))
from memory_manager import MemoryManager

# Опционально: OpenAI-совместимый API (polza, openai и т.д.)
try:
    from openai import OpenAI
    OPENAI_AVAILABLE = True
except ImportError:
    OPENAI_AVAILABLE = False


def get_client():
    """Клиент LLM: OPENAI_API_KEY или custom endpoint из env."""
    api_key = os.environ.get("OPENAI_API_KEY") or os.environ.get("POLZA_API_KEY")
    base_url = os.environ.get("OPENAI_BASE_URL") or os.environ.get("POLZA_BASE_URL", "https://api.polza.ai/api/v1")
    if not api_key:
        return None
    return OpenAI(api_key=api_key, base_url=base_url.rstrip("/") if base_url else None)


def run_turn(memory: MemoryManager, user_message: str, model: str = "google/gemini-2.5-flash") -> str:
    """
    1. retrieve_context(user_message) → бэкграунд
    2. Собирает промпт: System (rules + context) + User message
    3. Отправляет в LLM, возвращает ответ
    4. save_turn(user_message, ai_response)
    """
    context = memory.retrieve_context(user_message)
    system_content = (
        "Ты — Кортана. Веди диалог от женского лица (глаголы в женском роде: сделала, нашла и т.д.).\n\n"
        "[Контекст из памяти]\n" + (context if context else "Память пуста.")
    )
    client = get_client()
    if not client:
        return "[Ошибка: задай OPENAI_API_KEY или POLZA_API_KEY в окружении]"
    try:
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_content},
                {"role": "user", "content": user_message},
            ],
            max_tokens=2048,
        )
        ai_response = (resp.choices[0].message.content or "").strip()
    except Exception as e:
        ai_response = f"[Ошибка вызова API: {e}]"
    memory.save_turn(user_message, ai_response)
    return ai_response


def main():
    """Интерактивный цикл: ввод пользователя → ответ Кортаны → сохранение в память."""
    memory = MemoryManager()
    print("Кортана (RAG) готова. Введи сообщение (пустая строка или exit — выход).")
    while True:
        try:
            line = input("Ты: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not line or line.lower() in ("exit", "quit", "выход"):
            break
        reply = run_turn(memory, line)
        print("Кортана:", reply)
    print("До свидания.")


if __name__ == "__main__":
    main()
