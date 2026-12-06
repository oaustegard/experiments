# Port Pair

A bookmarklet that connects a claude.ai tab and a gemini.google.com tab with one `MessagePort`. Either tab can then
pass its latest reply into the other tab's input box, or the two can relay replies back and forth for a set number
of hops, each hop being one reply passed across. It needs no extension. The only hosted part is a static page on
austegard.com, the switchboard, which introduces the two tabs and can then be closed. Install page:
https://austegard.com/experiments/port-pair/web/

The question was whether two tabs on third-party sites you don't control can be joined using nothing more than a
bookmarklet in each. Two tabs opened separately have no window handle to each other, so something has to introduce
them. Paul Kinlan's [port-authority.dev](https://port-authority.dev/about/) describes the pattern: a page that can
reach both parties creates a `MessageChannel` (a pair of linked ports) and hands one port to each, after which the
two talk directly. Here each tab opens a switchboard popup, and the popups do the introducing.

## Answer

Yes, in headless Chromium. Four local origins stand in for claude.ai, Gemini, the switchboard and a site the
switchboard must refuse, and 18 of 18 checks pass (`tests/port_pair.test.cjs`). The two tabs end up holding the two
ends of one `MessageChannel`. Closing both switchboard popups doesn't break the connection, the switchboard ignores
any site other than claude.ai and gemini.google.com, and an automatic four-hop relay runs through both stand-in
input boxes. The live sites are untested, because both need a sign-in. Three things could still break there:

- the CSS selectors for each site's input box, send button and replies;
- Gemini's script policy, which probably blocks bookmarklets in Chrome (the install page offers a console paste
  instead);
- whether claude.ai still lets a tab keep a handle to a popup it opens. A site's Cross-Origin-Opener-Policy can cut
  that handle, and without it the tab cannot reach its switchboard. The existing claude.ai pruner bookmarklet
  (`claude_pruner.js` in oaustegard/bookmarklets) depends on the same handle to post a conversation to its popup.
  That file was last changed on 2026-12-01; no one re-checked the handle for this experiment.

## Use it

1. On the install page, drag the Port Pair link to the bookmarks bar.
2. Open a chat on claude.ai in one tab and on gemini.google.com in another.
3. Click Port Pair in each tab and allow the popup. Each tab gets a panel in its bottom-right corner and opens a
   switchboard window. If the click does nothing (likely on Gemini), copy the source from the install page and
   paste it into that tab's DevTools console.
4. When both panels show "Peer: … ✓", the tabs are connected. The switchboard windows can be closed.
5. Panel controls: **Send last reply →** puts this tab's latest reply into the other tab's input box, headed
   "Claude said:" or "Gemini said:", without sending it. **Auto** makes a tab send whatever arrives, wait for its
   model's answer and pass that answer back. Tick it in both tabs for a back-and-forth, set the hop count in the
   panel where you start, and press Send last reply there. **Stop** in either tab halts both. **Say** sends a short
   text message to the other panel, which tests the connection without touching either chat.

## The switchboard introduces the two tabs

1. Each tab runs `pair.js`, which adds the panel and opens `switchboard.html` as a popup. When the popup has
   loaded, it signals the tab that opened it, and the tab answers with a port of a new `MessageChannel`. That
   tab-to-popup channel carries the introduction and the tab's log lines. The popup answers only claude.ai and
   gemini.google.com, and it addresses its ready signal to each of those origins by name, never to `"*"` (any site).
2. Both popups are top-level windows on austegard.com, so they reach the same `SharedWorker`
   (`switchboard-worker.js`). When a popup registers, the worker pairs it with the most recently registered other
   popup: it creates a `MessageChannel`, gives one port to each popup, and each popup passes its port to its tab.
   With more than two tabs open, each switchboard window lists the others with a Pair button.
3. The tabs now talk directly, using six messages: `hi`, `ping`/`pong`, `chat`, `relay {text, from, left}` and
   `stop`. `left` is the number of hops still to go. Ports give no signal when the far end closes, so the panel pings
   every 4 s and reports a peer that stops answering. A tab with Auto ticked submits relayed text, waits until the
   reply has stopped changing for 2 s, and sends that reply back with `left - 1`.

The switchboard has to be a popup, because a hidden iframe can't do its job. claude.ai and Gemini refuse to be
framed and won't frame other sites, and a SharedWorker in a cross-site frame is partitioned per top-level site, so a
claude.ai frame and a Gemini frame would never share one.

The worker keeps a list of open switchboards, which it uses for pairing and for the Pair buttons. To drop closed
ones from the list, each popup holds a Web Lock for its whole life, and the worker queues a request for the same
lock, which is granted only once the popup is gone.

To get text into an input box, the panel first dispatches a synthetic `paste` event carrying a `DataTransfer`, which
a ProseMirror editor (what claude.ai uses) is expected to accept. If the editor ignores the event, the panel falls
back to `document.execCommand("insertText")`. Gemini's input box is a Quill-style editor and the Gemini stand-in in
the test needed that fallback; real Gemini is untested. claude.ai can turn a long paste into an attachment, so a
paste the editor accepted counts as delivered even when the text doesn't appear in the box.

## Files

| | |
|---|---|
| `web/pair.js` | The bookmarklet source. The site adapters at the top hold each site's CSS selectors, which is where a stale selector gets fixed. The panel builds its DOM with `createElement` only, because Gemini enforces Trusted Types and refuses `innerHTML` |
| `web/switchboard.html`, `web/switchboard-worker.js` | The popup and the SharedWorker that introduces the popups |
| `web/index.html` | Install page: builds the `javascript:` link from `pair.js` and copies the source for a console paste |
| `tests/port_pair.test.cjs` | Headless test. From the experiments repo root: `NODE_PATH=$(npm root -g) node port-pair/tests/port_pair.test.cjs`. Needs Playwright and its Chromium installed globally, and ports 8100–8103 free |

## Logs

Each panel sends its log lines to its switchboard window, which shows them next to its own. The switchboard also
loads `relay.js`, a logging script from the [gpu-bridge](../gpu-bridge/README.md) experiment (unrelated to the
`relay` message above). In a browser that holds the GPU Bridge page's access token, which only the maintainer's
devices do, it uploads those logs to the private `gpu-bridge-comms` repo, where `scripts/gpu_bridge.py logs --page
port-pair` in oaustegard/claude-workspace reads them. In any other browser nothing is uploaded: the logs stay in the
switchboard window and its log panel.

## Prior art

[AI Ensemble](https://chromewebstore.google.com/detail/ai-ensemble/lomphkghalmannpiophgdfjfdchfidim), a Chrome
extension, routes one assistant's answer to the other open assistant tabs. It does that with an extension's host
permissions. Port Pair tests whether a page-level capability is enough: no extension, and a private channel that no
third party can see. port-authority.dev builds the general form, a hub page where sites register services and other
sites pick one to be connected to. Port Pair is the smallest case of it: two fixed sites and no picker.
