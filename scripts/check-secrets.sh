#!/usr/bin/env bash
set -euo pipefail

PATTERN='(CG-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)'

if grep -rnE --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.git --exclude=check-secrets.sh "$PATTERN" .; then
  echo "ERROR: Potential secret detected in tracked workspace files."
  exit 1
fi

echo "OK: No leaked API keys or private keys found."
