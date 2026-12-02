#!/usr/bin/env bash
# @note idempotent bootstrap for the lazycommit vs code extension
set -euo pipefail

# install bun (the package manager / runtime this repo pins) if it is missing
if ! command -v bun >/dev/null 2>&1 && [ ! -x "$HOME/.bun/bin/bun" ]; then
  curl -fsSL https://bun.sh/install | bash
fi

export BUN_INSTALL="$HOME/.bun"
export PATH="$BUN_INSTALL/bin:$PATH"

# expose bun on a persistent PATH location so non-interactive shells and
# future boots find it without sourcing shell profiles
if command -v sudo >/dev/null 2>&1; then
  sudo ln -sf "$BUN_INSTALL/bin/bun" /usr/local/bin/bun || true
  sudo ln -sf "$BUN_INSTALL/bin/bunx" /usr/local/bin/bunx || true
fi

# install project dependencies from the committed lockfile (no upgrades)
bun install --frozen-lockfile

# compile typescript -> out/ so the extension is ready to run/package
bun run compile
