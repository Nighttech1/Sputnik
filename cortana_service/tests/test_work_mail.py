import time
import uuid
from unittest.mock import Mock

from cortana_service import work_mail
from cortana_service.work_envelope import identity, seal, unseal


def test_replayed_envelope_only_executes_once(tmp_path, monkeypatch):
    server, client = tmp_path / "server", tmp_path / "client"
    _, public = identity(server)
    key, reply = identity(client)
    execute = Mock(return_value={"status": "saved-and-read-back"})
    monkeypatch.setattr(work_mail, "client", lambda: object())
    monkeypatch.setattr(work_mail, "execute", execute)
    rid = str(uuid.uuid4())
    request = {"command": "add-task", "fields": [], "id": rid, "expires": int(time.time()) + 900,
               "reply_cert": reply.read_text()}
    envelope = seal(public, request)
    response = work_mail.process(server, envelope)
    assert unseal(key, reply, response)["ok"]
    assert work_mail.process(server, envelope) == response
    execute.assert_called_once()
    expired = dict(request, id=str(uuid.uuid4()), expires=0)
    result = unseal(key, reply, work_mail.process(server, seal(public, expired)))
    assert not result["ok"]
    execute.assert_called_once()
