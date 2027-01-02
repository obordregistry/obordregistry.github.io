// OBORD screener.
//
// Screens the pending works in data/candidates.json against the inclusion rules
// in Section 3 of the research and architecture memo. For each work it:
//   1. confirms the DOI resolves, or for a work with no DOI confirms its PubMed
//      ID (PMID) in Europe PMC's MEDLINE record (the verification gate in memo 1.4),
//   2. takes the bibliographic fields from Crossref, or from that MEDLINE record
//      when there is no DOI,
//   3. fetches the abstract from Europe PMC, OpenAlex, or Crossref (abstracts
//      are read for screening only and are never stored or published),
//   4. asks Claude to apply the PECO rules and assign tags from the fixed
//      vocabulary.
// Included works go to data/screened.json with status "screened", which the site
// shows as machine-screened. Every decision, with its reason, is logged on the
// queue item, and
// data/screening-report.md carries a random sample for human audit.
//
// Usage:
//   node indexer/obord-screener.mjs            screen up to SCREEN_MAX pending works (default 2500)
//   node indexer/obord-screener.mjs --mock     run the pipeline with a stand-in classifier (no API calls to Claude)
//   node indexer/obord-screener.mjs --rescreen organ|included|all|excluded|human|every|nodoi|reports|engineering|cte   return earlier decisions to the queue first ("excluded" = model exclusions and holds; "human" = included human records; "every" = all model decisions; "nodoi" = works held by rule for having no DOI or an unresolved DOI; "reports" = report records and records with a report-repository DOI)
//
// Needs ANTHROPIC_API_KEY unless --mock. OPENALEX_API_KEY is used if present.
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { RULES } from "./obord-tagrules.mjs";
import { ORG, splitName } from "./obord-names.mjs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const UA = "OBORD-screener/1.0 (https://obordregistry.org)";
const MODEL = process.env.OBORD_MODEL || "claude-haiku-5-5";
const MAX = +(process.env.SCREEN_MAX || 2500);
const CONCURRENCY = +(process.env.SCREEN_CONCURRENCY || 6);
const MOCK = process.argv.includes("--mock");
// Stop taking new works after this many minutes so results are always saved;
// whatever is left stays pending for the next run.
const BUDGET_MS = +(process.env.SCREEN_BUDGET_MIN || 170) * 60000;
const STARTED = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const strip = t => String(t || "").replace(/<[^>]+>/g, " ").replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", apos: "'" })[k]).replace(/\s+/g, " ").trim();
// Titles sometimes arrive with escaped formatting tags or doubly escaped characters.
const NAMED = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", ndash: "\u2013", mdash: "\u2014", nbsp: " " };
const cleanTitle = t => {
  let s = String(t || "");
  for (let i = 0; i < 3; i++) s = s.replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|apos|ndash|mdash|nbsp);/g, (m, k) => NAMED[k]);
  return s.replace(/<\/?(b|i|em|strong|sup|sub|p|span|scp|u|br|jats:[a-z]+|mml:[a-z]+)(\s[^>]*)?\/?>/gi, " ").replace(/\s+/g, " ").replace(/ ([.,;:!?])/g, "$1").trim();
};
const today = () => new Date().toISOString().slice(0, 10);

// ---- Controlled vocabulary (memo Sections 1 and 2) ----
const V = {
  setting: ["Military", "Law enforcement", "Military and law enforcement", "Civilian occupational", "Civilian, non-occupational", "Not setting-specific", "Not stated in abstract"],
  exposure: ["High-level blast", "Low-level blast", "High-level and low-level blast", "Occupational proxy", "High-level blast and occupational proxy", "Blast exposure, multiple definitions", "Not stated in abstract"],
  stream: ["Exposure and outcome", "Diagnostic accuracy", "Mitigation", "Epidemiology"],
  reportCategory: ["U.S. government reports", "Reports to Congress", "NATO", "NATO member-country reports", "Allied nation reports", "Not a government or NATO report"],
  pubType: ["Technical report", "Report to Congress", "Testimony", "GAO report", "CRS report", "Proceedings", "Guideline", "Evidence synthesis", "Surveillance report", "Commissioned study"],
  focus: ["Medical", "Mitigation", "Exposure monitoring", "Policy", "Research agenda"],
  category: ["Occupational blast and health outcomes", "Exposure assessment and monitoring", "Brain injury mechanisms", "Injury mechanisms, other organ systems", "Blast physics and mitigation engineering", "Policy, official reports and surveillance"],
  type: ["Prospective cohort", "Retrospective cohort", "Cross-sectional", "Case-control", "Randomized trial", "Field study, exposed and control", "Field study, repeated measures", "Field exposure measurement", "Validation study", "Laboratory or field test", "Modeling or simulation", "Animal study", "Case series or case report", "Systematic review or meta-analysis", "Scoping review", "Narrative review", "Secondary analysis", "Technical or surveillance report", "Other"],
  organ: ["Brain and nervous system", "Auditory", "Vestibular", "Visual and ocular", "Pulmonary", "Cardiovascular", "Abdominal and gastrointestinal", "Musculoskeletal and extremity", "Skin and burns", "Not stated in abstract"],
  cond: ["Traumatic brain injury", "Cognitive problems and memory loss", "Headache", "Tinnitus", "Hearing loss", "Sleep disturbance", "PTSD", "Adjustment disorder",
    "Depressive disorders", "Anxiety disorders", "Bipolar disorder", "Migraine", "Dizziness, vertigo, and balance", "Post-concussive syndrome", "Delirium and dementia", "Chronic traumatic encephalopathy and neurodegeneration", "Vision problems", "Syncope", "Fatigue", "Pain", "Peripheral nerve disorders", "Motor function problems", "Gastrointestinal problems"]
};

const SYSTEM = `You screen studies for OBORD, the Occupational Blast Overpressure Research Database, a public registry used by clinicians and researchers. You read one study's title and abstract and apply the registry's inclusion rules exactly. Accuracy matters more than coverage: when the abstract does not establish a point, say so rather than guess.

INCLUSION RULES (PECO)
Population: people exposed in the course of work in military, law-enforcement, or civilian occupational settings, including repeated occupational exposure; and civilians exposed to explosions, including victims of bombings and terrorist attacks, of explosive weapons in war, and of industrial or accidental explosions. Preclinical work (animal, cadaver or post-mortem human surrogate, cell or tissue, and computational models of head and body injury) is also included but must be flagged preclinical=true. Tests of protective equipment (helmets, helmet liners and pads, hearing protection, eyewear, body armor, vehicle seats and floors) and studies of blast exposure measurement (blast gauges and other body-worn sensors, and the pressure fields around weapons, in vehicles, and in training ranges to which people are exposed) are not preclinical, even when they use manikins, headforms, anthropomorphic test devices, surrogates, or computer models: flag them preclinical=false, use the Mitigation stream for protective equipment and the Exposure assessment and monitoring topic for measurement, and tag the setting the equipment or exposure serves (for example Military for combat helmets or weapons training). Studies from the CONQUER and INVICTA programs and studies using B3 blast gauges concern blast exposure of military personnel.
Exposure: blast overpressure and blast injury, whether a discrete high-level event (improvised explosive devices (IEDs), vehicle-borne IEDs (VBIEDs), explosively formed penetrators (EFPs), mines, bombs, rockets, artillery, or industrial and accidental explosions) or repetitive low-level exposure from weapons fire, explosive breaching, demolition, or training. High-level blast events are never excluded for being combat, attack, or accident events. Studies that use occupational assignment as a proxy for exposure are included and labeled as proxy studies.
Comparator: an unexposed or lower-exposed group, or the same people before and after exposure; mitigation studies may compare protected and unprotected conditions. Reviews and exposure-measurement studies need no comparator.
Outcome: traumatic brain injury, cognitive, auditory, vestibular, psychiatric, sleep, headache, or other conditions in the vocabulary; biomarker, imaging, neurocognitive, auditory, or vestibular measures; and blast injury to any other organ system, such as the eye, lungs, heart, abdomen, extremities, or skin. Studies that measure exposure itself (sensor dosimetry, blast gauges, overpressure measurement around weapons or breaching) are included under the exposure-assessment topic without an outcome. Engineering and test studies of protective equipment against blast overpressure are included under mitigation.

ADMIT: peer-reviewed primary studies of any design; systematic, scoping, and narrative reviews; preprints; government technical, surveillance, and conference reports.

EXCLUDE (decision "exclude"):
- Not about blast overpressure (for example "blast" in another sense, gas or dust explosions in industry without a health or exposure focus on people, structural or materials engineering with no link to human protection, oncology, cell biology terms).
- Studies of blast injury to marine animals (for example whales, porpoises, seals, sea turtles, or fish) as animals in their own right. Include one only when the title or abstract clearly relates its findings to human injury, as when zebrafish are used as a model of human brain injury.
- Editorials, commentary, letters without data, news, errata, and conference announcements.

HOW TO APPLY THE RULES:
- Preclinical studies never fail the population criterion. An animal, cadaver, cell, tissue, or computational injury-model study of blast overpressure with a biological or injury outcome is included with preclinical=true. A protective-equipment or exposure-measurement study is included with preclinical=false, as set out above.
- Reviews (narrative, scoping, systematic, meta-analyses) and clinical guidance on the effects of blast overpressure in military or other occupational groups are included. They need no comparator and need not report new data.
- Civilian victims of bombings, terrorist attacks, explosive weapons, or industrial or accidental explosions are included, adults and children alike; set setting to "Civilian, non-occupational". Civilians injured by explosions at work are "Civilian occupational".
- Civilians (setting "Civilian, non-occupational") are included only when they were physically exposed to the blast and the study measures a physical, neurological, auditory, vestibular, or visual outcome, a blast injury, or the treatment and outcome of a blast injury.
- Mental-health studies of survivors, witnesses, or responders of a bombing or explosion (for example PTSD, depression, anxiety, or posttraumatic growth) are excluded unless the study establishes physical blast exposure and measures it as the exposure. The psychological trauma of an attack is not blast overpressure exposure.
- For every population, exclude studies of care delivery, triage, logistics, transfusion or resuscitation protocols, hospital or system response, staffing, training, preparedness, public health planning, or media coverage, where blast is only the cause of injury and the study does not examine what blast did to the people exposed.
- Studies of people defined by their occupational blast exposure or blast-related injury (for example service members, veterans, breachers, or operators with blast-related TBI) meet the population and exposure criteria even when exposure was not measured directly; this includes treatment and rehabilitation studies in those groups.
- Engineering, materials, vehicle, and test studies are included only when they concern protecting people from blast overpressure (helmets, eyewear, body armor, hearing protection, occupant overpressure in vehicles or shelters). Structural, vessel, or materials work with no stated link to protecting people is excluded.
- Your decision must agree with your reason. If your reason says a required criterion is not met, the decision is "exclude"; if it says the criteria are met, the decision is "include".

HOLD (decision "hold"): use only when the title and abstract together cannot establish eligibility. When no abstract is available but the title by itself establishes blast exposure in an occupational, civilian, or preclinical setting and an in-scope outcome or protective purpose, include it and mark unstated tags "Not stated in abstract".

TAGGING (only for "include"):
- Choose each tag from the allowed values. Use "Not stated in abstract" when the abstract does not say.
- Exposure: blast from the person's own side during weapons fire, breaching, demolition, or training is "Low-level blast", for one exposure or many, whether the study measures people or the pressure around the weapon, vehicle, or charge. "High-level blast" is for explosions that strike people, such as IEDs, mines, incoming fire, attacks, and accidents.
- Topic: use "Brain injury mechanisms" only when the study examines the brain or nervous system. Use "Injury mechanisms, other organ systems" for how blast injures any other organ system, such as the eye, ear, lungs, heart, abdomen, or limbs.
- Organ systems: list every organ system the study examined. Use "Not stated in abstract" alone when the abstract does not say.
- Conditions: list a condition only if the study measured it as an outcome. A tag means the condition was measured, not that an effect was found. Do not tag conditions mentioned only as background. Leave the list empty when none was measured. One condition has a wider rule: tag "Chronic traumatic encephalopathy and neurodegeneration" when the study examines chronic traumatic encephalopathy, tau or other neurodegenerative pathology directly, or when the title or abstract interprets its findings in relation to CTE or neurodegeneration; a mention only as background does not count.
- report=true only for government technical, surveillance, or conference reports.

TAGGING RULES FROM THE DECEMBER 2026 AUDIT
${RULES}

REPORT FIELDS (only when report=true; these decide whether the work is listed on OBORD's Government and NATO reports page instead of with the studies):
- reportCategory: "U.S. government reports" for reports issued by a U.S. federal department, agency, laboratory, or military command, or commissioned by one (for example RAND or National Academies studies); "Reports to Congress" for GAO reports, Congressional Research Service reports, reports an agency submits to Congress, and testimony before a congressional committee; "NATO" for NATO Science and Technology Organization, AGARD, or other NATO body reports; "NATO member-country reports" for reports issued by the government or national defence research establishment of a NATO member country other than the United States; "Allied nation reports" for reports issued or commissioned by the government of an allied nation that is not a NATO member, such as Australia, New Zealand, Japan, or the Republic of Korea. Choose "Not a government or NATO report" for a journal article, including an article that summarises a meeting, workshop, or report, and for any work whose issuing body is not a government, NATO, or a body it commissioned.
- issuer: the organization that issued the report, as named in the title, venue, or abstract. Never name a repository or distributor (DTIC, OSTI, PubMed, Europe PMC) as the issuer. Leave it empty when the issuer is not named.
- commissionedBy: the government body that sponsored or requested the report, only when the title, venue, or abstract names it. Leave it empty otherwise. Never infer a sponsor.
- pubTypes: every type that applies. "Commissioned study" applies only to a study an outside organization produced for a government body.
- focus: every focus the report addresses: "Medical" (health effects, injury, diagnosis, treatment), "Mitigation" (protection, engineering controls, equipment), "Exposure monitoring" (measurement, sensors, dosimetry), "Policy" (guidance, standards, oversight, recommendations to decision makers), "Research agenda" (research gaps and priorities).
- The reason is one plain sentence a reviewer can check against the abstract.`;

const TOOL = {
  name: "record_screening",
  description: "Record the screening decision and tags for one study.",
  input_schema: {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["include", "exclude", "hold"] },
      reason: { type: "string", description: "One sentence explaining the decision, checkable against the abstract." },
      preclinical: { type: "boolean" },
      report: { type: "boolean" },
      setting: { type: "string", enum: V.setting },
      exposure: { type: "string", enum: V.exposure },
      stream: { type: "string", enum: V.stream },
      category: { type: "string", enum: V.category },
      type: { type: "string", enum: V.type },
      organs: { type: "array", items: { type: "string", enum: V.organ } },
      conditions: { type: "array", items: { type: "string", enum: V.cond } },
      reportCategory: { type: "string", enum: V.reportCategory },
      issuer: { type: "string" },
      commissionedBy: { type: "string" },
      pubTypes: { type: "array", items: { type: "string", enum: V.pubType } },
      focus: { type: "array", items: { type: "string", enum: V.focus } }
    },
    required: ["decision", "reason", "preclinical"]
  }
};

// ---- HTTP ----
async function get(url, json = true) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      if (!r.ok) return null;
      return json ? await r.json() : await r.text();
    } catch (e) { if (i === 3) return null; await sleep(2000 * (i + 1)); }
  }
  return null;
}

async function doiResolves(doi) {
  const d = await get("https://doi.org/api/handles/" + encodeURIComponent(doi));
  return !!(d && d.responseCode === 1);
}

// MEDLINE record from Europe PMC by PMID. Returns null if PubMed does not hold it,
// and undefined if Europe PMC could not be reached, so a timeout is never read as
// "not found".
async function medlineRecord(pmid) {
  const d = await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=1&query=" + encodeURIComponent(`EXT_ID:${pmid} AND SRC:MED`));
  if (!d || !d.resultList) return undefined;
  const r = d.resultList.result?.[0];
  return r && String(r.pmid) === String(pmid) ? r : null;
}
function bibFromMedline(c, m) {
  const ji = m.journalInfo || {};
  const people = (m.authorList?.author || []).filter(a => a.lastName).map(a => [a.lastName, a.firstName || a.initials || ""]);
  const group = (m.authorList?.author || []).find(a => !a.lastName && a.collectiveName)?.collectiveName || "";
  return {
    year: +m.pubYear || c.year || null, title: cleanTitle(strip(m.title).replace(/\.$/, "") || c.title), authors: people, group,
    journal: strip(ji.journal?.title) || c.journal || "", volume: ji.volume || "", issue: ji.issue || "", pages: m.pageInfo || "",
    doi: "", pmid: String(m.pmid), url: "https://pubmed.ncbi.nlm.nih.gov/" + m.pmid + "/"
  };
}

async function crossrefWork(doi) {
  const d = await get("https://api.crossref.org/works/" + encodeURIComponent(doi));
  return d?.message || null;
}

async function abstractFor(c, cr) {
  if (c.doi) {
    const e = await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=1&query=" + encodeURIComponent(`DOI:"${c.doi}"`));
    const a = strip(e?.resultList?.result?.[0]?.abstractText);
    if (a) return a;
    const key = process.env.OPENALEX_API_KEY ? "?api_key=" + encodeURIComponent(process.env.OPENALEX_API_KEY) : "";
    const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(c.doi) + key);
    if (o?.abstract_inverted_index) {
      const pos = []; for (const [w, ix] of Object.entries(o.abstract_inverted_index)) ix.forEach(i => (pos[i] = w));
      const s = pos.join(" ").trim(); if (s) return s;
    }
  }
  return strip(cr?.abstract) || "";
}

// ---- Bibliographic record from Crossref, falling back to the queue fields ----
function authorsFrom(cr, c) {
  if (cr?.author?.length) return cr.author.map(a => a.family ? [a.family, a.given || ""] : ORG.test(a.name || "") ? [a.name, ""] : splitName(a.name)).filter(a => a[0]);
  // Europe PMC style "Family AB, Family CD." or a plain comma list
  return String(c.authors || "").replace(/\.$/, "").split(/,\s*/).filter(Boolean).map(s => {
    const m = s.match(/^(.*\S)\s+([A-Z]{1,4})$/); return m ? [m[1], m[2]] : splitName(s);
  });
}
function bib(c, cr) {
  const p = cr?.issued?.["date-parts"]?.[0] || cr?.published?.["date-parts"]?.[0] || [];
  const groupAuthor = (cr?.author || []).find(a => !a.family && a.name && ORG.test(a.name));
  return {
    year: p[0] || c.year || null,
    title: cleanTitle(strip(cr?.title?.[0]) || c.title),
    authors: authorsFrom(cr, c).filter(a => !(groupAuthor && a[0] === groupAuthor.name)),
    group: groupAuthor ? groupAuthor.name : "",
    journal: strip(cr?.["container-title"]?.[0]) || c.journal || "",
    publisher: strip(cr?.publisher) || "",
    volume: cr?.volume || "", issue: cr?.issue || "", pages: cr?.page || cr?.["article-number"] || "",
    doi: c.doi, pmid: c.pmid || "", url: "https://doi.org/" + c.doi
  };
}

// ---- Classifier ----
async function classify(c, b, abstract) {
  if (MOCK) {
    const t = (b.title + " " + abstract).toLowerCase();
    const inc = /blast|overpressure|breach/.test(t);
    return { decision: inc ? "include" : "exclude", reason: "Mock classifier: keyword match only.", preclinical: c.lane === "preclinical", report: false,
      setting: "Not stated in abstract", exposure: "Not stated in abstract", stream: "Exposure and outcome", category: "Occupational blast and health outcomes", type: "Other", organs: ["Not stated in abstract"], conditions: [] };
  }
  const user = `Title: ${b.title}\nJournal or venue: ${b.journal || "not given"}\nPublisher: ${b.publisher || "not given"}\nDOI: ${b.doi || "none"}\nYear: ${b.year || "not given"}\nPublication note: ${c.preprint ? "preprint" : "not flagged as preprint"}\n\nAbstract:\n${abstract || "(No abstract available.)"}`;
  const body = {
    model: MODEL, max_tokens: 800, system: SYSTEM,
    tools: [TOOL], tool_choice: { type: "tool", name: "record_screening" },
    messages: [{ role: "user", content: user }]
  };
  for (let i = 0; i < 6; i++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body)
    });
    if (r.status === 429 || r.status === 529 || r.status >= 500) { await sleep((+r.headers.get("retry-after") || 5 * (i + 1)) * 1000); continue; }
    const d = await r.json();
    if (!r.ok) throw new Error("Claude API " + r.status + ": " + (d?.error?.message || "error"));
    usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0;
    const t = (d.content || []).find(x => x.type === "tool_use");
    if (!t) throw new Error("Claude returned no screening record");
    return t.input;
  }
  throw new Error("Claude API kept returning rate-limit or server errors");
}

// Keep tags inside the vocabulary whatever comes back.
function clean(x) {
  const pick = (k, v) => (V[k].includes(v) ? v : "");
  return topicForOrgans({
    decision: ["include", "exclude", "hold"].includes(x.decision) ? x.decision : "hold",
    reason: strip(x.reason).slice(0, 400),
    preclinical: !!x.preclinical, report: !!x.report,
    setting: pick("setting", x.setting), exposure: pick("exposure", x.exposure), stream: pick("stream", x.stream),
    category: pick("category", x.category), type: pick("type", x.type),
    organs: [...new Set((x.organs || []).filter(c => V.organ.includes(c)))],
    conditions: [...new Set((x.conditions || []).filter(c => V.cond.includes(c)))],
    reportCategory: x.report && V.reportCategory.includes(x.reportCategory) ? x.reportCategory : "",
    issuer: x.report ? strip(x.issuer).slice(0, 200) : "",
    commissionedBy: x.report ? strip(x.commissionedBy).slice(0, 200) : "",
    pubTypes: x.report ? [...new Set((x.pubTypes || []).filter(c => V.pubType.includes(c)))] : [],
    focus: x.report ? [...new Set((x.focus || []).filter(c => V.focus.includes(c)))] : []
  });
}

// "Brain injury mechanisms" is kept for work on the brain or nervous system. A study tagged
// only with other organ systems takes the matching topic, whatever the model answers.
function topicForOrgans(r) {
  const named = (r.organs || []).filter(o => o !== "Not stated in abstract");
  if (r.category === "Brain injury mechanisms" && named.length && !named.includes("Brain and nervous system")) r.category = "Injury mechanisms, other organ systems";
  return r;
}

// A report the model places in a category goes to reports.html; one it judges not to be
// a government or NATO report stays with the studies, and obord-reports.mjs leaves it there.
function reportFields(x) {
  if (!x.reportCategory) return {};
  if (x.reportCategory === "Not a government or NATO report") return { report: false, reportScreened: true };
  const f = { reportCategory: x.reportCategory, reportScreened: true };
  if (x.issuer) f.issuer = x.issuer;
  if (x.commissionedBy) f.commissionedBy = x.commissionedBy;
  if (x.pubTypes.length) f.pubTypes = x.pubTypes;
  if (x.focus.length) f.focus = x.focus;
  return f;
}

// ---- Run ----
const usage = { input: 0, output: 0 };
if (!MOCK && !process.env.ANTHROPIC_API_KEY) { console.log("ANTHROPIC_API_KEY is not set. Screening skipped."); process.exit(0); }

const records = JSON.parse(readFileSync(P("data/records.json"), "utf8"));
const queue = JSON.parse(readFileSync(P("data/candidates.json"), "utf8"));
const screened = existsSync(P("data/screened.json")) ? JSON.parse(readFileSync(P("data/screened.json"), "utf8"))
  : { schema: "obord-records/1", license: "CC BY 4.0", note: "", records: [] };

// Record numbers are never reused: screened.lastNo remembers the highest number issued.
const curatedReports = existsSync(P("data/reports.json")) ? JSON.parse(readFileSync(P("data/reports.json"), "utf8")).records : [];
let nextNo = Math.max(0, screened.lastNo || 0, ...records.records.map(r => r.no || 0), ...screened.records.map(r => r.no || 0), ...curatedReports.map(r => r.no || 0)) + 1;
const have = new Set([...records.records, ...screened.records, ...curatedReports].map(r => r.doi ? r.doi.toLowerCase() : (r.pmid ? "pmid:" + r.pmid : "")).filter(Boolean));
// Curator overrides (data/overrides.json) always win and are never re-screened.
const overrides = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")) : { exclude: {} };
let curatorRemoved = 0;
for (const i of queue.items) {
  const why = i.doi && overrides.exclude?.[i.doi.toLowerCase()];
  if (!why) continue;
  if (i.recordNo) { const k = screened.records.findIndex(r => r.no === i.recordNo); if (k >= 0) { screened.records.splice(k, 1); curatorRemoved++; } i.recordNo = undefined; }
  i.screening = "excluded"; i.screenedBy = "curator"; i.screenReason = why; i.screenedOn = i.screenedOn || today();
}
// Curator corrections ("records" in overrides.json) mark the work as the curator's, so
// no --rescreen mode returns it to the model; "include" restores a work the model
// excluded, provided its record is in data/screened.json. The corrected fields are
// written onto the record after screening, on every run.
const corrections = overrides.records || {};
// Keyed by lower-case DOI, or by "pmid:<PMID>" for a work without a DOI.
const correctionFor = w => (w.doi ? corrections[w.doi.toLowerCase()] : w.pmid ? corrections["pmid:" + w.pmid] : undefined);
for (const i of queue.items) {
  const fix = correctionFor(i);
  if (!fix) continue;
  const rec = i.recordNo ? screened.records.find(r => r.no === i.recordNo) : screened.records.find(r => i.doi ? (r.doi || "").toLowerCase() === i.doi.toLowerCase() : r.pmid === i.pmid);
  if (!rec) { if (fix.include) console.log(`Curator include for ${i.doi} has no record in data/screened.json; restore it by hand.`); continue; }
  i.recordNo = rec.no; i.screening = "included"; i.screenedBy = "curator"; i.screenReason = "Curator correction: " + fix.reason;
}

// --rescreen returns earlier model decisions to the queue: "organ" for exclusions
// that cited organ scope, "included" for model-included works (to refresh tags).
const RS = process.argv.includes("--rescreen") ? process.argv[process.argv.indexOf("--rescreen") + 1] : "";
const preclinicalNos = new Set(screened.records.filter(r => r.preclinical).map(r => r.no));
const ORGAN_REASON = /organ|lung|pulmon|thora|abdom|gastro|bowel|extremit|amput|limb|burn|skin|ocular|eye|retin|vision|cardi|heart|vascular|musculo|orthop/i;
if (RS) for (const i of queue.items) {
  const byModel = i.screenedBy && !["rules", "mock", "curator"].includes(i.screenedBy);
  if (!byModel) continue;
  if ((RS === "organ" || RS === "all") && i.screening === "excluded" && ORGAN_REASON.test(i.screenReason || "")) i.screening = "pending";
  if ((RS === "included" || RS === "all") && i.screening === "included" && i.recordNo) i.screening = "pending";
  if (RS === "every" && ["included", "excluded", "held"].includes(i.screening)) i.screening = "pending";
  if (RS === "excluded" && ["excluded", "held"].includes(i.screening)) i.screening = "pending";
  if (RS === "human" && i.screening === "included" && i.recordNo && !preclinicalNos.has(i.recordNo)) i.screening = "pending";
}
// "reports" returns every report record, and every record held in a report repository
// (DTIC, OSTI, RAND, National Academies, NATO STO DOIs), so the report fields are set.
const REPORT_DOI = /^10\.(21236|2172|7249|17226|14339)\//;
const reportNos = new Set(screened.records.filter(r => r.report || REPORT_DOI.test(r.doi || "")).map(r => r.no));
if (RS === "reports") for (const i of queue.items)
  if (i.screening === "included" && i.recordNo && reportNos.has(i.recordNo) && i.screenedBy !== "curator") i.screening = "pending";
// "cte" returns records whose titles or tags point to CTE or neurodegeneration, so the
// condition added in December 2026 is applied to them.
const CTE_TITLE = /chronic traumatic encephalopath|\bCTE\b|neurodegenerat|tauopath|\btau\b|astroglial scar|dementia|alzheimer/i;
const cteNos = new Set(screened.records.filter(r => CTE_TITLE.test(r.title || "") || (r.cond || []).includes("Delirium and dementia")).map(r => r.no));
if (RS === "cte") for (const i of queue.items)
  if (i.screening === "included" && i.recordNo && cteNos.has(i.recordNo) && i.screenedBy !== "curator") i.screening = "pending";
// "engineering" returns preclinical records that are protective-equipment or exposure-
// measurement studies rather than animal, cadaver, or cell work, so the revised rule
// moves them to the human-relevant index.
const ANIMAL_TITLE = /\b(rats?|mice|mouse|murine|rodents?|swine|pigs?|porcine|ferrets?|chinchillas?|sheep|primates?|rabbits?|dogs?|whales?|cadaver\w*|post-?mortem|cells?|in vitro|organotypic|tissue cultures?|zebrafish)\b/i;
const engineeringNos = new Set(screened.records.filter(r => r.preclinical && !r.reportCategory && r.type !== "Animal study" && !ANIMAL_TITLE.test(r.title || "") && (r.stream === "Mitigation" || r.category === "Exposure assessment and monitoring")).map(r => r.no));
if (RS === "engineering") for (const i of queue.items)
  if (i.screening === "included" && i.recordNo && engineeringNos.has(i.recordNo) && i.screenedBy !== "curator") i.screening = "pending";
if (RS === "nodoi") for (const i of queue.items)
  if (i.screening === "held" && i.screenedBy === "rules" && !overrides.exclude?.[(i.doi || "").toLowerCase()]) i.screening = "pending";
// Holds caused by a lookup that can fail for a moment (an unresolved DOI, a PMID
// not found) are retried on every run.
for (const i of queue.items)
  if (i.screening === "held" && i.screenedBy === "rules" && /^(DOI did not resolve|No DOI, and the PMID was not found)/.test(i.screenReason || "")) i.screening = "pending";
const todo = queue.items.filter(i => i.screening === "pending").slice(0, MAX);
const now = today();
const tally = { screened: 0, included: 0, includedPreclinical: 0, excluded: 0, held: 0, withdrawn: 0, noDoi: 0, doiUnresolved: 0, pmidUnresolved: 0, errors: 0 };
let fatal = "";

async function screenOne(c) {
  if (fatal) return;
  // A work with no DOI is verified by its PMID against the MEDLINE record. If that
  // record carries a DOI, the work goes through the DOI route instead.
  let med = null;
  if (!c.doi && c.pmid) {
    med = await medlineRecord(c.pmid);
    if (med === undefined) { tally.errors++; return; } // lookup failed; stays pending for the next run
    if (!med) { c.screening = "held"; c.screenReason = "No DOI, and the PMID was not found in PubMed at screening."; c.screenedOn = now; c.screenedBy = "rules"; tally.pmidUnresolved++; return; }
    if (med.doi) { c.doi = String(med.doi).toLowerCase(); med = null; }
  }
  if (!c.doi && !med) { c.screening = "held"; c.screenReason = "No DOI or PMID. The verification gate needs a DOI that resolves or a PMID that PubMed holds."; c.screenedOn = now; c.screenedBy = "rules"; tally.noDoi++; return; }
  const idKey = c.doi ? c.doi.toLowerCase() : "pmid:" + c.pmid;
  if (!c.recordNo && have.has(idKey)) { c.screening = "included"; c.screenReason = "Already in the registry."; c.screenedOn = now; c.screenedBy = "rules"; return; }
  if (c.doi && !(await doiResolves(c.doi))) { c.screening = "held"; c.screenReason = "DOI did not resolve at screening."; c.screenedOn = now; c.screenedBy = "rules"; tally.doiUnresolved++; return; }
  let b, abstract;
  if (med) { b = bibFromMedline(c, med); abstract = strip(med.abstractText); }
  else { const cr = await crossrefWork(c.doi); b = bib(c, cr); abstract = await abstractFor(c, cr); }
  let x;
  try { x = clean(await classify(c, b, abstract)); }
  catch (e) { tally.errors++; if (/Claude API 4\d\d/.test(e.message)) fatal = e.message; return; }
  tally.screened++;
  c.screenedOn = now; c.screenedBy = MOCK ? "mock" : MODEL; c.screenReason = x.reason; c.abstractSeen = !!abstract;
  const prev = c.recordNo ? screened.records.findIndex(r => r.no === c.recordNo) : -1;
  if (x.decision !== "include") {
    if (prev >= 0) { screened.records.splice(prev, 1); c.recordNo = undefined; tally.withdrawn++; }
    if (x.decision === "exclude") { c.screening = "excluded"; tally.excluded++; } else { c.screening = "held"; tally.held++; }
    return;
  }
  c.screening = "included"; tally.included++; if (x.preclinical) tally.includedPreclinical++;
  const rec = {
    no: prev >= 0 ? c.recordNo : nextNo++, ...b,
    setting: x.setting, exposure: x.exposure, stream: x.stream, category: x.category, type: x.type,
    population: "", finding: "", organs: x.organs, cond: x.conditions,
    preclinical: x.preclinical, preprint: !!c.preprint, report: x.report,
    ...(x.report ? reportFields(x) : {}),
    status: "screened", screenedBy: c.screenedBy, screenedOn: now, indexedFrom: (c.sources || []).join(", ")
  };
  // Author keywords and methodology are filled by obord-enrich.mjs; a re-screen keeps them.
  if (prev >= 0) for (const k of ["keywords", "approach", "timing"]) if (screened.records[prev][k] !== undefined) rec[k] = screened.records[prev][k];
  c.recordNo = rec.no;
  if (prev >= 0) screened.records[prev] = rec; else screened.records.push(rec);
  have.add(idKey);
}

// Run with limited concurrency.
let idx = 0, outOfTime = false;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (idx < todo.length && !fatal) {
    if (Date.now() - STARTED > BUDGET_MS) { outOfTime = true; break; }
    const c = todo[idx++]; await screenOne(c);
  }
}));

let corrected = 0;
for (const r of screened.records) {
  const fix = correctionFor(r);
  if (!fix) continue;
  const { include, reason, ...fields } = fix;
  Object.assign(r, fields); r.correctedBy = "curator"; corrected++;
}
if (corrected) console.log(`Curator corrections applied: ${corrected}`);

screened.updated = now;
screened.lastNo = Math.max(screened.lastNo || 0, nextNo - 1);
screened.note = "Machine-screened records. Bibliographic fields from Crossref, or from the PubMed (MEDLINE) record for works without a DOI. Tags assigned automatically from the title and abstract.";
screened.records.sort((a, b) => a.no - b.no);
writeFileSync(P("data/screened.json"), JSON.stringify(screened, null, 1) + "\n");
queue.updated = now;
writeFileSync(P("data/candidates.json"), JSON.stringify(queue, null, 1) + "\n");

// Status for the site
const statusPath = P("data/status.json");
const status = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {};
status.pending = queue.items.filter(i => i.screening === "pending").length;
status.held = queue.items.filter(i => i.screening === "held").length;
status.screened = screened.records.length;
status.lastScreen = { at: new Date().toISOString(), model: MOCK ? "mock" : MODEL, ...tally, tokens: usage, outOfTime: outOfTime || undefined, error: fatal || undefined };
writeFileSync(statusPath, JSON.stringify(status, null, 1) + "\n");

// Audit report with a random sample of this run's decisions
const thisRun = queue.items.filter(i => i.screenedOn === now && (i.screenedBy === MODEL || i.screenedBy === "mock"));
const sample = (arr, frac) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, Math.min(a.length, Math.max(5, Math.min(40, Math.ceil(a.length * frac))))); };
const L = i => `- ${i.year ?? ""} | ${i.title} | ${i.doi ? "https://doi.org/" + i.doi : "https://pubmed.ncbi.nlm.nih.gov/" + i.pmid + "/"}${i.recordNo ? " | record No. " + i.recordNo : ""}\n  Reason: ${i.screenReason}${i.abstractSeen ? "" : " (no abstract found)"}`;
const inc = thisRun.filter(i => i.screening === "included"), exc = thisRun.filter(i => i.screening === "excluded"), held = thisRun.filter(i => i.screening === "held");
const md = [
  `# OBORD screening report`, ``,
  `Run ${status.lastScreen.at}. Model: ${status.lastScreen.model}.`, ``,
  `## Totals`, ``,
  `- Screened by model this run: ${tally.screened}`,
  `- Included: ${tally.included} (preclinical ${tally.includedPreclinical})`,
  `- Withdrawn on re-screening: ${tally.withdrawn}`,
  `- Removed by curator override: ${curatorRemoved}`,
  `- Excluded: ${tally.excluded}`,
  `- Held for a person: ${tally.held + tally.noDoi + tally.doiUnresolved + tally.pmidUnresolved} (model hold ${tally.held}, no DOI or PMID ${tally.noDoi}, DOI did not resolve ${tally.doiUnresolved}, PMID not found ${tally.pmidUnresolved})`,
  `- Errors: ${tally.errors}${fatal ? " (run stopped: " + fatal + ")" : ""}`,
  ...(outOfTime ? [`- Time budget reached; the remaining works stay pending for the next run.`] : []),
  `- Still pending: ${status.pending}`,
  `- Tokens: ${usage.input} in, ${usage.output} out`, ``,
  `## Audit sample, included`, ``, `Check each against its abstract. Correct a record by editing data/screened.json or moving it to data/records.json.`, ``, ...sample(inc, 0.1).map(L), ``,
  `## Audit sample, excluded`, ``, ...sample(exc, 0.05).map(L), ``,
  `## Held this run (all)`, ``, ...held.map(L), ``
].join("\n");
writeFileSync(P("data/screening-report.md"), md + "\n");
console.log(md.split("## Audit sample")[0]);
