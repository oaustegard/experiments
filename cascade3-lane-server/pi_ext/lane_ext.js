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
// 4. A gate. With PI_LANES_GATE set, a lane may not stop while that command fails: the harness runs
//    it and hands the output back, up to PI_LANES_GATE_ROUNDS times. The model is not asked to
//    decide whether to verify.
// 5. A team. With PI_LANES_TEAM_DIR and PI_LANES_NAME set, lanes on one container share a mailbox
//    (mail_send; unread mail is pushed into the next tool result) and notes (remember; every later
//    lane of the team starts with them).
import { createEditToolDefinition, createReadToolDefinition, createWriteToolDefinition } from "@earendil-works/pi-coding-agent";
import { appendFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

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

const GATE = process.env.PI_LANES_GATE || "";
const GATE_ROUNDS = Number(process.env.PI_LANES_GATE_ROUNDS || 6);
const GATE_TIMEOUT_MS = Number(process.env.PI_LANES_GATE_TIMEOUT_MS || 300000);
const TEAM_DIR = process.env.PI_LANES_TEAM_DIR || "";
const NAME = process.env.PI_LANES_NAME || "";

export const gateNote = (out, code) =>
  `The gate failed (exit ${code}), so the task is not finished. Fix the cause in the code; do not edit the gate ` +
  `or weaken its tests. Last lines of its output:\n${(out || "").trim().split("\n").slice(-30).join("\n").slice(-4000)}`;

const readLines = (path) => {
  try { return readFileSync(path, "utf8").split("\n").filter(Boolean); } catch { return []; }
};

function team(pi) {
  const boxes = join(TEAM_DIR, "mail"), notes = join(TEAM_DIR, "notes.jsonl");
  mkdirSync(boxes, { recursive: true });
  appendFileSync(join(boxes, `${NAME}.jsonl`), "");   // joining makes this lane addressable
  let seen = 0;
  const unread = () => {
    const all = readLines(join(boxes, `${NAME}.jsonl`)), fresh = all.slice(seen);
    seen = all.length;
    return fresh.map((l) => { const m = JSON.parse(l); return `[mail from ${m.from}] ${m.text}`; }).join("\n");
  };
  const members = () => readdirSync(boxes).map((f) => f.replace(/\.jsonl$/, "")).filter((n) => n !== NAME);
  const reply = (text) => ({ content: [{ type: "text", text }], details: {} });
  const str = (description) => ({ type: "string", description });
  pi.registerTool({
    name: "mail_send", label: "Mail",
    description: "Send a short message to a teammate lane, or to 'all'. Use it for interfaces, file ownership and facts others need.",
    parameters: { type: "object", properties: { to: str("teammate name or 'all'"), text: str("the message") }, required: ["to", "text"] },
    async execute(_id, a) {
      const to = a.to === "all" ? members() : members().filter((n) => n === a.to);
      if (!to.length) return reply(`no teammate '${a.to}'; teammates: ${members().join(", ") || "none yet"}`);
      for (const n of to) appendFileSync(join(boxes, `${n}.jsonl`), JSON.stringify({ from: NAME, text: a.text }) + "\n");
      return reply(`sent to ${to.join(", ")}`);
    },
  });
  pi.registerTool({
    name: "remember", label: "Remember",
    description: "Save one fact about this repository or task that later lanes of the team need (a command, an interface, a pitfall).",
    parameters: { type: "object", properties: { note: str("the fact, one or two sentences") }, required: ["note"] },
    async execute(_id, a) {
      appendFileSync(notes, JSON.stringify({ from: NAME, text: a.note }) + "\n");
      return reply("saved");
    },
  });
  pi.on("tool_result", async (event) => {
    const mail = unread();
    if (mail) return { content: [...event.content, { type: "text", text: mail }] };
  });
  pi.on("before_agent_start", async () => {
    const kept = readLines(notes).map((l) => { const n = JSON.parse(l); return `- (${n.from}) ${n.text}`; }).slice(-40);
    const charter = `You are lane '${NAME}' in a team. One coordinator split one job across the lanes, so what a teammate ` +
      `tells you about interfaces or rules is part of your task. Teammates now: ${members().join(", ") || "none yet"}.`;
    return { message: { customType: "pi-lanes-team", content: [charter, ...(kept.length ? ["Team notes:", ...kept] : []), unread()].filter(Boolean).join("\n"), display: false } };
  });
  return unread;
}

export default function (pi) {
  const cwd = process.cwd();
  for (const make of [createReadToolDefinition, createWriteToolDefinition, createEditToolDefinition]) {
    pi.registerTool(withAliases(make(cwd)));
  }
  let cutRetries = 0;
  let settleNudges = 0;
  let gateRounds = 0;
  const unread = TEAM_DIR && NAME ? team(pi) : () => "";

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
    if (event.outcome !== "completed") return;
    const again = (customType, content) => ({
      entries: [...event.entries, { type: "custom_message", customType, content, display: false }],
      continue: true,
    });
    const mail = unread();
    if (mail) return again("pi-lanes-mail", mail);
    if (GATE && gateRounds < GATE_ROUNDS) {
      const r = await pi.exec("bash", ["-c", GATE], { timeout: GATE_TIMEOUT_MS });
      if (r.code !== 0) {
        gateRounds++;
        return again("pi-lanes-gate", gateNote(`${r.stdout}\n${r.stderr}`, r.code));
      }
    }
    if (settleNudges >= MAX_SETTLE_NUDGES) return;
    const msgs = event.context?.contextMessages || [];
    let last;
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]?.role === "assistant") { last = msgs[i]; break; }
    if (!last || /RESULT:\s*(pass|fail|none)\b/i.test(textOf(last))) return;
    settleNudges++;
    return again("pi-lanes-settle", SETTLE_NOTE);
  });
}
