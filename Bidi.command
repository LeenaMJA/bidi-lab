#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}"
if [[ "${PWD:t}" == "outputs" ]]; then cd ..; fi
if [[ ! -x node_modules/.bin/tsc ]]; then
  print 'Bidi Lab needs its project folder and dependencies. Run npm ci from the project folder first.'
  exit 1
fi
exec npm --silent run terminal
