"""The ten newest qualifying fixes (mine.py) as tasks: a bug report for the lane, the commit's own tests to grade it."""
import json, os, re, shutil, subprocess, sys, tempfile
R="/home/user/oaustegard"
T=[ # sha, repo, folder kept, tests not derivable from the report, report
("28517e2e","muninn-utilities","remembering","",
"""remembering: recall buries old memories and sorts broken rows first

`_fts5_search` in remembering/scripts/turso.py and `recall_batch` in remembering/scripts/memory.py order FTS5 matches by a composite score of BM25 x priority x recency x confidence. Measured on real queries, the priority and recency factors make results worse: an older memory that matches the query better ends up below a newer or higher-priority one that matches less well. The recency factor is also NULL for rows whose `t` column holds text, and those rows then sort first. The composite score should be BM25 x confidence only, on both paths. Episodic mode keeps its access-count factor. Update the docstrings and comments that describe the formula."""),
("a5f3837f","claude-skills","declauding","",
"""declauding/scripts/declaude_lint.py: report number-heavy prose

The linter has no cue for reports that read like a lab notebook, with several figures in every paragraph. Add a function `number_heavy_paragraphs(body, min_paras=4, share=1/3)` to declaude_lint.py. Paragraphs are separated by blank lines, and only those with more than 15 alphabetic words count as prose. A paragraph is heavy when it holds 4 or more numbers ("0.705", "1,200" and "83%" are one number each). Dates are not numbers: "December 3", "4 January 2027", "2026-12-17" and a bare year like 2027 don't count. Return the tuple (heavy, total) when more than `share` of the prose paragraphs are heavy. Otherwise, or with fewer than `min_paras` prose paragraphs, return None.

`scan_density` should add a hit for it, in the same shape as its other hits, with category "density" and match "number-heavy paragraphs"."""),
("9d9f870c","claude-skills","reviewing-rxiv-papers","",
"""reviewing-rxiv-papers: no warning when two notes quote the same span

The paper reader can mark only one note per quoted span; a second note with the same quote shows up as "not placed". scripts/rxiv.py checks the quotes of a review record but says nothing about this. It should add a warning (not an error) to the second note, containing the text "same quote as <where the first one is>", for example "same quote as checks[0]". Two targets are the same span when they point at the same file and have the same exact, prefix and suffix text, ignoring whitespace differences."""),
("5f5b3dcc","muninn-utilities","muninn_utils","",
"""Weekly backup fails with KeyError('object') when GH_TOKEN has been revoked

1. `commit_files` in muninn_utils/gh_proxy.py reads the base ref and then the base commit. When GitHub answers 401 {"message": "Bad credentials"}, the failure is not noticed and the next line raises KeyError('object'). Both reads should raise the module's usual GitHubTransportError with the real status and message; for the commit read the message should say "read commit <first 8 characters of the sha>".
2. `run_backup` in muninn_utils/backup.py dumps every table before it finds out that the token is dead. Add `check_token_live(repo, rest)` to backup.py: it makes one GET of /repos/<repo> with the `rest` function it is given (which returns (status, body)) and raises BackupError unless the status is 200. For a 401 the message should contain "401" and say to replace GH_TOKEN in the project's GitHub.env; for any other status it should contain "HTTP <status>". `run_backup` should call it, with gh_proxy's `rest`, before `dump_tables`."""),
("60ec695f","muninn-utilities","muninn_utils","",
"""bsky_card: a reply to a reply is posted with the wrong thread root

In muninn_utils/bsky_card.py, `create_post(record, auth)` sends the record's `reply` block as given. Callers often copy the parent into `root`, which is wrong when the parent is itself a reply: Bluesky then drops the post from the thread.

Add `reply_refs(parent_uri)`. It reads the post from the public app-view (GET https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?uris=<url-encoded uri>, with urllib.request.urlopen, no login) and returns {"root": {"uri", "cid"}, "parent": {"uri", "cid"}}. `root` is the parent's own `record.reply.root` when it has one, otherwise the parent. If the post is missing, raise ValueError with "post not found" in the message.

`create_post` should rebuild any `reply` block from its parent's uri with this function, without changing the caller's dict, and raise ValueError if there is no parent uri."""),
("0319e2dc","remex",None,"",
"""Three bugs in the search paths

1. `Quantizer._score_vectors` and `decode` raise AttributeError when given an uncentred `PackedVectors` (made with `PackedVectors.from_compressed(c)`), because they read `.indices`, which it does not have. They should give the same result as for the `CompressedVectors` it was made from.
2. `IVFCoarseIndex.search_coarse` with `nprobe = 2**n_bits` visits everything, so for centred codes its scores should be byte-identical to `Quantizer.search_adc`. They differ in the last bit, because the row bias and the query offset are added in a different order. `search_twostage` has the same problem.
3. `IVFCoarseIndex.candidate_indices(query_cell, nprobe=1)` returns a view of `sorted_idx`, so a caller that writes to the result corrupts the index."""),
("3a1d1c01","muninn-utilities","remembering","",
"""remembering: memory_histogram() crashes on some rows

`memory_histogram` in remembering/scripts/memory.py raises "can't subtract offset-naive and offset-aware datetimes" when a row's created_at has no offset, as in "2026-10-16 08:30:00". Older rows are stored that way, and they are UTC."""),
("5e2a071e","claude-skills","deciding-with-confidence","test_bundled_calibration_loads",
"""deciding-with-confidence/scripts/decide.py: separate calibration temperatures for pooled answers

Averaging several samples gives flatter probabilities than one sample, so one temperature per question type is wrong for one of the two cases.

- The calibration dict may have a "pooled" entry, a dict of type to temperature. `decide` should use it when an answer pools more than one sample, and fall back to the plain per-type temperature when there is no pooled one. `load_calibration` should read it from the JSON file, where it is {"pooled": {type: {"temperature": ...}}}.
- The `calibrate` command should fit both sets. Result rows can have a "per_sample" list with the probabilities of each sample, next to "raw", the pool. Fit the plain temperatures on each row's first sample (on "raw" if there is no per_sample), and the pooled ones on "raw" of the rows with more than one sample. Write the pooled set under "pooled", with the same fields per type, and leave "pooled" out when nothing was fitted."""),
("e44f32e4","claude-skills",None,"",
"""unwrap_md.py breaks a paragraph at a wrapped number

.github/scripts/unwrap_md.py joins hard-wrapped lines. When a wrapped line happens to start with a number and a full stop, it is taken for a list item and left on its own line: "fails entries 53 to\\n56. A flagged shape" should become "fails entries 53 to 56. A flagged shape". CommonMark lets an ordered list interrupt a paragraph only when it starts with 1. Real lists ("1. one\\n2. two") must stay as they are."""),
("23fd1f43","claude-skills","curating-bsky-list","test_themes_need_three_members_and_drop_chatter",
"""curating-bsky-list: running the refresh twice in a week counts as two weeks

`evaluate_members` in scripts/curate.py adds 1 to a member's `weeks_below` on every run that finds them under the topic threshold, and members are dropped after enough weeks. A second run within six days of the last counted one must not count again. Keep the date of the last counted evaluation in the member's `last_eval` (same format as `today()`), and fall back to `added` for members that have none. The first time a member falls below always counts."""),
]
REQ="uv pip install -q --python {py} pytest numpy scipy scikit-learn requests pyyaml"
FLOW=" && rm -rf /tmp/cs && git clone -q --depth 1 --filter=blob:none --sparse https://github.com/oaustegard/claude-skills /tmp/cs && git -C /tmp/cs sparse-checkout set flowing && cp -r /tmp/cs/flowing ."
TESTRE=re.compile(r"(^|/)(tests?/.*|test_[^/]*\.py)$")
g=lambda r,*a:subprocess.run(["git","-C",f"{R}/{r}",*a],capture_output=True,text=True).stdout
tasks,reports=[],{}
for sha,r,keep,skip,rep in T:
    full=g(r,"rev-parse",sha).strip(); par=g(r,"rev-parse",sha+"^").strip()
    fs=[f for f in g(r,"show","--name-only","--format=",sha).splitlines() if f.endswith(".py") and (not keep or f.startswith(keep+"/"))]
    tf=[f for f in fs if TESTRE.search(f)]; sf=[f for f in fs if f not in tf]
    tp=g(r,"show","--format=","--binary",sha,"--",*tf); gold=g(r,"show","--format=","--binary",sha,"--",*sf)
    c="{py} -m pytest -q -p no:cacheprovider "+" ".join(tf)+(" -k 'not "+skip+"'" if skip else "")
    t={"id":f"own-{sha}","repo":f"https://github.com/oaustegard/{r}","commit":par,"python":"3.12","setup":REQ+(FLOW if r=="muninn-utilities" and keep=="muninn_utils" else ""),"gold":gold,"test_patch":tp,"check":c}
    if keep: t["sparse"]=keep
    tasks.append(t); reports[t["id"]]=rep
json.dump({"tasks":tasks,"reports":reports},open("own.json","w"))
def grade(t):
    out=[]
    for gold in (0,1):
        d=tempfile.mkdtemp(prefix="own-"); r=t["repo"].split("/")[-1]
        subprocess.run(f"git -C {R}/{r} archive {t['commit']} | tar -x -C {d} 2>/dev/null; cd {d}; "+(f"ls | grep -v -x -E '{t['sparse']}' | xargs rm -rf; " if t.get("sparse") else "")+"git init -q; git add -A; git -c user.email=a@a -c user.name=a commit -qm b",shell=True)
        for p in ([t["gold"]] if gold else [])+[t["test_patch"]]:
            open(d+".p","w").write(p); x=subprocess.run(["git","apply",d+".p"],cwd=d,capture_output=True,text=True)
            if x.returncode: print("APPLY",t["id"],x.stderr[:300])
        x=subprocess.run(t["check"].format(py=sys.executable),shell=True,cwd=d,capture_output=True,text=True,timeout=100,env={"PATH":os.environ["PATH"],"HOME":d,"PYTHONPATH":f"{d}/src:{d}"},stdin=subprocess.DEVNULL)
        out.append((x.returncode,x.stdout.strip().splitlines()[-1][:110] if x.stdout.strip() else x.stderr[-200:])); shutil.rmtree(d,ignore_errors=True)
    return t["id"],r,out
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(4) as ex:
    for x in ex.map(grade,tasks): print(*x)
