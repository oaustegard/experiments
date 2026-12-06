# Port Pair

A bookmarklet that lets Claude talk to Gemini. Run it in a Claude tab (the claude.ai chat or Claude Code on the web)
and in a gemini.google.com tab. From then on, anything Claude writes in a fenced code block whose language is
`gemini` is typed into Gemini's input box and sent, and Gemini's answer is typed into Claude's input box as a message
that starts with "Gemini:". Text outside those blocks stays in the Claude conversation, and the exchange ends when
Claude writes a reply without one. It needs no extension. The only hosted part is a static page on austegard.com,
the switchboard, which introduces the two tabs. Install page: https://austegard.com/experiments/port-pair/web/

The question was whether two AI chat tabs on sites you don't control can be wired together with nothing more than a
bookmarklet in each, so one model can hold a conversation with the other through the ordinary input boxes. Two tabs
opened separately have no window handle to each other, so something has to introduce them. Paul Kinlan's
[port-authority.dev](https://port-authority.dev/about/) describes the pattern: a page that can reach both parties
creates a `MessageChannel` (a pair of linked ports) and hands one port to each, after which the two talk directly.
Here each tab opens a switchboard popup, and the popups do the introducing.

## Answer

The connection works on the live sites: on 2026-12-06 a claude.ai/code tab and a gemini.google.com tab paired in
Chrome 158 on a Mac, with a 1 ms round trip, and short messages crossed in both directions (switchboard log). The
bookmarklet ran on Gemini despite its script policy. The conversation loop is tested headless only: 18 of 18 checks
pass (`tests/port_pair.test.cjs`) on stand-in pages built from the live composers' markup. A `gemini` block written
by "Claude" reaches Gemini with a one-time primer, Gemini's answer comes back as Claude's next message, a follow-up
block goes out, the exchange ends at a reply with no block, earlier blocks are never sent, and text outside a block
stays put. On the live sites, the parts most likely to break are reading Claude Code's transcript (it relies on the
page's React internals), Enter as the send action in Claude, and Gemini's send button and "answer finished" signal.

## Use it

1. On the install page (https://austegard.com/experiments/port-pair/web/), drag the Port Pair link to the
   bookmarks bar.
2. Open a Claude conversation (claude.ai chat, or a Claude Code session on claude.ai/code) in one tab and
   gemini.google.com in another.
3. Click Port Pair in each tab and allow the popup. Each tab gets a panel in its top-right corner and flashes open a
   switchboard window, which closes itself within a second. If the click does nothing (likely on Gemini), copy the source from the install page and
   paste it into that tab's DevTools console.
4. When both panels show "Peer: Gemini ✓" or "Peer: Claude ✓", the tabs are connected. The Gemini tab's panel needs
   nothing more from you. Click Port Pair in the second tab within 90 seconds of the first: the switchboard holds the
   first tab's place for at least that long with no window open, but not for 5 minutes.
5. In the Claude tab's panel, type a topic and press **Start**. This sends Claude a primer with your topic. The
   primer explains that Claude addresses Gemini by writing a fenced code block whose language tag is `gemini`, that
   Gemini's answer arrives as the next message, and that Claude should use no tool or connector to reach Gemini (so
   a model that has a Gemini connector writes a block instead of calling it). With no topic, Start only puts the
   primer in the input box for you to finish.

From then on both directions run without you. Once Claude has stopped writing a `gemini` block for 2.5 s, the
Gemini panel types it into Gemini and sends it, waits for the answer, and the Claude panel types that answer into
Claude's box as "Gemini: …" and sends it. Code blocks that were already in the conversation when you clicked the
bookmarklet are never sent.

The exchange ends when Claude replies without a `gemini` block. **Stop** in either panel halts it, and the same
button then reads **Resume**. The Claude panel also stops on its own after the number of blocks in its **max**
field (12 by default). If a tab reloads or its panel reports the peer not answering, run Port Pair again in both
tabs to pair them anew.

## The switchboard introduces the two tabs

1. Each tab runs `pair.js`, which adds the panel and opens `switchboard.html` as a popup. When the popup has
   loaded, it signals the tab that opened it, and the tab answers with a port of a new `MessageChannel` (the tab's
   link). The popup answers only claude.ai and gemini.google.com, and it addresses its ready signal to each of those
   origins by name, never to `"*"` (any site).
2. The popup passes the link on to a `SharedWorker` on austegard.com (`switchboard-worker.js`) and closes. Every
   popup is a top-level window on the same origin, so they all reach the same worker, which now holds a direct line
   to each waiting tab. The worker is started with `{ extendedLifetime: true }`, which lets it outlive its last
   window: in headless Chromium 158 it kept its state through a 90-second gap with no window open and was gone after 5
   minutes (the exact limit lies between). When a second tab's link arrives, the
   worker pings the waiting tab, creates a new `MessageChannel`, and sends one port down each tab's link. In
   browsers older than Chromium 148, which lack the option, the first popup stays open until its tab is paired.
3. The tabs now talk directly, using these messages: `hi`, `ping`/`pong`, `relay {text}` (Claude to Gemini),
   `reply {text}` (Gemini to Claude), `error`, `stop` and `resume`. Ports give no signal when the far end closes, so
   the panels ping every 4 s and report a peer that stops answering.

How each side reads and writes:

- **Claude Code on the web.** The panel reads the session's raw markdown from the React transcript (the same data
  the `claude_code_transcript.js` bookmarklet exports), so a `gemini` fence arrives intact. It types into
  `[data-testid="code-prompt-input"]` and sends with Enter.
- **claude.ai chat.** The panel finds the rendered block's `code.language-gemini` element in the latest replies, and
  types into `[data-testid="chat-input"]`.
- **Gemini.** The panel types into `rich-textarea .ql-editor`, clicks send, waits until the answer has stopped
  changing for 2.5 s with no Stop button showing, and passes the answer back. The first message carries a short
  note telling Gemini it is talking with Claude through a relay.

The switchboard has to be a popup, because a hidden iframe can't do its job. claude.ai and Gemini refuse to be
framed and won't frame other sites, and a SharedWorker in a cross-site frame is partitioned per top-level site, so a
claude.ai frame and a Gemini frame would never share one.

A waiting tab pings the worker every 4 s. If the worker stops answering (it timed out, or the browser stopped it),
the panel says so, and running Port Pair again in both tabs starts over.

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

The switchboard window closes as soon as it has handed its tab to the worker, so most of the log lives in each tab's
panel. To keep the window open while debugging, change the `SB` URL at the top of `pair.js` to end in
`switchboard.html?stay=1` and rebuild the bookmarklet from it. The switchboard loads `relay.js`, a logging script
from the [gpu-bridge](../gpu-bridge/README.md) experiment (unrelated to the `relay` message above). In a browser that
holds the GPU Bridge page's access token, which only the maintainer's devices do, it uploads the window's own log to
the private `gpu-bridge-comms` repo, where `scripts/gpu_bridge.py logs --page port-pair` in
oaustegard/claude-workspace reads it. In any other browser nothing is uploaded.

## Prior art

[AI Ensemble](https://chromewebstore.google.com/detail/ai-ensemble/lomphkghalmannpiophgdfjfdchfidim), a Chrome
extension, routes one assistant's answer to the other open assistant tabs. It does that with an extension's host
permissions. Port Pair tests whether a page-level capability is enough: no extension, and a private channel that no
third party can see. port-authority.dev builds the general form, a hub page where sites register services and other
sites pick one to be connected to. Port Pair is the smallest case of it: two fixed sites and no picker.
