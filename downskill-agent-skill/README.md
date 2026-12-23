# downskill-agent-skill

Can a stronger model make an agent skill work for a cheap one, by reading the cheap model's failed attempts and the subject's
source, and editing the skill? The idea is from [acumen](https://arxiv.org/abs/2612.27552) (Badia-i-Mompel et al., 2026). One round took Claude Haiku 5.5 from 10 to 15 and from 12 to 17 passes in 18 held-out runs, with two skills for writing Tiny
Little Office documents. No rewrite without the attempts was run for comparison. [`RESULTS.md`](RESULTS.md) has the details. To use the method on another skill, take the script in
[`optimizing-skills`](https://github.com/oaustegard/claude-skills/tree/main/optimizing-skills). The files in this folder are the ones the experiment used.

| Path | Contents |
|---|---|
| `skills/` | The two skills as first written, each after editing by Opus, and one of those after further edits by hand |
| `results/scores.json` | Passes, cost and time for each tested combination of skill, model and effort |
| `results/runs.jsonl` | Every document the models wrote, with what the grader found wrong |
| `loop-trial/` | A small complete example for the packaged script: skill before and after, manual, tasks, grader, scores |
| `harness/hard.mjs` | The twelve tasks, a known-good answer for each, and the grader |
| `harness/neg.py` | Seventeen answers with one deliberate change each, to test the grader |
| `harness/mkstubs.mjs`, `collect.py`, `summary.py` | Stand-ins for the app's npm imports, gathering documents, and writing the result files |
| `harness/run.sh`, `batch.sh` | One run in a session that cannot see other skills or files; all six tasks for one skill and model |
| `harness/author.sh`, `*_prompt.txt`, `pack.py` | Writing a skill and having it edited, isolated the same way |

## Running it

The grader reads documents with Tiny Little Office's code, which this repository does not include. Clone
[aboard-io/tinylittleoffice](https://github.com/aboard-io/tinylittleoffice) at commit `0bb761dd`, and copy its `src/` and
`package.json` into a folder with `hard.mjs` and `mkstubs.mjs`. That is someone else's code, so run it in a sandbox with no
network. `mkstubs.mjs` replaces the app's npm imports with empty stand-ins, so nothing has to be installed.

Node 22 is enough. The runs need Linux and root, because each one hides the rest of the machine in a mount namespace. Copy
`hard.json`, `docs.json` and `graded.json` between the sandbox and `harness/` as the steps need them. `mkstubs.mjs` also writes `reg.mjs`, which loads the stand-ins.

```bash
# in the sandbox: check the known-good answers and write the prompts
node mkstubs.mjs
node --experimental-strip-types --import ./reg.mjs hard.mjs gold > hard.json

# in harness/: one JSON file per prompt, then three tries at each held-out task with Haiku
python3 -c "
import json, os
for k, p in json.load(open('hard.json')).items():
    split, task = k.split('/'); os.makedirs(f'tasks/h{split}', exist_ok=True)
    json.dump(p, open(f'tasks/h{split}/{task}.json', 'w'))"
export CLAUDE_CFG=/path/to/a/copy/of/.claude   # signed in; the runs write to it
./batch.sh htest downS_haikuhigh ../skills/sonnet-written-downskilled "1 2 3" claude-haiku-5-5 high
python3 collect.py docs                      # writes docs.json

# in the sandbox
node --experimental-strip-types --import ./reg.mjs hard.mjs grade < docs.json > graded.json

# in harness/
python3 collect.py report
python3 summary.py ../results                # overwrites scores.json and runs.jsonl with what is in runs/
```

`htest` is the held-out split and `htrain` the practice split. The second argument names the results folder, as
`<skill>_<model and effort>`; `summary.py` knows the names used here.
