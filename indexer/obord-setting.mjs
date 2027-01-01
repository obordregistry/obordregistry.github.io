// OBORD setting check.
//
// The screener tags a study's setting from its title and abstract. Many abstracts do not
// name one. For human studies whose setting is missing or not specific, this step reads
// the title, author keywords, and abstract again together with the open-access full text,
// where Europe PMC holds it, and records the setting only when the text establishes it.
// Author affiliations are shown to the model as background and never decide a setting.
//
// Each record is read once ("settingRead"). "settingFrom" says where the setting was found:
// "abstract" or "full text". The text is read for this purpose only and is not stored.
// Curator corrections in data/overrides.json and curator-appraised records are not touched.
// Writes data/setting-report.md. SETTING_MAX caps the records read in one run.
//
// Needs ANTHROPIC_API_KEY. Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const P = f => new URL("../" + f, import.meta.url);
const UA = "OBORD-setting/1.0 (https://obordregistry.org)";
const MODEL = process.env.OBORD_MODEL || "claude-haiku-5-5";
const MAX = process.env.SETTING_MAX ? +process.env.SETTING_MAX : 2000;
const CONCURRENCY = +(process.env.SCREEN_CONCURRENCY || 6);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const strip = t => String(t || "").replace(/<[^>]+>/g, " ").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ENT[k]).replace(/\s+/g, " ").trim();
async function get(url, json = true) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      if (!r.ok) return undefined;
      return json ? await r.json() : await r.text();
    } catch (e) { await sleep(2000 * (i + 1)); }
  }
  return undefined;
}

const SETTINGS = ["Military", "Law enforcement", "Military and law enforcement", "Civilian occupational", "Civilian, non-occupational", "Not setting-specific", "Not stated in abstract"];
const OPEN = new Set(["", "Not setting-specific", "Not stated in abstract"]);

const SYSTEM = `You record the setting of one blast-exposure study for OBORD, a public registry used by clinicians and researchers. The setting is the population whose blast exposure the study examines or is meant to inform. You are given the title, author keywords, and abstract, and sometimes passages from the full text. Accuracy matters more than coverage: when the text does not establish a setting, say so rather than guess.

SETTINGS
- Military: service members, veterans, or military training, weapons, or combat are the population or the stated purpose of the study. A review counts as Military when the exposure it discusses is mainly that of service members or veterans.
- Law enforcement: police, SWAT, or bomb-disposal personnel outside the armed forces.
- Military and law enforcement: both groups are part of the population or purpose, each named in the text.
- Civilian occupational: people exposed at work outside the military and law enforcement, for example in mining, demolition, or industry. Firefighters, rescue workers, and emergency medical crews exposed on the job belong here. Guidance written for responders does not make them the people exposed.
- Civilian, non-occupational: civilians exposed to bombings, attacks, war, fireworks, or accidents outside work.
- Not setting-specific: the text names two or more different settings with no main one, or addresses blast exposure in general.
- Not stated in abstract: the text gives no basis for a setting.

RULES
- One passing or background mention does not establish a setting. A sentence such as "blast injury is common in modern warfare" is not enough by itself; a study whose participants, exposure, or stated purpose is military is.
- Author affiliations are background only. A Department of Veterans Affairs or military affiliation is a reason to read the text closely. It never establishes the setting by itself.
- Combat-injured patients, deployed personnel, and veterans of a named war are Military. Civilians treated at a military hospital are civilians.
- Never infer. The kind of device or accident, the hospital, the country, the year, and the type of wound do not establish who was exposed. If your reason would need a word such as implies, suggests, or points to, the answer is "Not stated in abstract".
- evidence: copy the exact words, at most 15, from the title, keywords, abstract, or full-text passages that name the population or purpose. Never copy from the affiliations. For "Military and law enforcement" the words must name both groups. Leave it empty when nothing does.
- basis: "abstract" when the title, keywords, or abstract alone establish the setting; "full text" when only the full-text passages do; "none" when neither does.
- reason: one plain sentence, in your own words, naming what establishes the setting.`;

const TOOL = { name: "record_setting", description: "Record the setting of one study.", input_schema: { type: "object", properties: {
  setting: { type: "string", enum: SETTINGS }, basis: { type: "string", enum: ["abstract", "full text", "none"] }, evidence: { type: "string" }, reason: { type: "string" } }, required: ["setting", "basis", "evidence", "reason"] } };

if (!process.env.ANTHROPIC_API_KEY) { console.log("ANTHROPIC_API_KEY is not set. Setting check skipped."); process.exit(0); }

const doc = JSON.parse(readFileSync(P("data/screened.json"), "utf8"));
const fixes = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")).records || {} : {};
const fixed = r => (r.doi ? fixes[r.doi.toLowerCase()] : r.pmid ? fixes["pmid:" + r.pmid] : null) || {};
const todo = doc.records.filter(r => !r.preclinical && !r.reportCategory && OPEN.has(r.setting || "") && !r.settingRead && !("setting" in fixed(r)));
// Fixed shuffle, so a small first run is a fair sample.
const rank = no => { let s = (no * 48271 + 11) % 2147483647; for (let i = 0; i < 3; i++) s = (s * 48271) % 2147483647; return s; };
const list = todo.sort((a, b) => rank(a.no) - rank(b.no)).slice(0, MAX);

const TERMS = /\b(militar\w*|soldiers?|service ?members?|veterans?|warfight\w*|combat\w*|breach\w*|army|navy|marines?|troops|deploy\w*|police|law enforcement|SWAT|civilians?|workers?|miners?|occupational\w*|terror\w*|bombings?)\b/gi;
function passages(body) {
  const head = body.slice(0, 4000), out = []; let last = 4000;
  for (const m of body.matchAll(TERMS)) { if (m.index < last) continue; const a = Math.max(last, m.index - 160), b = m.index + 240; out.push(body.slice(a, b)); last = b + 600; if (out.length >= 10) break; }
  return head + (out.length ? "\n\n[later passages]\n" + out.join("\n...\n") : "");
}
async function textOf(r) {
  const q = r.pmid ? `EXT_ID:${r.pmid} AND SRC:MED` : r.doi ? `DOI:"${r.doi}"` : "";
  const d = q ? await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=" + encodeURIComponent(q)) : null;
  if (d === undefined) return undefined;
  const x = d?.resultList?.result?.[0];
  let abs = strip(x?.abstractText), full = "";
  if (!abs && r.doi) {
    const key = process.env.OPENALEX_API_KEY ? "?api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "";
    const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(r.doi) + key);
    if (o?.abstract_inverted_index) { const pos = []; for (const [w, ix] of Object.entries(o.abstract_inverted_index)) ix.forEach(i => (pos[i] = w)); abs = pos.join(" ").trim(); }
  }
  if (x?.pmcid && x.isOpenAccess === "Y") {
    const t = await get(`https://www.ebi.ac.uk/europepmc/webservices/rest/${x.pmcid}/fullTextXML`, false);
    if (t) full = strip((t.match(/<body[\s>][\s\S]*<\/body>/) || [""])[0]);
  }
  const aff = [...new Set((x?.authorList?.author || []).flatMap(a => (a.authorAffiliationDetailsList?.authorAffiliation || []).map(f => f.affiliation)))].slice(0, 6).join("; ").slice(0, 900);
  return { abs, full, aff };
}

// A setting is recorded only when the quoted words are in the text given to the model and
// name that population.
const MIL = /militar|soldier|service ?-?(members?|m[ae]n|women|personnel)|servicemember|veteran|warfight|combat|\barm(y|ed forces)|navy|naval|marines?\b|troops|battlefield|deploy|air force|ranger|special (operations|forces)|mortar(men|man)|artillery|grenadier|weapons? training/i;
const LAW = /police|law[- ]enforcement|\bSWAT\b|bomb (disposal|squad|technician)|officers?\b/i;
const WORK = /worker|occupational|industr|miner|mining|quarry|factory|plant\b|employee|at work|workplace|labou?rer|technician|mechanic|demolition|construction|firefight|firem[ae]n|rescue (work|team|person)|paramedic|first responder|ambulance|emergency medical/i;
const CIV = /civilian|terror|bombing|bystander|firework|firecracker|resident|refugee|child|pediatric|paediatric|passenger|peace-?time|attack|public|domestic|household/i;
const NAMES = { "Military": t => MIL.test(t), "Law enforcement": t => LAW.test(t), "Military and law enforcement": t => MIL.test(t) && LAW.test(t), "Civilian occupational": t => WORK.test(t), "Civilian, non-occupational": t => CIV.test(t) };
const norm = t => String(t || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

const usage = { input: 0, output: 0 }, rows = [];
let fatal = "", errors = 0, withFull = 0, next = 0;
async function read(r) {
  const t = await textOf(r);
  if (!t) throw new Error("source not reached");
  if (t.full) withFull++;
  const user = `Title: ${strip(r.title)}\nJournal: ${r.journal || "not given"}\nYear: ${r.year || ""}\nAuthor keywords: ${(r.keywords || []).join("; ") || "none"}\nAffiliations (background only): ${t.aff || "not given"}\n\nAbstract:\n${t.abs || "(No abstract available.)"}\n\nFull text passages:\n${t.full ? passages(t.full) : "(No open-access full text.)"}`;
  const body = { model: MODEL, max_tokens: 300, system: SYSTEM, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name }, messages: [{ role: "user", content: user }] };
  for (let i = 0; i < 6; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
    if (res.status === 429 || res.status >= 500) { await sleep((+res.headers.get("retry-after") || 5 * (i + 1)) * 1000); continue; }
    const d = await res.json();
    if (!res.ok) { fatal = "Claude API " + res.status + ": " + (d?.error?.message || "error"); throw new Error(fatal); }
    usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0;
    const x = (d.content || []).find(c => c.type === "tool_use")?.input;
    if (!x || !SETTINGS.includes(x.setting)) throw new Error("no usable answer");
    const near = norm([r.title, (r.keywords || []).join(" "), t.abs].join(" ")), ev = norm(x.evidence);
    const inNear = ev.length > 5 && near.includes(ev), inFull = ev.length > 5 && !!t.full && norm(t.full).includes(ev);
    const was = r.setting || "(blank)", found = !OPEN.has(x.setting) && (inNear || inFull) && NAMES[x.setting](x.evidence);
    if (found) x.basis = inNear ? "abstract" : "full text";
    if (found) { r.setting = x.setting; r.settingFrom = x.basis; } else if (!r.setting) r.setting = "Not stated in abstract";
    r.settingRead = today;
    rows.push({ no: r.no, title: strip(r.title), was, now: r.setting, from: found ? x.basis : "", full: !!t.full, said: OPEN.has(x.setting) || found ? "" : x.setting, evidence: found ? strip(x.evidence).split(" ").slice(0, 15).join(" ") : "", reason: strip(x.reason).slice(0, 300), link: r.doi ? "https://doi.org/" + r.doi : r.url });
    return;
  }
  throw new Error("rate limit");
}
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (next < list.length && !fatal) { const r = list[next++]; try { await read(r); } catch (e) { errors++; } } }));

const changed = rows.filter(x => x.was !== x.now && x.from);
if (rows.length) {
  writeFileSync(P("data/screened.json"), JSON.stringify(doc, null, 1) + "\n");
  const by = {}; changed.forEach(x => (by[x.now] = (by[x.now] || 0) + 1));
  writeFileSync(P("data/setting-report.md"), [`# OBORD setting check`, ``, `Run ${new Date().toISOString()}. Model: ${MODEL}.`, ``,
    `- Records read: ${rows.length} (${withFull} with open-access full text)`, `- Setting found: ${changed.length} (${changed.filter(x => x.from === "full text").length} from full text only)`, ...Object.entries(by).map(([k, v]) => `  - ${k}: ${v}`),
    `- Left as they were: ${rows.length - changed.length}`, `- Errors, to be read next run: ${errors}`, ``, `## Setting found`, ``,
    ...changed.sort((a, b) => a.no - b.no).map(x => `- No. ${x.no} | ${x.title} | ${x.was} to ${x.now} | from ${x.from} | ${x.link}\n  Words: "${x.evidence}"\n  Reason: ${x.reason}`), ``, `## Left as they were`, ``,
    ...rows.filter(x => !changed.includes(x)).sort((a, b) => a.no - b.no).map(x => `- No. ${x.no} | ${x.title} | ${x.now}${x.full ? " | full text read" : ""}${x.said ? " | model said " + x.said + ", not supported by quoted words" : ""} | ${x.reason}`), ``].join("\n"));
}
console.log(`Setting check: ${rows.length} read, ${withFull} with full text, ${changed.length} found, ${errors} errors, ${todo.length - rows.length} left. Tokens: ${usage.input} in, ${usage.output} out.`);
if (fatal) console.log(fatal);
