# UE5 in browser (WebGPU) - notes, 2026-12-14

## (1) Official web target
- NOT CONFIRMED either way by a primary source. I did not find Epic docs for an HTML5/WebGPU target. Epic's Linux requirements page covers desktop only (https://dev.epicgames.com/documentation/unreal-engine/linux-development-requirements-for-unreal-engine, undated, titled 5.9 docs). [retrieved: Linux page; absence is inferred]
- HTML5 removal around 4.24: not re-verified this session (from prior knowledge only).
- Third parties exist (below), which suggests no official target. [inferred]

## (2) Third-party
- Wonder Interactive / SimplyStream "Strata": cloud CLI (`strata init`, `strata push`); builds in cloud against a browser-compatible UE runtime, tested on a cloud GPU. CLI runs on macOS/Linux/Windows. Editor need not be running. No pricing or licensing in article. Says "live", sign-up app.simplystream.com. https://gamesbeat.com/wonder-interactives-strata-uses-ai-to-take-unreal-engine-games-to-browsers-using-webassembly-and-webgpu/ (2026-10-22) [retrieved]
  - Implication: the heavy build happens in their cloud, so a 4-CPU/no-GPU container might only need the CLI. Whether the UE project must first be cooked locally: NOT CONFIRMED.
- SimplyStream forum post: WebGPU support "available for UE 5.6", pointing to their Discord; no price/self-host/build info. https://forums.unrealengine.com/t/our-team-has-built-webgpu-support-available-for-ue-5-6-link-below/2694197 (2026-01-22) [retrieved]
- Search summary reported a Jan 2026 forum reply "No" to self-hosting UE5 WebGPU builds (https://forums.unrealengine.com/t/anyone-interested-in-webgpu-support-for-unreal-engine-5/1910658; I did not open the thread, so unverified). Search snippet also says GamesBeat lists UE 5.6 and 5.8 support (not verified in the article body, which gave no versions).
- "UnrealEngine-WebGPU": fork of UE 5.8.3, workflow "select HTML5 in the editor, package, serve the exported files"; also runs natively via Dawn. License/cost, build steps, Linux: not stated. Details point to pooya.ai/notes (not fetched). https://forums.unrealengine.com/t/unreal-engine-webgpu-ue-5-8-3-running-in-your-browser/2841904 (2026-10-17) [retrieved]. A related 5.8 post exists: https://forums.unrealengine.com/t/running-ue-5-8-natively-in-the-browser-via-webassembly-webgpu-game-animation-sample/2838620 (not opened).
- Not found: any pricing for SimplyStream/Strata; any other vendor; confirmation of headless Linux builds with the 5.8.3 fork. "theimmersiveweb" not separately found.

## (3) UE on Linux
- Official docs: Ubuntu 22.04 recommended; dev on Ubuntu 22.04 or Rocky 8; recommended 32 GB RAM, quad-core 2.5 GHz+, GeForce 2080 class GPU w/ 8 GB; no disk figure; page silent on precompiled vs source. https://dev.epicgames.com/documentation/unreal-engine/linux-development-requirements-for-unreal-engine (undated, 5.9-era) [retrieved]
- Older UE4.27 doc: min 8 GB RAM, 8 cores for compile (https://docs.unrealengine.com/4.27/ProductionPipelines/DevelopmentSetup/BuildingUnrealEngine) [from search snippet]. Arch wiki: UE 5.4.2 source build ~5 h on 8 physical cores (https://wiki.archlinux.org/title/Unreal_Engine_5) [snippet]. Forum rule of thumb ~1.5 GB RAM per compile process (user opinion).
- Precompiled Linux binaries: Epic offers a ~20 GB download from its Linux page after login/EULA (since 2022). Sources: https://www.gamingonlinux.com/2022/07/unreal-engine-5-editor-quietly-gets-a-proper-linux-version/ (2022, comments), Arch wiki. A late-2026 forum user said the Linux page only offered an older UE5 version (https://forums.unrealengine.com/t/where-to-download-the-linux-version-of-ue4-now/1995404; unverified). Current availability NOT CONFIRMED from Epic directly.
- Source: private GitHub repo; needs Epic account + linked GitHub + accepted EpicGames org invite; PAT/SSH for clone. https://dev.to/svprdga/unreal-engine-5-on-linux-compile-source-code-import-assets-from-the-epic-games-launcher-3pj1 [snippet, secondary]
- Fit: 15 GB RAM is below the 32 GB recommendation; 59 GB disk is tight (source build plus deps typically exceeds 100 GB, per general knowledge, not retrieved). A source build on 4 cores would take many hours (inferred from the 8-core ~5 h figure).

## (4) Headless cook
- Epic CLI reference: `-nullrhi` = "run UE headless"; `-unattended` suppresses dialogs; `-RenderOffScreen` = "Render off screen" only. https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-command-line-arguments-reference (undated) [retrieved]
- Cook via `-run=cook -targetplatform=...` commandlet: https://dev.epicgames.com/documentation/en-us/unreal-engine/cooking-content-in-unreal-engine [snippet]. BuildCookRun headless on Linux build servers is described in forum threads (https://forums.unrealengine.com/t/running-ue4-headlessly-as-a-build-server/463127) [lead only].
- Cooking on a VM with no GPU: only an unconfirmed forum assumption (https://forums.unrealengine.com/t/build-cook-run-can-we-package-the-project-on-a-vm-that-has-no-graphics-card/1136258). Not tested. Shader compile and lavapipe: NOT FOUND.

## Bottom line (inferred)
No official web target. Paths exist only through SimplyStream/Strata (cloud, closed, pricing unknown) or an unvetted 5.8.3 fork. The container is below Epic's recommended RAM and the disk is tight, so a local UE build is risky. A web-native engine looks the safer choice unless Strata's cloud CLI suits the job.
