#!/usr/bin/env bash
# Point this clone at the committed hooks in .githooks/
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

chmod +x .githooks/pre-commit
git config core.hooksPath .githooks

echo "Git hooks enabled: core.hooksPath=.githooks"
if command -v gitleaks >/dev/null 2>&1; then
  echo "gitleaks found: $(gitleaks version)"
else
  echo "gitleaks is not installed yet."
  echo "  macOS: brew install gitleaks"
  echo "  other: https://github.com/gitleaks/gitleaks#installing"
fi
