# Native runner (Metal and Python jobs)

`runner.py` lets the Mac take two job kinds from `oaustegard/gpu-bridge-comms`
next to the WebGPU bridge page: `metal` (a metal-job/1 file run with `metal_run`)
and `python` (a script run in a venv with MLX / PyTorch-MPS). It speaks the
page's protocol (claim commit, result commit, wake comment, `bridge/tabs/`), so
browser tabs and the runner share the branch. It only takes jobs that carry a
`kind` and a `target` matching its name (`mac-native`); the page ignores those
and the runner ignores page jobs. Python 3.9+, standard library only.

## Setup on the Mac

1. Fine-grained PAT for `gpu-bridge-comms` only, with Contents and Pull requests
   read and write. Store it in the Keychain (the command prompts for the value):

       security add-generic-password -s gpu-bridge-native -a "$USER" -w

   `GPU_BRIDGE_TOKEN` in the environment overrides the Keychain. The runner never
   logs the token, never passes it to a child and scrubs it from job logs.

2. Build `metal_run` from a `metal-emulator` clone:

       cd metal-emulator/validation/mac
       swiftc -O metal_run.swift -o metal_run
       ./metal_run --selftest

   The runner looks for `~/metal-emulator/validation/mac/metal_run`; use
   `--metal-run PATH` for another place.

3. Python venv for jobs:

       python3 -m venv ~/.gpu-bridge-native/venv
       ~/.gpu-bridge-native/venv/bin/pip install numpy mlx torch

4. Check everything:

       python3 runner.py --selftest

   It prints a table: token, repo access, venv (mlx, torch, `torch.backends.mps.is_available()`),
   `metal_run`, `sandbox-exec`.

5. Run it in a Terminal tab (Ctrl-C kills a running job and releases its claim):

       python3 runner.py

   Or under launchd: copy `io.github.oaustegard.gpu-bridge-native.plist` to
   `~/Library/LaunchAgents/`, replace `CHANGE_ME` with your user name, then
   `launchctl load ~/Library/LaunchAgents/io.github.oaustegard.gpu-bridge-native.plist`.
   It keeps the runner alive and logs to `~/Library/Logs/gpu-bridge-native.log`.
   The token must then come from the Keychain.

Work dirs are `~/.gpu-bridge-native/work/<id>/{in,out}` (removed after the result
is committed; `--keep-work` keeps them), Hugging Face weights cache in
`~/.gpu-bridge-native/hf` across jobs.

## What the sandbox blocks

Python jobs are arbitrary code from the repo. Only your PAT and your Claude
sessions can write to that repo, so the trust is the same as for the page's
`job.js`, but the runner is a native process with your user's rights, so it adds
containment: `sandbox-exec -f python.sb` runs each script with

- no network unless the job's `job.json` says `"network": true` (then outbound only);
- writes allowed only in the job work dir, the HF cache, the venv's `__pycache__`,
  `/private/var/folders` and `/private/tmp`;
- no reads of `~/.ssh`, `~/Library/Keychains`, `~/.config/gh`, `~/.netrc`.

The environment holds only `PATH`, `HOME` (the work dir), `JOB_IN`, `JOB_OUT`,
`JOB_ID` and `HF_HOME`. Reads elsewhere are allowed, so the sandbox is a guard
against mistakes and exfiltration over the network, not a boundary against a
determined attacker. `result.json` records `sandbox: "sandbox-exec"` or `"none"`.
`--no-sandbox` turns it off and says so loudly; off macOS the runner has no
`sandbox-exec` and warns at start. `python.sb` was written without a Mac to test
on: run one python job with `"network": false` that tries a socket and one that
writes to `~` after the first install, and fix the profile if either succeeds.
Metal jobs run `metal_run` unsandboxed; they only compile and dispatch the kernel.
