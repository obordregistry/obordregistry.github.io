// OBORD new-condition pass.
//
// When a condition is added to the vocabulary, this step reads the records whose title, author
// keywords, or abstract mention it, asks the model whether the study examined it, and lists the
// answers with the words that support each one. It changes no record: the operator reviews
// data/new-conditions.json, and the tags are then entered.
//
// Usage: node indexer/obord-addconditions.mjs
//   NEW_CONDS="Pain|Motor function problems" limits the conditions. Default: the three added December 31, 2026.
//
// Needs ANTHROPIC_API_KEY. Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync } from "node:fs";
import { RULES, WORDS, conditionBacked, conditionNamed } from "./obord-tagrules.mjs";

const P = f => new URL("../" + f, import.meta.url);
const UA = "OBORD-addconditions/1.0 (https://obordregistry.org)";
const MODEL = process.env.OBORD_MODEL || "claude-haiku-5-5";
const CONDS = (process.env.NEW_CONDS || "Pain|Peripheral nerve disorders|Motor function problems").split("|");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const strip = t => String(t || "").replace(/<[^>]+>/g, " ").replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" })[k]).replace(/\s+/g, " ").trim();
async function get(url) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) }); if (r.status === 404) return null; if (r.ok) return await r.json(); await sleep(3000 * (i + 1)); } catch (e) { await sleep(2000 * (i + 1)); }
  }
  return undefined;
}
async function abstractOf(r) {
  const d = await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=" + encodeURIComponent(r.pmid ? `EXT_ID:${r.pmid} AND SRC:MED` : `DOI:"${r.doi}"`));
  const a = strip(d?.resultList?.result?.[0]?.abstractText); if (a || !r.doi) return a;
  const key = process.env.OPENALEX_API_KEY ? "?api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "";
  const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(r.doi) + key);
  if (!o?.abstract_inverted_index) return "";
  const pos = []; for (const [w, ix] of Object.entries(o.abstract_inverted_index)) ix.forEach(i => (pos[i] = w)); return strip(pos.join(" "));
}
const SYSTEM = `You check one study in OBORD, the Occupational Blast Overpressure Research Database. Decide whether the study examined each of these conditions: ${CONDS.join("; ")}. Answer for these conditions only. Accuracy matters more than coverage.

TAGGING RULES
${WORDS}
${RULES}

Examined means the study measured the condition, treated it, reported it in its participants, or, for a review, covers it as a topic. A mention in the background, or a suggestion for future work, does not count.`;
const TOOL = { name: "record_conditions", description: "Record which of the listed conditions the study examined.", input_schema: { type: "object", properties: { conditions: { type: "array", items: { type: "object", properties: { name: { type: "string", enum: CONDS }, examined: { type: "boolean" }, words: { type: "string" }, reason: { type: "string" } }, required: ["name", "examined", "words", "reason"] } } }, required: ["conditions"] } };
if (!process.env.ANTHROPIC_API_KEY) { console.log("ANTHROPIC_API_KEY is not set. Skipped."); process.exit(0); }

const all = JSON.parse(readFileSync(P("data/screened.json"), "utf8")).records.filter(r => !r.reportCategory), rows = [], usage = { input: 0, output: 0 };
let next = 0, read = 0, errors = 0;
await Promise.all(Array.from({ length: +(process.env.SCREEN_CONCURRENCY || 10) }, async () => {
  while (next < all.length) {
    const r = all[next++];
    try {
      const abs = await abstractOf(r), text = [strip(r.title), (r.keywords || []).join("; "), abs].join(" . ");
      if (!CONDS.some(c => conditionNamed(c, text))) continue;
      const body = { model: MODEL, max_tokens: 700, system: SYSTEM, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name }, messages: [{ role: "user", content: `Title: ${strip(r.title)}\nAuthor keywords: ${(r.keywords || []).join("; ") || "none"}\n\nAbstract:\n${abs || "(No abstract available. Use the title and keywords only.)"}` }] };
      let x = null;
      for (let i = 0; i < 6 && !x; i++) {
        const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
        if (res.status === 429 || res.status >= 500) { await sleep((+res.headers.get("retry-after") || 5 * (i + 1)) * 1000); continue; }
        const d = await res.json(); if (!res.ok) throw new Error(d?.error?.message || "API error");
        usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0; x = (d.content || []).find(c => c.type === "tool_use")?.input;
      }
      if (!x?.conditions) throw new Error("no answer");
      read++;
      const yes = x.conditions.filter(c => CONDS.includes(c.name) && c.examined);
      rows.push({ no: r.no, title: strip(r.title), add: yes.filter(c => conditionBacked(c.name, c.words, text)), unsupported: yes.filter(c => !conditionBacked(c.name, c.words, text)), no_: x.conditions.filter(c => !c.examined && conditionNamed(c.name, text)) });
    } catch (e) { errors++; }
  }
}));
rows.sort((a, b) => a.no - b.no);
writeFileSync(P("data/new-conditions.json"), JSON.stringify({ at: new Date().toISOString(), model: MODEL, conditions: CONDS, usage, rows }, null, 1) + "\n");
console.log(`New conditions: ${read} records read, ${rows.filter(x => x.add.length).length} with a tag to add, ${errors} errors. Tokens: ${usage.input} in, ${usage.output} out.`);
