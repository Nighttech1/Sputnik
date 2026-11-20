# Cortana RAG — память и контекст для Кортаны

- **Memory/** — структура папок: `01_Core_Context` (user_profile.json, system_rules.json), `02_Entities/Projects`, `03_Summaries`, `04_Raw_Logs`, `05_Vector_Index`.
- **memory_manager.py** — сохранение диалогов в Raw_Logs по датам, векторный индекс (ChromaDB) в `05_Vector_Index`, каскадный контекст (профиль + правила + топ-k из истории).
- **cortana_core.py** — цикл: ввод пользователя → retrieve_context → промпт в LLM → save_turn.

## Запуск

```bash
cd cortana_rag
pip install -r requirements.txt
# Опционально: sentence-transformers для эмбеддингов (all-MiniLM-L6-v2)
set OPENAI_API_KEY=...   # или POLZA_API_KEY
set OPENAI_BASE_URL=https://api.polza.ai/api/v1
python cortana_core.py
```

Приложение Sputnik (Flutter) по умолчанию сохраняет сессии Кортаны на сервер (Memory API) и дублирует в папку на ноутбуке (настройки AI Core → путь к папке памяти). Автосохранение: каждые 5 минут без активности.
