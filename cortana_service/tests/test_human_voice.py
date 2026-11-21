from cortana_service.services.human_voice import speak_as_friend
from cortana_service.services.retrieval_turn import answer_from_filter_only


def test_dump_becomes_girlfriend_speech() -> None:
    raw = (
        "FILTERED_CONTEXT (только эти факты):\n"
        "• Работа: ИП Цифрового Консалтинга — 15%\n"
        "• Работа: Пусконаладка IT GIP — 43%"
    )
    text = speak_as_friend(raw, "какие цели по работе")
    assert "FILTERED_CONTEXT" not in text
    assert "я рядом" not in text.lower()
    assert "ИП Цифрового Консалтинга" in text
    assert "не присылай" not in text.lower()


def test_filter_fallback_is_not_raw_dump() -> None:
    text = answer_from_filter_only(
        "FILTERED_CONTEXT:\n• Семья: ужин с мамой — 10%",
        "что по семье",
    )
    assert "FILTERED_CONTEXT" not in text
    assert "Смотрю только то, что нашла в фильтре" not in text
    assert "ужин с мамой" in text


def test_extract_answer_from_fenced_payload_and_ignore_context_notes():
    raw = '```json\n{"context_sufficient":true,"answer":"Сегодня в пять встреча."}\n```'
    assert speak_as_friend(raw) == "Сегодня в пять встреча."
    report = "FILTERED_CONTEXT:\nУзкий срез сферы\n### Сфера: Работа\n• Проверить план (id=internal)"
    assert speak_as_friend(report) == "В «Спутнике» записано: Проверить план."
