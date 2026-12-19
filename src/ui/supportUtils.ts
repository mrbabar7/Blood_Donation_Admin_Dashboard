// Pure helpers for the agent screens (kept free of React so they can be unit-tested).

export type SlaTone = "none" | "ok" | "warn" | "hot";

/** Whole minutes a customer has been waiting for a reply, or null when nobody is waiting. */
export function waitMinutes(waitingSince?: string | null, now = Date.now()): number | null {
  if (!waitingSince) return null;
  const t = new Date(waitingSince).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / 60000));
}

/** < 5 min fine, < 15 min getting late, 15+ breached. */
export function slaTone(minutes: number | null): SlaTone {
  if (minutes === null) return "none";
  if (minutes < 5) return "ok";
  if (minutes < 15) return "warn";
  return "hot";
}

export function fmtWait(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const SLA_COLOR: Record<SlaTone, string> = { none: "var(--text-faint)", ok: "var(--success)", warn: "var(--amber)", hot: "var(--crimson)" };

/** Replaces {name}, {firstName} and {agent} in a saved reply. Unknown placeholders are left as typed. */
export function fillVars(text: string, vars: { name?: string; agent?: string }): string {
  const name = (vars.name || "").trim();
  const first = name.split(/\s+/)[0] || "";
  return String(text || "")
    .replace(/\{name\}/gi, name || "there")
    .replace(/\{firstName\}/gi, first || "there")
    .replace(/\{agent\}/gi, vars.agent || "");
}

export type TranscriptMessage = { senderType: "user" | "admin"; senderName: string; text: string; createdAt: string; isInternalNote?: boolean };

/** Plain-text transcript. Internal notes are left out unless explicitly requested. */
export function buildTranscript(opts: { customer: string; messages: TranscriptMessage[]; includeNotes?: boolean; generatedAt?: Date }): string {
  const { customer, messages, includeNotes = false, generatedAt = new Date() } = opts;
  const rows = messages.filter((m) => includeNotes || !m.isInternalNote);
  const head = [`Support conversation with ${customer}`, `Exported ${generatedAt.toISOString()}`, includeNotes ? "Includes internal notes (staff only — do not share)" : "Internal notes excluded", ""];
  const body = rows.map((m) => {
    const who = m.isInternalNote ? `[INTERNAL NOTE] ${m.senderName}` : m.senderType === "admin" ? `${m.senderName} (support)` : customer;
    return `[${new Date(m.createdAt).toISOString().replace("T", " ").slice(0, 16)}] ${who}: ${m.text}`;
  });
  return [...head, ...body].join("\n");
}

type SortableConv = { waitingSince?: string | null; lastMessageAt: string; priority?: string };
const PRI: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** "waiting" = people who've waited longest first (then urgent, then newest); "newest" = latest activity first. */
export function sortConversations<T extends SortableConv>(list: T[], mode: "waiting" | "newest"): T[] {
  const copy = [...list];
  if (mode === "newest") return copy.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  return copy.sort((a, b) => {
    const aw = a.waitingSince ? new Date(a.waitingSince).getTime() : Infinity;
    const bw = b.waitingSince ? new Date(b.waitingSince).getTime() : Infinity;
    if (aw !== bw) return aw - bw;
    const pa = PRI[a.priority || "normal"] ?? 2, pb = PRI[b.priority || "normal"] ?? 2;
    if (pa !== pb) return pa - pb;
    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
  });
}

/** Per-conversation draft, kept for the browser session so switching chats never loses typed text. */
const draftKey = (id: string) => `support-draft:${id}`;
export const loadDraft = (id: string): string => { try { return sessionStorage.getItem(draftKey(id)) || ""; } catch { return ""; } };
export const saveDraft = (id: string, text: string) => { try { if (text) sessionStorage.setItem(draftKey(id), text); else sessionStorage.removeItem(draftKey(id)); } catch { /* storage unavailable */ } };
