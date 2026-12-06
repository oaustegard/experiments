# Port Pair

A bookmarklet that connects a claude.ai tab and a gemini.google.com tab with one `MessagePort`. Either tab can then
pass its latest reply into the other tab's input box, or the two can relay replies back and forth for a set number
of hops, each hop being one reply passed across. It needs no extension and no backend of its own: the switchboard is a static page. Install page:
https://austegard.com/experiments/port-pair/web/

The question was whether two tabs on third-party sites you don't control can be joined using nothing more than a
bookmarklet in each. Two tabs opened separately have no window handle to each other, so something has to introduce
them. This experiment tests the introduction pattern from Paul Kinlan's
[port-authority.dev](https://port-authority.dev/about/) for that case: each tab opens a popup window called the
switchboard, and the two popups arrange the introduction.

## Answer

Yes, in headless Chromium. Four local origins stand in for claude.ai, Gemini, the switchboard and a disallowed
site, and 18 of 18 checks pass (`tests/port_pair.test.cjs`). The two tabs end up holding the two ends of
one `MessageChannel`. Closing both switchboard popups doesn't break the connection, the switchboard ignores a site
that isn't on its list, and an automatic four-hop relay runs through both stand-in input boxes. The live sites are
untested, because both need a sign-in. Three things could still break there:

- the CSS selectors for each site's input box, send button and replies;
- Gemini's script policy, which probably blocks bookmarklets in Chrome (the install page offers a console paste
  instead);
- whether claude.ai still keeps a handle to the popups it opens. The existing claude.ai pruner bookmarklet
  (`claude_pruner.js` in oaustegard/bookmarklets) opens a popup and posts the conversation to it, so claude.ai
  allowed this when that file was last changed, on 2026-12-01.

## The switchboard introduces the two tabs

1. Each tab runs `pair.js`. It adds a small panel to the page and opens `switchboard.html` on austegard.com as a
   popup, and the tab and its popup trade a private channel (the link). The popup answers only claude.ai and
   gemini.google.com, and it sends its ready signal to each of those origins by name, never to `"*"` (any site).
2. Both popups are top-level windows on the same origin, so they reach the same `SharedWorker`
   (`switchboard-worker.js`). When two popups are registered, the worker creates a `MessageChannel` and gives one
   port to each. Each popup sends its port down the link to its tab.
3. The tabs now talk directly, using six messages: `hi`, `ping`/`pong` (ports give no close event, so the
   panel pings every 4 s), `chat`, `relay {text, from, left}` and `stop`. A tab inserts relayed text without
   sending it, unless that tab's own Auto box is ticked. In Auto mode the receiving tab submits the text, waits until
   the reply has stopped changing for 2 s, and sends that reply back with `left - 1`.

A hidden iframe can't do the switchboard's job. claude.ai and Gemini refuse to be framed and won't frame other
sites, and a SharedWorker in a cross-site frame is partitioned per top-level site, so a claude.ai frame and a Gemini
frame would never share one. The worker learns that a popup has closed through a Web Lock: the popup holds the lock
for its whole life, and the worker's request for the same lock is granted only once the popup is gone.

To get text into an input box, the panel first dispatches a synthetic `paste` event carrying a `DataTransfer`.
ProseMirror, claude.ai's editor, handles it. If the editor ignores it, the panel falls back to
`document.execCommand("insertText")`, which is what the Quill-style stand-in for Gemini needed. claude.ai can turn a
long paste into an attachment (expected from the site's normal behaviour, not tested here), so a paste that the
editor handled counts as delivered even when the text doesn't appear in the box.

## Files

| | |
|---|---|
| `web/pair.js` | The bookmarklet source: site adapters, handshake, panel (shadow DOM, Trusted-Types-safe), relay loop |
| `web/switchboard.html`, `web/switchboard-worker.js` | The popup and the SharedWorker that introduces the popups |
| `web/index.html` | Install page: builds the `javascript:` link from `pair.js` and copies the source for a console paste |
| `tests/port_pair.test.cjs` | Headless test: `NODE_PATH=$(npm root -g) node port-pair/tests/port_pair.test.cjs` |

The panel sends its log down the link, so the switchboard window shows both its own log and the tab's. With
relay.js on (the bookmarklet opens the switchboard with `?log=1`), Oskar's devices upload those logs to the private
`gpu-bridge-comms` repo (see [gpu-bridge](../gpu-bridge/README.md)), where
`scripts/gpu_bridge.py logs --page port-pair` reads them.

## Prior art

AI Ensemble, a Chrome extension, routes one assistant's answer to the other open assistant tabs. It does that with
an extension's host permissions. Port Pair tests whether a page-level capability is enough: no extension, and a
private channel that no third party can see. Kinlan's hub in port-authority is the general form of the
introduction, with a picker, tool registration and agent bridges. Port Pair is the smallest version of it, aimed at
two real sites.
