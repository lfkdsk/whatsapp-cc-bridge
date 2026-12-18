#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
node -e 'if(parseInt(process.versions.node)<22)throw Error("Node 22+ required")'
npm ci --ignore-scripts --omit=dev
npm test
mkdir -p "$HOME/.local/bin"
target="$HOME/.local/bin/wa-cc-bridge"
printf '#!/usr/bin/env bash\nexport PATH=%q:"$PATH"\ncd %q || exit 1\n' "$(dirname "$(command -v node)")" "$PWD" > "$target"
cat >> "$target" <<'SCRIPT'
case "$1" in
  pair|serve) exec node bot.mjs "$1" ;;
  *) exec node cli.mjs "$@" ;;
esac
SCRIPT
chmod 700 "$target"
if [[ "$*" == --systemd ]]; then
  mkdir -p "$HOME/.config/systemd/user"
  install -m600 wa-cc-bridge.service "$HOME/.config/systemd/user/"
  systemctl --user daemon-reload
fi
echo 'Next: ~/.local/bin/wa-cc-bridge pair'
