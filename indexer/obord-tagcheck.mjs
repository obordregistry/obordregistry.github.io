// OBORD tag check.
//
// Reads a record's title, author keywords, and abstract again under the tagging rules in
// obord-tagrules.mjs and corrects its group, setting, exposure, study type, organ systems,
// and conditions. A condition, organ system, setting, or low-level or proxy exposure tag is
// written only when the words the model quotes are in the text and name that thing. The check
// never includes or excludes a study. Curator corrections in data/overrides.json win, and
// curator-appraised records are not read. Settings found by the setting check are kept.
//
// Usage:
//   node indexer/obord-tagcheck.mjs --trial    read a sample and write the report only; no record changes
//   node indexer/obord-tagcheck.mjs --apply    read every record not yet checked and write the corrected tags
//   TAG_NOS="73,165"  limits the run to those records.  TAG_MAX  caps the records read.
//
// Writes data/tag-report.md and data/tag-report.json. Needs ANTHROPIC_API_KEY.
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { RULES, quoted, namesSetting, namesExposure, supportedTags } from "./obord-tagrules.mjs";

const P = f => new URL("../" + f, import.meta.url);
const UA = "OBORD-tagcheck/1.0 (https://obordregistry.org)";
const MODEL = process.env.OBORD_MODEL || "claude-haiku-5-5";
const APPLY = process.argv.includes("--apply");
const MAX = process.env.TAG_MAX ? +process.env.TAG_MAX : APPLY ? 5000 : 60;
const ONLY = new Set((process.env.TAG_NOS || "").split(",").map(s => +s.trim()).filter(Boolean));
const CONCURRENCY = +(process.env.SCREEN_CONCURRENCY || 6);
const BUDGET_MS = +(process.env.TAG_BUDGET_MIN || 170) * 60000, STARTED = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const strip = t => String(t || "").replace(/<[^>]+>/g, " ").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ENT[k]).replace(/\s+/g, " ").trim();
async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      return r.ok ? await r.json() : undefined;
    } catch (e) { await sleep(2000 * (i + 1)); }
  }
  return undefined;
}
async function abstractOf(r) {
  const q = r.pmid ? `EXT_ID:${r.pmid} AND SRC:MED` : r.doi ? `DOI:"${r.doi}"` : "";
  const d = q ? await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=" + encodeURIComponent(q)) : null;
  const a = strip(d?.resultList?.result?.[0]?.abstractText);
  if (a) return a;
  if (!r.doi) return d === undefined ? undefined : "";
  const key = process.env.OPENALEX_API_KEY ? "?api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "";
  const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(r.doi) + key);
  if (o?.abstract_inverted_index) { const pos = []; for (const [w, ix] of Object.entries(o.abstract_inverted_index)) ix.forEach(i => (pos[i] = w)); const s = strip(pos.join(" ")); if (s) return s; }
  const c = await get("https://api.crossref.org/works/" + encodeURIComponent(r.doi));
  if (c === undefined || o === undefined || d === undefined) return undefined;
  return strip(c?.message?.abstract);
}

// The vocabulary is read from the screener so the two never differ.
const V = new Function("return " + readFileSync(P("indexer/obord-screener.mjs"), "utf8").match(/const V = (\{[\s\S]*?\n\});/)[1])();

const SYSTEM = `You check the tags on one study in OBORD, the Occupational Blast Overpressure Research Database, a public registry used by clinicians and researchers. The study is already accepted; do not judge whether it belongs. Tag it afresh from the title, author keywords, and abstract. Accuracy matters more than coverage.

TAGGING RULES
${RULES}

When the text gives no basis for a tag, use "Not stated in abstract" for setting, exposure, or organ systems, and leave conditions empty. Tests of protective equipment and studies that measure blast exposure for the people exposed to it are human (preclinical=false), even when they use manikins, headforms, surrogates, or computer models.`;

const tag = list => ({ type: "array", items: { type: "object", properties: { name: { type: "string", enum: list }, words: { type: "string" } }, required: ["name", "words"] } });
const TOOL = { name: "record_tags", description: "Record the tags for one study, each with the words that support it.", input_schema: { type: "object", properties: {
  preclinical: { type: "boolean" }, setting: { type: "string", enum: V.setting }, settingWords: { type: "string" },
  exposure: { type: "string", enum: V.exposure }, exposureWords: { type: "string", description: "Exact words. For a two-part exposure tag, give both passages separated by | ." },
  type: { type: "string", enum: V.type }, organs: tag(V.organ), conditions: tag(V.cond) },
  required: ["preclinical", "setting", "settingWords", "exposure", "exposureWords", "type", "organs", "conditions"] } };

if (!process.env.ANTHROPIC_API_KEY) { console.log("ANTHROPIC_API_KEY is not set. Tag check skipped."); process.exit(0); }

const doc = JSON.parse(readFileSync(P("data/screened.json"), "utf8"));
const fixes = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")).records || {} : {};
const fixed = r => (r.doi ? fixes[r.doi.toLowerCase()] : r.pmid ? fixes["pmid:" + r.pmid] : null) || {};
const rank = no => { let s = (no * 48271 + 29) % 2147483647; for (let i = 0; i < 3; i++) s = (s * 48271) % 2147483647; return s; };
const todo = doc.records.filter(r => !r.reportCategory && (ONLY.size ? ONLY.has(r.no) : !r.tagsChecked)).sort((a, b) => rank(a.no) - rank(b.no));
const list = todo.slice(0, ONLY.size ? todo.length : MAX);

const usage = { input: 0, output: 0 }, rows = [];
let fatal = "", errors = 0, next = 0;
const OPEN = new Set(["", "Not setting-specific", "Not stated in abstract"]);
const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());

async function check(r) {
  const abs = await abstractOf(r);
  if (abs === undefined) throw new Error("source not reached");
  const text = [strip(r.title), (r.keywords || []).join("; "), abs].join(" . ");
  const user = `Title: ${strip(r.title)}\nJournal: ${r.journal || "not given"}\nYear: ${r.year || ""}\nAuthor keywords: ${(r.keywords || []).join("; ") || "none"}\n\nAbstract:\n${abs || "(No abstract available. Tag from the title and keywords only.)"}`;
  const body = { model: MODEL, max_tokens: 1200, system: SYSTEM, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name }, messages: [{ role: "user", content: user }] };
  let x = null;
  for (let i = 0; i < 6 && !x; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
    if (res.status === 429 || res.status >= 500) { await sleep((+res.headers.get("retry-after") || 5 * (i + 1)) * 1000); continue; }
    const d = await res.json();
    if (!res.ok) { fatal = "Claude API " + res.status + ": " + (d?.error?.message || "error"); throw new Error(fatal); }
    usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0;
    x = (d.content || []).find(c => c.type === "tool_use")?.input;
    if (!x || !V.setting.includes(x.setting) || !V.exposure.includes(x.exposure) || !Array.isArray(x.conditions) || !Array.isArray(x.organs)) throw new Error("no usable answer");
  }
  if (!x) throw new Error("rate limit");
  const now = {}, notes = [], fix = fixed(r);
  const c = supportedTags("condition", x.conditions.filter(t => V.cond.includes(t.name)), text), o = supportedTags("organ", x.organs.filter(t => V.organ.includes(t.name)), text);
  now.cond = c.kept; now.organs = o.kept.length ? o.kept : ["Not stated in abstract"];
  if (c.removed.length) notes.push("condition without supporting words: " + c.removed.join(", "));
  if (o.removed.length) notes.push("organ system without supporting words: " + o.removed.join(", "));
  // Setting: a named setting needs quoted words. An unsupported answer leaves the tag as it was.
  const sOk = OPEN.has(x.setting) || (quoted(text, x.settingWords) && namesSetting(x.setting, x.settingWords));
  now.setting = r.settingFrom ? r.setting : sOk ? x.setting : r.setting;
  if (!sOk) notes.push("setting answer not supported: " + x.setting);
  const parts = String(x.exposureWords || "").split("|").map(s => s.trim()).filter(Boolean);
  const eOk = OPEN.has(x.exposure) || (parts.length > 0 && parts.every(p => quoted(text, p)) && namesExposure(x.exposure, x.exposureWords));
  now.exposure = eOk ? x.exposure : r.exposure;
  if (!eOk) notes.push("exposure answer not supported: " + x.exposure);
  now.preclinical = !!x.preclinical; now.type = V.type.includes(x.type) ? x.type : r.type;
  for (const k of Object.keys(now)) if (k in fix) now[k] = r[k];
  const diff = Object.keys(now).filter(k => Array.isArray(now[k]) ? !same(now[k], r[k]) : (now[k] || "") !== (r[k] ?? (k === "preclinical" ? false : "")));
  rows.push({ no: r.no, title: strip(r.title), link: r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : r.doi ? "https://doi.org/" + r.doi : r.url, abstract: !!abs, diff: Object.fromEntries(diff.map(k => [k, [r[k] ?? "", now[k]]])), notes,
    said: { preclinical: !!x.preclinical, setting: x.setting, exposure: x.exposure, type: x.type }, words: { setting: x.settingWords, exposure: x.exposureWords, conditions: x.conditions, organs: x.organs } });
  if (APPLY) { for (const k of diff) r[k] = now[k]; r.tagsChecked = today; }
}
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (next < list.length && !fatal && Date.now() - STARTED < BUDGET_MS) { const r = list[next++]; try { await check(r); } catch (e) { errors++; } } }));

rows.sort((a, b) => a.no - b.no);
const NAME = { preclinical: "Group", setting: "Setting", exposure: "Exposure", type: "Study type", organs: "Organ systems", cond: "Conditions" };
const val = (k, v) => k === "preclinical" ? (v ? "Preclinical" : "Human") : Array.isArray(v) ? v.join("; ") || "none" : v || "blank";
const changed = rows.filter(x => Object.keys(x.diff).length);
if (APPLY && rows.length) writeFileSync(P("data/screened.json"), JSON.stringify(doc, null, 1) + "\n");
if (rows.length) {
  writeFileSync(P("data/tag-report.json"), JSON.stringify({ at: new Date().toISOString(), model: MODEL, applied: APPLY, usage, rows }, null, 1) + "\n");
  writeFileSync(P("data/tag-report.md"), [`# OBORD tag check`, ``, `Run ${new Date().toISOString()}. Model: ${MODEL}. ${APPLY ? "Changes applied." : "Trial: no record was changed."}`, ``,
    `- Records read: ${rows.length}`, `- With at least one tag to change: ${changed.length}`, ...Object.keys(NAME).map(k => `  - ${NAME[k]}: ${rows.filter(x => k in x.diff).length}`), `- Errors, to be read next run: ${errors}`, `- Tokens: ${usage.input} in, ${usage.output} out`, ``, `## Changes`, ``,
    ...changed.map(x => `- No. ${x.no} | ${x.title} | ${x.link}\n${Object.entries(x.diff).map(([k, [a, b]]) => `  - ${NAME[k]}: ${val(k, a)} to ${val(k, b)}`).join("\n")}${x.notes.length ? "\n  - Not accepted: " + x.notes.join("; ") : ""}`), ``].join("\n"));
}
console.log(`Tag check${APPLY ? "" : " (trial)"}: ${rows.length} read, ${changed.length} with a change, ${errors} errors, ${todo.length - rows.length} left. Tokens: ${usage.input} in, ${usage.output} out.`);
if (fatal) console.log(fatal);
