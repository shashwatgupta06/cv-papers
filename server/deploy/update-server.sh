#!/usr/bin/env bash
# Run on the VM after new code is copied in.
set -euo pipefail
cd ~/papers-ai
.venv/bin/pip install -q -r requirements.txt
sudo systemctl restart papers-ai
sleep 2
systemctl is-active papers-ai
