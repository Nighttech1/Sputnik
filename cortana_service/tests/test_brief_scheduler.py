from cortana_service.services.brief_scheduler import _parse_times


def test_parse_brief_times():
    assert _parse_times("08:00,21:00") == [(8, 0), (21, 0)]
    assert _parse_times("") == []
