from cortana_service.bot.keyboards import proposal_keyboard


def test_proposal_keyboard_callbacks():
    kb = proposal_keyboard("prop-123")
    row = kb.inline_keyboard[0]
    datas = [b.callback_data for b in row]
    assert "approve:prop-123" in datas
    assert "correct:prop-123" in datas
    assert "reject:prop-123" in datas
