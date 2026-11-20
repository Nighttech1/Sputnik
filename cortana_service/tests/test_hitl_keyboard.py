from cortana_service.bot.keyboards import proposal_keyboard


def test_keyboard_has_correct():
    kb = proposal_keyboard("abc")
    flat = [b.text for row in kb.inline_keyboard for b in row]
    assert any("Скорректировать" in t for t in flat)
    datas = [b.callback_data for row in kb.inline_keyboard for b in row]
    assert "correct:abc" in datas
