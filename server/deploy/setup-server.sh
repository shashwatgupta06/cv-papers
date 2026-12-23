#!/usr/bin/env bash
# First-time setup on the VM. Usage: bash setup-server.sh <host name> <allowed origin> <password-hash source config>
set -euo pipefail
HOST=$1; ORIGIN=$2; PWSRC=$3
cd ~/papers-ai
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
if [ ! -f config.json ]; then
  python3 - "$ORIGIN" "$PWSRC" <<'PY'
import json, os, sys
origin, src = sys.argv[1], sys.argv[2]
cfg = {"cors_origins": [origin], "password_hash": json.load(open(os.path.expanduser(src)))["password_hash"]}
json.dump(cfg, open("config.json", "w"), indent=2); os.chmod("config.json", 0o600)
PY
fi
sed "s#__USER__#$USER#; s#__HOME__#$HOME#g" deploy/papers-ai.service | sudo tee /etc/systemd/system/papers-ai.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now papers-ai
if ! grep -q "^$HOST " /etc/caddy/Caddyfile; then
  printf '\n%s {\n    encode gzip\n    reverse_proxy 127.0.0.1:8790\n}\n' "$HOST" | sudo tee -a /etc/caddy/Caddyfile >/dev/null
  sudo systemctl reload caddy
fi
sleep 2; systemctl is-active papers-ai
