#!/bin/bash
# author.sh DIR MODEL EFFORT
export CLAUDE_CFG CLAUDE=$(readlink -f "$(command -v claude)") NODE=$(readlink -f "$(command -v node)")
E=$(cd "$(dirname "$0")" && pwd); export E W=$1 M=$2 F=$3 P="$(cat ${PROMPT:-$E/author_prompt.txt})"
exec > $W.jsonl 2> $W.err
unshare -m bash -c '
mount --make-rprivate /; mkdir -p /iso/work /iso/cfg /iso/bin
mount --bind $W /iso/work; mount --bind ${CLAUDE_CFG:?a copy of a Claude Code config folder} /iso/cfg; mount --bind $E/bin /iso/bin; mount --bind $E/bin/node "$NODE"
D=$(find /iso/cfg/plugins/synced -maxdepth 5 -type d -name data-and-visualization | head -1); [ -n "$D" ] && mount -t tmpfs x $D
mkdir -p /iso/scratch; for d in /iso/scratch /mnt /root/.claude /home/user /iso/cfg/projects /tmp; do mount -t tmpfs x $d; done; mkdir -p /tmp/claude-0
echo "export PATH=/iso/bin:\$PATH" > /iso/path.sh; cd /iso/work
env -u CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD -u CLAUDE_ADDITIONAL_DIRECTORIES CLAUDE_CONFIG_DIR=/iso/cfg BASH_ENV=/iso/path.sh timeout 1500 "$CLAUDE" -p "$P" --model $M --effort $F --max-budget-usd 1.2 --permission-mode acceptEdits --allowedTools "Bash,Read,Write,Edit,Glob,Grep" --disallowedTools "WebFetch,WebSearch,Agent,Skill" --output-format stream-json --verbose </dev/null'
