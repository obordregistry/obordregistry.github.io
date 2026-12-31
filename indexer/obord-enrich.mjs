// OBORD enrichment: author keywords and methodology.
//
// Runs after the screener and fills two things on every record that lacks them:
//   keywords  the authors' own keywords, from PubMed (author-supplied lists only,
//             Owner="NOTNLM") for records with a PMID, then from the article's own
//             keyword list in PubMed Central, otherwise from Europe PMC by DOI.
//             Research-resource identifiers and publisher subject terms are left
//             out. No model is involved. A record with none keeps an empty list and
//             is looked up again on later runs for its first 120 days, because
//             journals often supply keywords after a work is first indexed.
//   approach  Quantitative, Qualitative, Mixed methods, Not applicable, or Not
//   timing    stated in abstract; and Longitudinal, Cross-sectional, Not applicable,
//             or Not stated in abstract. Reviews and modeling studies are set to Not
//             applicable by rule, and timing, which describes studies of people, is
//             Not applicable to animal, cell, laboratory, and field-measurement work.
//             With no abstract, timing is set only when the title names it. Every other record is read by Claude from its title
//             and abstract. No other tag is touched and no record is ever removed.
//
// Usage:
//   node indexer/obord-enrich.mjs                  fill whatever is missing
//   node indexer/obord-enrich.mjs --keywords-only  skip methodology (no API key needed)
//   node indexer/obord-enrich.mjs --redo-method    clear and re-read methodology, except curator corrections
//
// METHOD_MAX caps the number of records read by Claude in one run. Records are taken
// in a fixed shuffled order, so a small first run is a fair sample of the registry.
// Needs ANTHROPIC_API_KEY for methodology. Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const UA = "OBORD-enrich/1.0 (https://obordregistry.org)";
const MODEL = process.env.OBORD_MODEL || "claude-haiku-5-5";
const METHOD_MAX = process.env.METHOD_MAX ? +process.env.METHOD_MAX : 6000;
const CONCURRENCY = +(process.env.SCREEN_CONCURRENCY || 6);
const BUDGET_MS = +(process.env.ENRICH_BUDGET_MIN || 50) * 60000;
const STARTED = Date.now();
const RECHECK_DAYS = 120;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const unent = t => String(t || "").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ENT[k]);
const strip = t => unent(String(t || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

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
  return undefined; // could not be reached: never read as "no keywords"
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// ---- Data ----
const files = ["data/screened.json", "data/records.json"].filter(f => existsSync(P(f)));
const docs = files.map(f => JSON.parse(readFileSync(P(f), "utf8")));
const all = docs.flatMap(d => d.records);
const save = () => docs.forEach((d, i) => writeFileSync(P(files[i]), JSON.stringify(d, null, 1) + "\n"));
const overrides = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")).records || {} : {};
const fixed = r => (r.doi ? overrides[r.doi.toLowerCase()] : r.pmid ? overrides["pmid:" + r.pmid] : null) || {};

// ---- Author keywords ----
function tidy(list) {
  const seen = new Set(), out = [];
  for (let k of list) {
    k = strip(k).replace(/^[\s•;,.*]+|[\s;,.*]+$/g, "");
    if (!k || k.length > 90 || /^(key ?words?|null|n\/a)$|^RRID\b|Classification No/i.test(k)) continue;
    const id = k.toLowerCase(); if (seen.has(id)) continue;
    seen.add(id); out.push(k);
  }
  return out.slice(0, 20);
}
const ageDays = r => (Date.now() - Date.parse((r.screenedOn || "2000-01-01") + "T00:00:00Z")) / 86400000;
const needKw = all.filter(r => !("keywords" in fixed(r)) && (r.keywords === undefined || (!r.keywords.length && ageDays(r) < RECHECK_DAYS)));
let kwFound = 0, kwFailed = 0;
const setKw = (r, list) => { const k = tidy(list); if (k.length) kwFound++; r.keywords = k; };

for (const part of chunk(needKw.filter(r => r.pmid), 200)) {
  const xml = await get("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&tool=obord-indexer&email=info%40obordregistry.org&id=" + part.map(r => r.pmid).join(","), false);
  if (!xml) { kwFailed += part.length; continue; }
  const byId = new Map(), pmc = new Map();
  for (const art of xml.split(/<Pubmed(?:Book)?Article>/).slice(1)) {
    const id = art.match(/<PMID[^>]*>(\d+)<\/PMID>/)?.[1]; if (!id) continue;
    const kws = [...art.matchAll(/<KeywordList Owner="NOTNLM"[^>]*>([\s\S]*?)<\/KeywordList>/g)].flatMap(m => [...m[1].matchAll(/<Keyword [^>]*>([\s\S]*?)<\/Keyword>/g)].map(k => k[1]));
    byId.set(id, kws);
    const own = art.split("<PubmedData>")[1]?.match(/<ArticleIdList>([\s\S]*?)<\/ArticleIdList>/)?.[1].match(/IdType="pmc">PMC(\d+)/)?.[1];
    if (!kws.length && own) pmc.set(own, id);
  }
  for (const ids of chunk([...pmc.keys()], 40)) {
    const px = await get("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&retmode=xml&tool=obord-indexer&email=info%40obordregistry.org&id=" + ids.join(","), false);
    for (const art of (px || "").split(/<article(?=[ >])/).slice(1)) {
      const front = art.split("</front>")[0], pmid = front.match(/<article-id pub-id-type="pmid">(\d+)/)?.[1];
      if (!pmid || !byId.has(pmid)) continue;
      const groups = [...front.matchAll(/<kwd-group([^>]*)>([\s\S]*?)<\/kwd-group>/g)].filter(g => !/abbreviat|subject|organism|npg|research|highlight|heading|JEL|MeSH/i.test(g[1] + (g[2].match(/<title>([\s\S]*?)<\/title>/)?.[1] || "")));
      byId.set(pmid, groups.slice(0, 1).flatMap(g => [...g[2].matchAll(/<kwd(?: [^>]*)?>([\s\S]*?)<\/kwd>/g)].map(k => k[1])));
    }
    await sleep(400);
  }
  for (const r of part) { if (byId.has(String(r.pmid))) setKw(r, byId.get(String(r.pmid))); else kwFailed++; }
  await sleep(400);
}
for (const part of chunk(needKw.filter(r => !r.pmid && r.doi), 25)) {
  const d = await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=100&query=" + encodeURIComponent(part.map(r => `DOI:"${r.doi}"`).join(" OR ")));
  if (!d?.resultList) { kwFailed += part.length; continue; }
  const byDoi = new Map();
  for (const x of d.resultList.result) if (x.doi && x.keywordList?.keyword?.length) byDoi.set(x.doi.toLowerCase(), x.keywordList.keyword);
  for (const r of part) setKw(r, byDoi.get(r.doi.toLowerCase()) || []);
  await sleep(200);
}
for (const r of needKw) if (!r.pmid && !r.doi) r.keywords = r.keywords || [];
save();
const withKw = all.filter(r => r.keywords?.length).length;
console.log(`Author keywords: looked up ${needKw.length}, found for ${kwFound}, not reached ${kwFailed}. ${withKw} of ${all.length} records carry author keywords.`);

// ---- Methodology ----
if (process.argv.includes("--keywords-only")) process.exit(0);
const APPROACH = ["Quantitative", "Qualitative", "Mixed methods", "Not applicable", "Not stated in abstract"];
const TIMING = ["Longitudinal", "Cross-sectional", "Not applicable", "Not stated in abstract"];
const RULE_NA = new Set(["Narrative review", "Scoping review", "Systematic review or meta-analysis", "Modeling or simulation"]);

// Timing describes how people were followed, so it is not applied to bench, field-measurement, or preclinical work.
const TIMING_NA = new Set(["Animal study", "Laboratory or field test", "Field exposure measurement"]);
const NAMES_TIMING = /longitudinal|cross-?sectional|follow-?up|cohort|case-?control|prevalence|survey|prospective|pre-? ?and ?post/i;

if (process.argv.includes("--redo-method")) for (const r of all) { if (!("approach" in fixed(r))) delete r.approach; if (!("timing" in fixed(r))) delete r.timing; }
let byRule = 0;
for (const r of all) if (r.approach === undefined && RULE_NA.has(r.type)) { r.approach = "Not applicable"; r.timing = "Not applicable"; byRule++; }

// Animal, bench, and field-measurement work is never qualitative or mixed methods, whatever the model answers.
const BENCH = r => r.preclinical || TIMING_NA.has(r.type);
function settle(r) {
  if (BENCH(r) && ["Qualitative", "Mixed methods"].includes(r.approach) && !("approach" in fixed(r))) r.approach = "Quantitative";
  if ((r.approach === "Not applicable" || BENCH(r)) && r.timing !== undefined && !("timing" in fixed(r))) r.timing = "Not applicable";
}
all.forEach(settle);

const SYSTEM = `You label the research methodology of one blast-exposure study for OBORD, a public registry used by clinicians and researchers. You read the title and abstract and record two labels. Accuracy matters more than coverage: when the title and abstract do not establish a label, answer "Not stated in abstract" rather than guess.

APPROACH
- Quantitative: the study collects or analyzes numerical data. This includes cohort, case-control, cross-sectional, and registry studies, trials, surveys scored numerically, imaging, biomarker, audiometric, and physical measurement studies, laboratory and field tests, animal and cell experiments (including a paper that introduces an animal model and reports results from it), and case series that report counts, rates, or summary statistics for a group.
- Qualitative: the data are words or observations analyzed for meaning or themes, for example interviews, focus groups, open-ended responses, or ethnography, with no numerical analysis as a main component. A clinical report describing a few patients' injuries and care is never Qualitative; it is Not applicable.
- Mixed methods: the study deliberately combines a qualitative component (such as interviews or focus groups) with a quantitative one. Using several kinds of measurement is not mixed methods.
- Not applicable: reviews, guidelines, consensus statements, policy documents, commentaries, descriptions of a program, device, protocol, or method with no results, purely computational or theoretical models, and reports of one or a few individual patients.

TIMING
- Longitudinal: the same participants are measured at two or more points in time or followed over time. This includes prospective and retrospective cohorts with follow-up, before-and-after studies, trials with follow-up, and record studies that trace later outcomes in the same people.
- Cross-sectional: each participant contributes data from one point in time, or groups are compared at one time, including one-time surveys, prevalence studies, case-control comparisons, and retrospective descriptions of the injuries, treatment, or hospital course of a group of patients with no follow-up after discharge. Measuring people once, years after exposure, is cross-sectional.
- Not applicable: everything whose approach is Not applicable; laboratory, bench, field, and equipment tests; and animal and cell experiments.
- When the study is observational but the abstract does not show whether people were followed, answer "Not stated in abstract".`;
const TOOL = { name: "record_methodology", description: "Record the methodology labels for one study.", input_schema: { type: "object", properties: { approach: { type: "string", enum: APPROACH }, timing: { type: "string", enum: TIMING } }, required: ["approach", "timing"] } };

if (!process.env.ANTHROPIC_API_KEY) { save(); console.log(`Methodology: ${byRule} set by rule. ANTHROPIC_API_KEY is not set, so no abstracts were read.`); process.exit(0); }

// Fixed shuffle (Park-Miller seeded by record number).
const rank = no => { let s = (no * 48271 + 11) % 2147483647; for (let i = 0; i < 3; i++) s = (s * 48271) % 2147483647; return s; };
const todo = all.filter(r => r.approach === undefined).sort((a, b) => rank(a.no) - rank(b.no)).slice(0, METHOD_MAX);

async function abstracts(part) {
  const out = new Map();
  const q = part.filter(r => r.pmid || r.doi).map(r => r.pmid ? `(EXT_ID:${r.pmid} AND SRC:MED)` : `DOI:"${r.doi}"`).join(" OR ");
  const d = q && await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=100&query=" + encodeURIComponent(q));
  for (const x of d?.resultList?.result || []) { const a = strip(x.abstractText); if (!a) continue; if (x.pmid) out.set("p" + x.pmid, a); if (x.doi) out.set("d" + x.doi.toLowerCase(), a); }
  const key = process.env.OPENALEX_API_KEY ? "?api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "";
  for (const r of part) {
    let a = (r.pmid && out.get("p" + r.pmid)) || (r.doi && out.get("d" + r.doi.toLowerCase())) || "";
    if (!a && r.doi) {
      const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(r.doi) + key);
      if (o?.abstract_inverted_index) { const pos = []; for (const [w, ix] of Object.entries(o.abstract_inverted_index)) ix.forEach(i => (pos[i] = w)); a = pos.join(" ").trim(); }
      if (!a) { const c = await get("https://api.crossref.org/works/" + encodeURIComponent(r.doi)); a = strip(c?.message?.abstract); }
    }
    out.set(r, a);
  }
  return out;
}

const usage = { input: 0, output: 0 };
let fatal = "", done = 0, errors = 0;
async function label(r, abstract) {
  const body = { model: MODEL, max_tokens: 200, system: SYSTEM, tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name },
    messages: [{ role: "user", content: `Title: ${r.title}\nStudy type on record: ${r.type || "not recorded"}\n\nAbstract:\n${abstract || "(No abstract available.)"}` }] };
  for (let i = 0; i < 6; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
    if (res.status === 429 || res.status >= 500) { await sleep((+res.headers.get("retry-after") || 5 * (i + 1)) * 1000); continue; }
    const d = await res.json();
    if (!res.ok) { if (res.status < 500) fatal = "Claude API " + res.status + ": " + (d?.error?.message || "error"); throw new Error(fatal); }
    usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0;
    const x = (d.content || []).find(c => c.type === "tool_use")?.input;
    if (!x || !APPROACH.includes(x.approach) || !TIMING.includes(x.timing)) throw new Error("no usable label");
    r.approach = x.approach;
    r.timing = !abstract && !NAMES_TIMING.test(r.title) ? "Not stated in abstract" : x.timing;
    settle(r); done++;
    return;
  }
  throw new Error("rate limit");
}

let batches = chunk(todo, 24), bi = 0, sinceSave = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (bi < batches.length && !fatal && Date.now() - STARTED < BUDGET_MS) {
    const part = batches[bi++], abs = await abstracts(part);
    for (const r of part) {
      if (fatal) break;
      try { await label(r, abs.get(r)); } catch (e) { errors++; }
    }
    if (++sinceSave % 10 === 0) save();
  }
}));
save();
const tally = f => JSON.stringify(all.reduce((m, r) => (m[r[f] ?? "(pending)"] = (m[r[f] ?? "(pending)"] || 0) + 1, m), {}));
console.log(`Methodology: ${byRule} set by rule, ${done} read by ${MODEL}, ${errors} errors, ${all.filter(r => r.approach === undefined).length} left for the next run.`);
console.log("Approach " + tally("approach")); console.log("Timing " + tally("timing"));
console.log(`Tokens: ${usage.input} in, ${usage.output} out.`);
if (fatal) console.log(fatal);
