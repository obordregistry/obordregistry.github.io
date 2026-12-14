// OBORD indexer.
//
// Runs the OBORD search strategy against Europe PMC, PubMed, Crossref, and
// OpenAlex, merges what the four return, drops works already in the registry, sorts the
// rest into lanes, and adds new works to the screening queue in
// data/candidates.json for indexer/obord-screener.mjs to decide. It never edits
// data/records.json, which holds curator-appraised records. It also writes data/status.json for the site and
// data/index-report.md for people.
//
// Usage:
//   node indexer/obord-indexer.mjs              incremental run (from the last run, with a 14-day overlap)
//   node indexer/obord-indexer.mjs --since 1900-01-01   backfill from a date
//
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const UA = "OBORD-indexer/1.0 (https://obordregistry.org)";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = t => String(t || "").toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const strip = t => String(t || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const today = () => new Date().toISOString().slice(0, 10);

// ---- Search strategy (Section 3 of the research and architecture memo) ----
// The phrase lists follow the PubMed strategy used on cowac.org, so that "blast"
// counts only in phrases such as "blast overpressure" or "blast-induced", never
// alone. Preclinical work and preprints are kept here (OBORD labels them) rather
// than excluded as in the cowac.org PubMed search. Its leukemia exclusion is also
// dropped: phrase matching already keeps out the hematology sense of "blast".
const BLAST_PHRASES = ["blast overpressure", "blast over-pressure", "blast exposure", "blast exposures", "blast-exposed", "blast exposed",
  "blast-induced", "blast induced", "blast injury", "blast injuries", "primary blast", "blast-related", "blast related", "blast wave",
  "blast waves", "low-level blast", "low level blast", "repetitive blast", "repeated blast", "subconcussive blast",
  "overpressure exposure", "explosive breaching", "breacher", "breachers", "flash bang", "flashbang",
  "improvised explosive device", "improvised explosive devices", "VBIED", "explosively formed penetrator",
  "explosively formed projectile", "bombing", "bombings", "explosion injury", "explosion injuries", "explosion-related",
  "explosive injury", "explosive injuries", "blast gauge", "blast gauges"];
const OUTCOME_TERMS = ["brain", "neuro*", "traumatic brain", "TBI", "concussion*", "cognit*", "auditory", "hearing", "tinnitus", "vestibular",
  "ocular", "psychiatric", "PTSD", "military", "veteran*", "soldier*", "service member", "service members", "warfighter*", "combat",
  "police", "law enforcement", "occupational", "helmet*", "dosimet*", "biomarker*", "pulmonary", "lung*",
  "injur*", "trauma*", "casualt*", "survivor*", "worker*", "miner*"];
const NOT_TERMS = ["supernova*", "astrophys*"];
const ta = t => (/\s/.test(t) ? `TITLE_ABS:"${t}"` : `TITLE_ABS:${t}`);
// Named military exposure programs and instruments, searched on their own because their
// papers may not use the phrases above: the CONQUER and INVICTA studies, and B3 blast gauges.
const PROGRAM_TERMS = ["CONQUER", "INVICTA", "blast gauge", "blast gauges", "B3 blast gauge", "B3 gauge"];
const EUROPE_PMC_QUERY = `(((${BLAST_PHRASES.map(ta).join(" OR ")}) AND (${OUTCOME_TERMS.map(ta).join(" OR ")})) OR ((${PROGRAM_TERMS.map(ta).join(" OR ")}) AND (TITLE_ABS:blast OR TITLE_ABS:overpressure))) NOT (${NOT_TERMS.map(ta).join(" OR ")})`;
// PubMed is searched with the same phrase lists in [tiab] form (title, abstract, and
// author keywords), plus the exact cowac.org PubMed search, so that nothing that
// search finds is missed. Preclinical work and preprints are kept, as elsewhere.
const tiab = t => `"${t}"[tiab]`.replace(/^"([^\s"]+)"\[tiab\]$/, "$1[tiab]");
const PUBMED_QUERIES = [
  `(${PROGRAM_TERMS.map(tiab).join(" OR ")}) AND (blast[tiab] OR overpressure[tiab])`,
  `((${BLAST_PHRASES.map(tiab).join(" OR ")}) AND (${OUTCOME_TERMS.map(tiab).join(" OR ")}) NOT (${NOT_TERMS.map(tiab).join(" OR ")}))`,
  `(("blast overpressure"[tiab] OR "blast over-pressure"[tiab] OR "blast exposure"[tiab] OR "blast exposures"[tiab] OR "blast-exposed"[tiab] OR "blast exposed"[tiab] OR "blast-induced"[tiab] OR "blast induced"[tiab] OR "blast injury"[tiab] OR "blast injuries"[tiab] OR "primary blast"[tiab] OR "blast-related"[tiab] OR "blast related"[tiab] OR "blast wave"[tiab] OR "blast waves"[tiab] OR "low-level blast"[tiab] OR "low level blast"[tiab] OR "repetitive blast"[tiab] OR "repeated blast"[tiab] OR "subconcussive blast"[tiab]) AND (brain[tiab] OR neuro*[tiab] OR "traumatic brain"[tiab] OR TBI[tiab] OR concussion*[tiab] OR cognit*[tiab] OR auditory[tiab] OR hearing[tiab] OR tinnitus[tiab] OR vestibular[tiab] OR ocular[tiab] OR psychiatric[tiab] OR PTSD[tiab] OR military[tiab] OR veteran*[tiab] OR soldier*[tiab] OR "service member*"[tiab] OR warfighter*[tiab] OR combat[tiab]))`
];
const CROSSREF_TERMS = ["blast overpressure exposure", "low-level blast", "repeated blast exposure brain", "breacher blast", "blast overpressure hearing", "blast overpressure helmet", "blast-induced traumatic brain injury", "primary blast injury", "terrorist bombing injuries", "improvised explosive device injuries", "industrial explosion injuries", "blast gauge overpressure", "CONQUER blast overpressure", "INVICTA blast training"];
const OPENALEX_TERMS = ["blast overpressure", "low-level blast", "breachers", "blast exposure traumatic brain injury", "blast-induced traumatic brain injury", "primary blast injury", "bombing injuries", "improvised explosive device injuries", "blast gauge", "CONQUER blast overpressure", "INVICTA blast"];

// ---- Screening rules ----
const EXPOSURE = /\b(blast[- ]over-?pressure|blast[- ]exposures?|blast[- ]exposed|blast[- ]induced|blast[- ]injur(y|ies)|primary blast|blast[- ]related|blast[- ]waves?|low[- ]level blasts?|repe(titive|ated) blasts?|subconcussive blasts?|overpressure|breachers?|flash[- ]?bangs?|explosive breaching|improvised explosive devices?|VBIEDs?|explosively formed (penetrators?|projectiles?)|bombings?|explosion[- ](injur(y|ies)|related)|explosive injur(y|ies)|blast gauges?)\b/i;
const OUTCOME = /\b(brain|neuro\w*|tbi|concuss\w*|cognit\w*|hearing|tinnitus|auditory|vestibul\w*|balance|oculomotor|biomarker\w*|psychiatr\w*|ptsd|sleep|headache|mental health|symptom\w*|dosimet\w*|blast gauges?|helmet\w*|mitigat\w*|protective equipment|occupational|military|service members?|soldiers?|veterans?|police|law enforcement|warfighters?|mortar\w*|artillery|howitzer|weapons?|training|ocular|eyes?|combat|pulmonary|lungs?|injur(y|ies|ed)|trauma\w*|casualt\w*|survivors?|workers?|miners?)\b/i;
// Checked against the title only. Words common in clinical titles ("novel", "structural" MRI,
// "underwater" blast, "therapeutic window") and industrial gas and dust explosions are left out of this list,
// so the screener, not the title, decides those studies.
const OFF_TOPIC = /\b(concrete|reinforced|steel plates?|sandwich|composite panels?|structural (response|members?|engineering|elements?|damage|design|integrity|components?|behaviou?r)|buildings?|bridges?|tunnels?|rock fragmentation|blast furnaces?|furnaces?|slag|ships?|hull|glazing|glass windows?|masonry|abrasive blast\w*|sand ?blast\w*|shot ?blast\w*|grit blast\w*|blastocysts?|blast crisis|myeloblast\w*|lymphoblast\w*|osteoblast\w*|fibroblast\w*|neuroblast\w*|blastoma\w*|sequence alignment|dunes?|sediment\w*|basins?|reservoirs?|pore pressure|permian|drilling|wellbore|aquifers?|geolog\w*|tectonic\w*|hydrocarbon|data breach\w*|cyber\w*|passwords?|privacy|semiotic\w*|literary|supernova\w*|astrophys\w*|ironmaking|steelmaking|smelt\w*)\b/i;
// A title that names a human injury or body site is never set aside by OFF_TOPIC
// ("Bomb blast injuries to the ear: the London Bridge incident series").
const CLINICAL_TITLE = /\b(injur(y|ies|ed)|patients?|trauma\w*|wounds?|casualt\w*|victims?|survivors?|tympan\w*|ears?|eyes?|ocular|brain|hearing|lungs?|soldiers?|veterans?|service members?)\b/i;
const NEEDS_HUMAN_ANCHOR = /^(?!.*\b(blast|breachers?|flash[- ]?bangs?)\b).*\boverpressure\b/is; // "overpressure" alone is ambiguous
const HUMAN_ANCHOR = /\b(human|participants?|patients?|personnel|service members?|soldiers?|veterans?|military|police|officers?|workers?|operators?|instructors?|trainees?|cohort|occupational)\b/i;
const PRECLINICAL = /\b(rats?|mice|mouse|murine|rodents?|swine|porcine|pigs?|ferrets?|sheep|primates?|animal models?|in vitro|cell cultures?|organotypic|organoids?|zebrafish|cadavers?|post mortem human surrogates?|PMHS|finite element|in silico|computational model\w*)\b/i;

// ---- HTTP ----
async function getJSON(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(90000) });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url.replace(/([?&]api_key=)[^&]*/, "$1***").slice(0, 120));
      return await r.json();
    } catch (e) { if (i === 3) throw e; await sleep(2000 * (i + 1)); }
  }
}

// ---- Sources ----
async function europePMC(since, cap = 40) {
  const q = EUROPE_PMC_QUERY + ` AND FIRST_PDATE:[${since} TO 3000-12-31]`;
  let cursor = "*", out = [];
  for (let page = 0; page < cap; page++) {
    const url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=500&query=" +
      encodeURIComponent(q) + "&cursorMark=" + encodeURIComponent(cursor);
    const d = await getJSON(url);
    const items = d?.resultList?.result || [];
    for (const it of items) out.push({
      title: strip(it.title), year: +it.pubYear || null, date: it.firstPublicationDate || "",
      journal: it.journalInfo?.journal?.title || it.bookOrReportDetails?.publisher || "",
      authors: it.authorString || "", doi: (it.doi || "").toLowerCase(), pmid: it.pmid || "",
      abstract: strip(it.abstractText), preprint: it.source === "PPR" || (it.pubTypeList?.pubType || []).some(t => /preprint/i.test(t)),
      src: "Europe PMC"
    });
    if (!d?.nextCursorMark || d.nextCursorMark === cursor || items.length < 500) break;
    cursor = d.nextCursorMark; await sleep(300);
  }
  return out;
}

// PubMed through NCBI E-utilities. Date ranges holding more than 9,000 records are
// split, because E-utilities returns at most 10,000 records for one search.
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const NCBI = "&tool=obord-indexer&email=info%40obordregistry.org" + (process.env.NCBI_API_KEY ? "&api_key=" + encodeURIComponent(process.env.NCBI_API_KEY) : "");
async function getText(url, body) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { method: body ? "POST" : "GET", body, headers: { "User-Agent": UA, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) }, signal: AbortSignal.timeout(90000) });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url.slice(0, 80));
      return await r.text();
    } catch (e) { if (i === 3) throw e; await sleep(2000 * (i + 1)); }
  }
}
const xmlText = s => strip(String(s || "").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&"));
function parsePubmed(xml) {
  const out = [];
  for (const a of xml.split("<PubmedArticle>").slice(1)) {
    const g = re => (a.match(re) || [])[1] || "";
    const pmid = g(/<PMID[^>]*>(\d+)<\/PMID>/);
    const title = xmlText(g(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/) || g(/<BookTitle[^>]*>([\s\S]*?)<\/BookTitle>/)).replace(/\.$/, "");
    const abs = [...a.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map(m => xmlText(m[1])).join(" ");
    const year = +(g(/<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/) || g(/<MedlineDate>(\d{4})/)) || null;
    const doi = (g(/<ArticleId IdType="doi">([^<]+)<\/ArticleId>/) || g(/<ELocationID EIdType="doi"[^>]*>([^<]+)<\/ELocationID>/)).trim().toLowerCase();
    const authors = [...a.matchAll(/<Author[^>]*>[\s\S]*?<LastName>([^<]+)<\/LastName>[\s\S]*?(?:<Initials>([^<]+)<\/Initials>)?[\s\S]*?<\/Author>/g)].map(m => (m[1] + " " + (m[2] || "")).trim()).join(", ");
    const kw = [...a.matchAll(/<Keyword[^>]*>([\s\S]*?)<\/Keyword>/g)].map(m => xmlText(m[1])).join("; ");
    const types = [...a.matchAll(/<PublicationType[^>]*>([^<]+)<\/PublicationType>/g)].map(m => m[1]);
    const ed = a.match(/<PubMedPubDate PubStatus="(?:entrez|pubmed)">\s*<Year>(\d{4})<\/Year>\s*<Month>(\d+)<\/Month>\s*<Day>(\d+)<\/Day>/);
    if (!pmid || !title) continue;
    out.push({ title, year, date: ed ? [ed[1], ed[2].padStart(2, "0"), ed[3].padStart(2, "0")].join("-") : String(year || ""),
      journal: xmlText(g(/<Title>([\s\S]*?)<\/Title>/)), authors, doi, pmid, abstract: abs, kw,
      preprint: types.includes("Preprint"), src: "PubMed" });
  }
  return out;
}
async function pubmedIds(term, from, to) {
  const q = `(${term}) AND ("${from}"[edat] : "${to}"[edat])`;
  const t = await getText(EUTILS + "esearch.fcgi", "db=pubmed&retmode=json&retmax=9999&term=" + encodeURIComponent(q) + NCBI);
  const d = JSON.parse(t).esearchresult;
  const n = +d.count;
  if (n > 9000) {
    const a = new Date(from.replace(/\//g, "-")), b = new Date(to.replace(/\//g, "-"));
    if (b - a < 86400000 * 30) throw new Error("PubMed: more than 9,000 records within one month");
    const mid = new Date((+a + +b) / 2), f = x => x.toISOString().slice(0, 10).replace(/-/g, "/");
    const next = new Date(+mid + 86400000);
    await sleep(400);
    return [...await pubmedIds(term, from, f(mid)), ...await pubmedIds(term, f(next), to)];
  }
  return d.idlist;
}
async function pubmed(since) {
  const ids = new Set(), from = since.replace(/-/g, "/"), to = "3000/12/31";
  for (const term of PUBMED_QUERIES) { (await pubmedIds(term, from, to)).forEach(i => ids.add(i)); await sleep(400); }
  const list = [...ids], out = [];
  for (let i = 0; i < list.length; i += 200) {
    const xml = await getText(EUTILS + "efetch.fcgi", "db=pubmed&retmode=xml&id=" + list.slice(i, i + 200).join(",") + NCBI);
    out.push(...parsePubmed(xml)); await sleep(400);
  }
  return out;
}

async function crossref(since, capPerTerm = 5) {
  const out = [];
  for (const term of CROSSREF_TERMS) {
    let cursor = "*";
    for (let page = 0; page < capPerTerm; page++) {
      const url = "https://api.crossref.org/works?rows=200&select=DOI,title,author,container-title,issued,type,abstract" +
        `&filter=from-pub-date:${since},type:journal-article&query.bibliographic=${encodeURIComponent(term)}&cursor=${encodeURIComponent(cursor)}`;
      const d = await getJSON(url);
      const items = d?.message?.items || [];
      for (const it of items) {
        const p = it.issued?.["date-parts"]?.[0] || [];
        out.push({
          title: strip(it.title?.[0]), year: p[0] || null, date: p.length ? p.map(n => String(n).padStart(2, "0")).join("-") : "",
          journal: it["container-title"]?.[0] || "", authors: (it.author || []).map(a => a.family || a.name).filter(Boolean).join(", "),
          doi: (it.DOI || "").toLowerCase(), pmid: "", abstract: strip(it.abstract), preprint: false, src: "Crossref"
        });
      }
      if (!d?.message?.["next-cursor"] || items.length < 200) break;
      cursor = d.message["next-cursor"]; await sleep(300);
    }
  }
  return out;
}

async function openAlex(since, capPerTerm = 5) {
  const out = [];
  for (const term of OPENALEX_TERMS) {
    let cursor = "*";
    for (let page = 0; page < capPerTerm; page++) {
      const url = "https://api.openalex.org/works?per_page=200&filter=from_publication_date:" + since +
        ",title_and_abstract.search:" + encodeURIComponent(term) + "&cursor=" + encodeURIComponent(cursor) +
        (process.env.OPENALEX_API_KEY ? "&api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "");
      const d = await getJSON(url);
      for (const it of d?.results || []) {
        let abs = "";
        if (it.abstract_inverted_index) {
          const pos = []; for (const [w, ix] of Object.entries(it.abstract_inverted_index)) ix.forEach(i => (pos[i] = w));
          abs = pos.join(" ");
        }
        out.push({
          title: strip(it.display_name), year: it.publication_year || null, date: it.publication_date || "",
          journal: it.primary_location?.source?.display_name || "", authors: (it.authorships || []).map(a => a.author?.display_name).filter(Boolean).join(", "),
          doi: (it.doi || "").replace("https://doi.org/", "").toLowerCase(), pmid: (it.ids?.pmid || "").replace(/\D/g, ""),
          abstract: abs, preprint: it.type === "preprint", src: "OpenAlex"
        });
      }
      const next = d?.meta?.next_cursor;
      if (!next || (d?.results || []).length < 200) break;
      cursor = next; await sleep(300);
    }
  }
  return out;
}

// ---- Run ----
const args = process.argv.slice(2);
const records = JSON.parse(readFileSync(P("data/records.json"), "utf8"));
const queue = existsSync(P("data/candidates.json")) ? JSON.parse(readFileSync(P("data/candidates.json"), "utf8")) : { items: [] };
const prevStatus = existsSync(P("data/status.json")) ? JSON.parse(readFileSync(P("data/status.json"), "utf8")) : {};

let since = args.includes("--since") ? args[args.indexOf("--since") + 1] : null;
if (!since) {
  if (prevStatus.lastRun) { const d = new Date(prevStatus.lastRun); d.setDate(d.getDate() - 14); since = d.toISOString().slice(0, 10); }
  else since = "2000-01-01";
}

const fetched = {}, errors = {};
let all = [];
// OBORD_SOURCES (comma list) limits a run to named sources, for testing.
const ONLY = (process.env.OBORD_SOURCES || "").split(",").map(x => x.trim()).filter(Boolean);
for (const [name, fn] of [["Europe PMC", europePMC], ["PubMed", pubmed], ["Crossref", crossref], ["OpenAlex", openAlex]]) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  try { const r = await fn(since); fetched[name] = r.length; all.push(...r); }
  catch (e) { fetched[name] = 0; errors[name] = String(e.message || e); }
}

const keyOf = w => (w.doi ? "doi:" + w.doi : "t:" + norm(w.title));
const merged = new Map();
for (const w of all) {
  if (!w.title) continue;
  const k = keyOf(w), prev = merged.get(k);
  if (!prev) { merged.set(k, { ...w, sources: [w.src] }); continue; }
  if (!prev.sources.includes(w.src)) prev.sources.push(w.src);
  for (const f of ["abstract", "kw", "pmid", "journal", "authors", "date", "year"]) if (!prev[f] && w[f]) prev[f] = w[f];
  prev.preprint = prev.preprint || w.preprint;
}

const inRegistry = new Set();
for (const r of records.records) { if (r.doi) inRegistry.add("doi:" + r.doi.toLowerCase()); inRegistry.add("t:" + norm(r.title)); }
const overrides = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")) : { exclude: {} };
const inQueue = new Map(queue.items.map(i => [i.key, i]));
const titleInQueue = new Set(queue.items.map(i => "t:" + norm(i.title)));

const counts = { unique: merged.size, alreadyInRegistry: 0, alreadyQueued: 0, offTopic: 0, added: 0, addedHuman: 0, addedPreclinical: 0, addedUnclear: 0 };
const now = today();
for (const w of merged.values()) {
  const k = keyOf(w);
  if (inRegistry.has(k) || inRegistry.has("t:" + norm(w.title))) { counts.alreadyInRegistry++; continue; }
  if (inQueue.has(k) || titleInQueue.has("t:" + norm(w.title))) { counts.alreadyQueued++; const q = inQueue.get(k); if (q) q.lastSeen = now; continue; }
  // PubMed's [tiab] field also covers author keywords, so they count toward the match.
  const text = w.title + " " + w.abstract + " " + (w.kw || "");
  // OBORD's own dataset record on Zenodo is not a study.
  if (/^OBORD: Occupational Blast Overpressure Research Database/i.test(w.title || "")) { counts.offTopic++; continue; }
  if ((w.doi && overrides.exclude?.[w.doi]) || (OFF_TOPIC.test(w.title) && !CLINICAL_TITLE.test(w.title)) || !EXPOSURE.test(text) || !OUTCOME.test(text) || (NEEDS_HUMAN_ANCHOR.test(text) && !HUMAN_ANCHOR.test(text))) { counts.offTopic++; continue; }
  const lane = PRECLINICAL.test(text) ? "preclinical" : (w.abstract ? "human" : "unclassified");
  counts.added++; counts[lane === "human" ? "addedHuman" : lane === "preclinical" ? "addedPreclinical" : "addedUnclear"]++;
  queue.items.push({
    key: k, screening: "pending", lane, title: w.title, year: w.year, date: w.date, journal: w.journal, authors: w.authors,
    doi: w.doi, pmid: w.pmid, preprint: !!w.preprint, sources: w.sources, hasAbstract: !!w.abstract, firstSeen: now, lastSeen: now
  });
}

queue.items.sort((a, b) => String(b.date || b.year).localeCompare(String(a.date || a.year)));
queue.updated = now;
queue.note = "Screening queue. 'screening' is pending, included, excluded, or held. The screener (indexer/obord-screener.mjs) decides pending works and logs each reason. Included works go to data/screened.json; data/records.json holds curator-appraised records.";
writeFileSync(P("data/candidates.json"), JSON.stringify(queue, null, 1) + "\n");

const pending = queue.items.filter(i => i.screening === "pending").length;
const status = { lastRun: new Date().toISOString(), since, fetched, errors, counts, pending, records: records.records.length };
writeFileSync(P("data/status.json"), JSON.stringify(status, null, 1) + "\n");

const line = c => `- ${c.year ?? ""} | ${c.title} | ${c.journal || "venue not given"}${c.doi ? " | https://doi.org/" + c.doi : ""} | ${c.sources.join(", ")}${c.preprint ? " | preprint" : ""}`;
const added = queue.items.filter(i => i.firstSeen === now && i.screening === "pending");
const md = [
  `# OBORD indexing report`, ``, `Run ${status.lastRun}. Window: works published from ${since}.`, ``, `## Totals`, ``,
  ...Object.entries(fetched).map(([k, v]) => `- ${k}: ${v} returned${errors[k] ? " (error: " + errors[k] + ")" : ""}`),
  `- Unique after merging sources: ${counts.unique}`, `- Already in the registry: ${counts.alreadyInRegistry}`,
  `- Already in the screening queue: ${counts.alreadyQueued}`, `- Set aside as off topic: ${counts.offTopic}`,
  `- Added to the queue this run: ${counts.added} (human ${counts.addedHuman}, preclinical ${counts.addedPreclinical}, unclassified ${counts.addedUnclear})`,
  `- Pending screening in total: ${pending}`, ``,
  `## Added this run, human studies`, ``, ...added.filter(c => c.lane === "human").map(line), ``,
  `## Added this run, unclassified (no abstract)`, ``, ...added.filter(c => c.lane === "unclassified").map(line), ``,
  `## Added this run, preclinical`, ``, ...added.filter(c => c.lane === "preclinical").map(line), ``
].join("\n");
writeFileSync(P("data/index-report.md"), md + "\n");
console.log(md.split("## Added this run, human")[0]);
if (Object.keys(errors).length === 4) process.exit(1);
