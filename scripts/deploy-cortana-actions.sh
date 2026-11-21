#!/usr/bin/env bash
set -euo pipefail

: "${DEPLOY_HOST:?Set INFINITYS_DOOR_VPS_HOST}"
: "${DEPLOY_USER:?Set INFINITYS_DOOR_VPS_USER}"
: "${DEPLOY_SSH_KEY:?Set INFINITYS_DOOR_VPS_SSH_KEY}"
: "${DEPLOY_KNOWN_HOSTS:?Set BM_VPS_KNOWN_HOSTS}"
[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
[[ "$DEPLOY_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_-]*$ ]]

umask 077
work_dir=$(mktemp -d)
trap 'rm -rf -- "$work_dir"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" | tr -d '\r' > "$work_dir/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" | tr -d '\r' > "$work_dir/known_hosts"
unset DEPLOY_SSH_KEY DEPLOY_KNOWN_HOSTS

target="$DEPLOY_USER@$DEPLOY_HOST"
options=(-i "$work_dir/key" -o IdentitiesOnly=yes -o BatchMode=yes
         -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$work_dir/known_hosts"
         -o ConnectTimeout=15)

ssh -p 22 "${options[@]}" "$target" 'test -d /opt/sputnik/cortana_service &&
  test -x /opt/sputnik/bot-venv/bin/python &&
  systemctl cat cortana-bot.service >/dev/null'
echo 'SSH and Sputnik Cortana service verified.'

[[ "${PUBLISH:-false}" == true ]] || exit 0
ssh -p 22 "${options[@]}" "$target" 'test "$(id -u)" = 0 || sudo -n true'
release_id=$(date -u +%Y%m%d%H%M%S)
tar -czf "$work_dir/cortana-$release_id.tgz" --exclude='.env' --exclude='data' \
  --exclude='__pycache__' --exclude='.venv' --exclude='.pytest_cache' --exclude='tests' \
  cortana_service cortana_rag
cp scripts/publish-cortana.sh "$work_dir/publish-cortana-$release_id.sh"
scp -P 22 "${options[@]}" "$work_dir/cortana-$release_id.tgz" \
  "$work_dir/publish-cortana-$release_id.sh" "$target:/tmp/"
ssh -p 22 "${options[@]}" "$target" "if [ \$(id -u) = 0 ]; then
  bash /tmp/publish-cortana-$release_id.sh $release_id
else
  sudo -n bash /tmp/publish-cortana-$release_id.sh $release_id
fi"
curl --fail --silent --show-error --max-time 20 https://sputnik.nighttech.ru/health >/dev/null
echo 'Public Sputnik health endpoint responds.'
