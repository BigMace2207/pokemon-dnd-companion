// The "Session recap" widget's summary (js/hubKits/widgets.js), DOM-free so tests/js can check it.
//
// A session is the latest run of battle-log entries with no gap longer than three hours between them: the log carries
// every roll, hit, catch and result the table posted, so the recap is made from what really happened, not typed up.
// It picks out the moments worth retelling (wins, faints, catches, level-ups, hatches, people fleeing or falling) and
// writes a short plain-text recap for anyone who missed the night.

export const SESSION_GAP = 3 * 3600;   // seconds of quiet that end a session

const BIG = /\b(won|wins|win|victory|defeat(?:ed|s)?|faint(?:ed|s)?|caught|catch(?:es)?|captured|fled|ran away|escaped|knocked out|ko'?d|dies|died|killed|slain|level(?:led|ed)? up|levels? up|grew to level|hatch(?:ed|es)?|evolv(?:ed|es)|critical|crit|nat(?:ural)? ?20|nat(?:ural)? ?1)\b/i;

/**
 * entries: the battle log ([{ fromName, text, ts (seconds) }], oldest first). now: seconds.
 * Returns null for an empty log, else { start, end, recent (ended within a day), count, players, highlights, text }.
 */
export function buildRecap(entries, now = Date.now() / 1000, gap = SESSION_GAP) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && Number.isFinite(Number(e.ts)) && String(e.text || "").trim()).sort((a, b) => a.ts - b.ts);
  if (!list.length) return null;
  let i = list.length - 1;
  while (i > 0 && list[i].ts - list[i - 1].ts <= gap) i--;
  const session = list.slice(i);
  const start = session[0].ts, end = session[session.length - 1].ts;
  const players = [...new Set(session.map((e) => String(e.fromName || "").trim()).filter(Boolean))];
  const row = (e) => { const who = String(e.fromName || "").trim(); let text = oneLine(e.text); if (who && text.toLowerCase().startsWith(`${who.toLowerCase()}:`)) text = text.slice(who.length + 1).trim(); return { who, text, ts: e.ts }; };
  const highlights = session.filter((e) => BIG.test(e.text)).map(row);
  const shown = highlights.length ? highlights.slice(-8) : session.slice(-3).map(row);
  const mins = Math.max(1, Math.round((end - start) / 60));
  const when = new Date(start * 1000);
  const head = `Session recap · ${when.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}`;
  const lines = [
    head,
    `${session.length} log entr${session.length === 1 ? "y" : "ies"} over ${mins >= 90 ? `${Math.round(mins / 6) / 10} hours` : `${mins} minutes`}${players.length ? `, with ${listNames(players)}` : ""}.`,
    "",
    highlights.length ? "What happened:" : "The last of it:",
    ...shown.map((h) => `• ${h.who ? `${h.who}: ` : ""}${h.text}`),
  ];
  return { start, end, recent: now - end < 86400, count: session.length, players, highlights, shown, text: lines.join("\n") };
}

const oneLine = (s) => String(s).replace(/\s+/g, " ").trim().slice(0, 220);
const listNames = (names) => (names.length <= 1 ? names.join("") : names.length === 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
