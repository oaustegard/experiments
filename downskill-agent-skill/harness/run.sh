#!/bin/bash
# run.sh SPLIT TASK ARM REP [SKILLDIR] : one attempt in a mount namespace that hides skills, repos, scratchpad and network tools
export CLAUDE_CFG CLAUDE=$(readlink -f "$(command -v claude)") NODE=$(readlink -f "$(command -v node)")
E=$(cd "$(dirname "$0")" && pwd); R=$E/runs/$3/$1-$2-$4; W=$R/work; mkdir -p $W/.claude
echo '{"enabledPlugins":{"data-and-visualization@synced":false}}' > $W/.claude/settings.json
[ -n "$5" ] && mkdir -p $W/.claude/skills && cp -r $5 $W/.claude/skills/${SK:-tinyoffice}
export EFF MODEL; export P=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['prompt'])" $E/tasks/$1/$2.json) W E
exec > $R/t.jsonl 2> $R/err.txt
unshare -m bash -c '
mount --make-rprivate /; mkdir -p /iso/work /iso/cfg /iso/bin
mount --bind $W /iso/work; mount --bind ${CLAUDE_CFG:?a copy of a Claude Code config folder} /iso/cfg; mount --bind $E/bin /iso/bin; mount --bind $E/bin/node "$NODE"
D=$(find /iso/cfg/plugins/synced -maxdepth 5 -type d -name data-and-visualization | head -1); [ -n "$D" ] && mount -t tmpfs x $D
mkdir -p /iso/scratch; for d in /iso/scratch /mnt /root/.claude /home/user /iso/cfg/projects /tmp; do mount -t tmpfs x $d; done; mkdir -p /tmp/claude-0
echo "export PATH=/iso/bin:\$PATH" > /iso/path.sh; cd /iso/work
env -u CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD -u CLAUDE_ADDITIONAL_DIRECTORIES CLAUDE_CONFIG_DIR=/iso/cfg BASH_ENV=/iso/path.sh timeout 600 "$CLAUDE" -p "$P" --model ${MODEL:-claude-sonnet-5-6} --effort ${EFF:-medium} --max-budget-usd 0.5 --permission-mode acceptEdits --allowedTools "Bash,Read,Write,Edit,Glob,Grep,Skill" --disallowedTools "WebFetch,WebSearch,Agent" --output-format stream-json --verbose </dev/null'
