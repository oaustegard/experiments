// pi extension loaded into every pi-lanes lane (`pi -e /opt/pi-ext/lane_ext.js`).
//
// 1. Argument aliases. Cascade-3 often names a file argument `file_path` or `filePath`, and edit
//    strings `old_string`/`new_string`, as other agent harnesses do. pi's schemas want `path`,
//    `oldText` and `newText`, and an invalid call fails before any hook can repair it, so read,
//    write and edit are re-registered with a prepareArguments step that renames those fields and
//    then runs the built-in preparation.
// 2. A reply cut off at max_tokens. pi fails the tool calls of such a reply and, when it made no
//    tool call (the whole budget went to thinking), ends the run with an empty final message.
//    Here a cut reply that made no call is dropped from the context and replaced with a note
//    that asks for action; a cut reply whose calls were lost gets a note to write in parts.
//    A reply that stops with no text and no call (the model closed it right after vLLM ended its
//    thinking at the budget) is replaced by a note that quotes its thinking and asks it to act:
//    pi would otherwise leave that thinking out of the next request.
// 3. A run that ends without the RESULT line the prompt asks for gets one note asking it to
//    finish the task or report, so a lane does not stop silently halfway.
// Limits come from the environment so the harness can tune them without a rebuild.
import { createEditToolDefinition, createReadToolDefinition, createWriteToolDefinition } from "@earendil-works/pi-coding-agent";

const MAX_CUT_RETRIES = Number(process.env.PI_LANES_MAX_CUT_RETRIES || 8);
const MAX_SETTLE_NUDGES = Number(process.env.PI_LANES_MAX_SETTLE_NUDGES || 1);
const PATH_KEYS = ["file_path", "filePath", "filepath", "file path", "file", "filename", "path_to_file"];

export function aliasArgs(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return args;
  const a = { ...args };
  if (typeof a.path !== "string") {
    for (const k of PATH_KEYS) {
      if (typeof a[k] === "string") { a.path = a[k]; break; }
    }
  }
  for (const k of PATH_KEYS) if (k !== "path" && typeof a.path === "string") delete a[k];
  if (a.oldText === undefined && typeof a.old_string === "string") a.oldText = a.old_string;
  if (a.newText === undefined && typeof a.new_string === "string") a.newText = a.new_string;
  delete a.old_string;
  delete a.new_string;
  if (a.content === undefined && typeof a.contents === "string") { a.content = a.contents; delete a.contents; }
  if (Array.isArray(a.edits)) {
    a.edits = a.edits.map((e) => {
      if (!e || typeof e !== "object") return e;
      const o = { ...e };
      if (o.oldText === undefined && typeof o.old_string === "string") o.oldText = o.old_string;
      if (o.newText === undefined && typeof o.new_string === "string") o.newText = o.new_string;
      delete o.old_string;
      delete o.new_string;
      return o;
    });
  }
  return a;
}

function withAliases(def) {
  const inner = def.prepareArguments;
  return { ...def, prepareArguments: (args) => (inner ? inner(aliasArgs(args)) : aliasArgs(args)) };
}

const textOf = (m) => (m?.content || []).filter((c) => c?.type === "text").map((c) => c.text || "").join("");
const callsOf = (m) => (m?.content || []).filter((c) => c?.type === "toolCall");

export const CUT_NOTE =
  "Your previous reply ran out of tokens while you were still thinking, so it was discarded and nothing was done. " +
  "Do not plan the whole solution in your head. Think briefly, then act now: make the next tool call. " +
  "Write a long file in parts: create it with its first part, then add the rest with further edit calls.";
export const LOST_CALL_NOTE =
  "Your previous reply was cut off at the token limit, so its tool call was incomplete and was not run. " +
  "Repeat it in smaller pieces: write a long file as a first part, then add the rest with further edit calls.";
export const EMPTY_NOTE =
  "You finished thinking but your reply had no text and no tool call, so nothing happened. " +
  "Carry out your plan now: make the next tool call.";
const PLAN_CHARS = Number(process.env.PI_LANES_PLAN_CHARS || 20000);
const thinkingOf = (m) => (m?.content || []).filter((c) => c?.type === "thinking").map((c) => c.thinking || "").join("");
export function emptyNote(thinking) {
  const t = (thinking || "").trim();
  if (!t) return EMPTY_NOTE;
  const kept = t.length > PLAN_CHARS ? "..." + t.slice(-PLAN_CHARS) : t;
  return `${EMPTY_NOTE}\n\nThis was your thinking in that reply:\n<your-thinking>\n${kept}\n</your-thinking>`;
}
export const SETTLE_NOTE =
  "You stopped without the RESULT line. If the task is not finished, continue working on it now with tool calls. " +
  "If it is finished, run the relevant check once more and end with the RESULT line.";

export default function (pi) {
  const cwd = process.cwd();
  for (const make of [createReadToolDefinition, createWriteToolDefinition, createEditToolDefinition]) {
    pi.registerTool(withAliases(make(cwd)));
  }
  let cutRetries = 0;
  let settleNudges = 0;

  pi.on("turn_end", async (event) => {
    const m = event.message;
    if (event.outcome !== "completed" || m?.role !== "assistant") return;
    if (m.stopReason === "stop" && callsOf(m).length === 0 && !textOf(m).trim()) {
      // the thinking budget ran out and the model closed its reply. pi leaves a reply with only
      // thinking out of the next request, so its plan goes into the note instead.
      if (cutRetries >= MAX_CUT_RETRIES) return;
      cutRetries++;
      return {
        entries: [...event.entries,
          { type: "context_edit", targetId: event.messageEntryId, replacement: null },
          { type: "custom_message", customType: "pi-lanes-empty", content: emptyNote(thinkingOf(m)), display: false }],
        continue: true,
      };
    }
    if (m.stopReason !== "length") return;
    if (callsOf(m).length === 0) {
      if (cutRetries >= MAX_CUT_RETRIES) return;
      cutRetries++;
      return {
        entries: [...event.entries,
          { type: "context_edit", targetId: event.messageEntryId, replacement: null },
          { type: "custom_message", customType: "pi-lanes-cut", content: CUT_NOTE, display: false }],
        continue: true,
      };
    }
    return {
      entries: [...event.entries,
        { type: "custom_message", customType: "pi-lanes-lost-call", content: LOST_CALL_NOTE, display: false }],
    };
  });

  pi.on("agent_before_settle", async (event) => {
    if (event.outcome !== "completed" || settleNudges >= MAX_SETTLE_NUDGES) return;
    const msgs = event.context?.contextMessages || [];
    let last;
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]?.role === "assistant") { last = msgs[i]; break; }
    if (!last || /RESULT:\s*(pass|fail|none)\b/i.test(textOf(last))) return;
    settleNudges++;
    return {
      entries: [...event.entries,
        { type: "custom_message", customType: "pi-lanes-settle", content: SETTLE_NOTE, display: false }],
      continue: true,
    };
  });
}
