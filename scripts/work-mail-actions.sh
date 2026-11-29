#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" | tr -d '\r' > "$tmp/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" | tr -d '\r' > "$tmp/known_hosts"
unset DEPLOY_SSH_KEY DEPLOY_KNOWN_HOSTS
opts=(-i "$tmp/key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$tmp/known_hosts" -o ConnectTimeout=15)
target="$DEPLOY_USER@$DEPLOY_HOST"
# SSH command strings are fixed. Issue text is only passed as data over stdin.
if [[ "$1" == install ]]; then
  tar -czf "$tmp/mail.tgz" cortana_service/work_mail.py cortana_service/work_envelope.py cortana_service/weekly_plan.py cortana_service/services/tactical_log.py
  ssh -T "${opts[@]}" "$target" 'sudo -n install -d -m 0700 -o sputnik -g sputnik /var/lib/sputnik/cortana/work-mail && sudo -n tar -xzf - --no-same-owner -C /opt/sputnik && cd /opt/sputnik && sudo -nu sputnik /opt/sputnik/bot-venv/bin/python -m cortana_service.work_mail public-key' < "$tmp/mail.tgz"
  exit 0
fi
test "$1" = receive
jq -er '.issue.body | select(type=="string" and length > 0 and length <= 60000 and test("^[A-Za-z0-9+/=]+$"))' "$GITHUB_EVENT_PATH" > "$tmp/in"
ssh -T "${opts[@]}" "$target" 'cd /opt/sputnik && sudo -nu sputnik /opt/sputnik/bot-venv/bin/python -m cortana_service.work_mail receive' < "$tmp/in" > "$tmp/out"
python3 - "$tmp/out" "$tmp" <<'PY'
import base64, pathlib, sys
s = pathlib.Path(sys.argv[1]).read_text().strip()
if not s or len(s) > 2000000:
    raise ValueError("Invalid response length")
base64.b64decode(s, validate=True)
chunks = [s[i:i+50000] for i in range(0,len(s),50000)]
for i, part in enumerate(chunks,1):
    (pathlib.Path(sys.argv[2])/f"reply-{i:03d}").write_text(f"Sputnik Work v1 {i}/{len(chunks)}\n{part}")
PY
for part in "$tmp"/reply-*; do
  jq -Rs '{body:.}' "$part" | gh api "repos/$GITHUB_REPOSITORY/issues/$ISSUE/comments" --input - --silent
done
gh api --method PATCH "repos/$GITHUB_REPOSITORY/issues/$ISSUE" -f state=closed --silent
