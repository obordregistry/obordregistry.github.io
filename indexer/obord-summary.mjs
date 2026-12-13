// OBORD summary.
//
// Writes data/summary.json: the catalog headings shown on obordregistry.org
// (studies indexed, high-level blast, low-level blast, mixed exposure, civilian,
// reports, preclinical) and the population counts, computed from data/records.json and
// data/screened.json the same way the site computes them. Other sites, such as
// cowac.org, can read this one small file to show OBORD's numbers.
//
// Usage: node indexer/obord-summary.mjs
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const read = (f, d) => (existsSync(P(f)) ? JSON.parse(readFileSync(P(f), "utf8")) : d);

const records = read("data/records.json", { records: [] });
const screened = read("data/screened.json", { records: [] });
const status = read("data/status.json", {});
const curatedReports = read("data/reports.json", { records: [] });
// Government and NATO reports are counted apart from the studies, as on reports.html.
const combined = [...records.records, ...(screened.records || [])];
const all = combined.filter(r => !r.reportCategory);
const human = all.filter(r => !r.preclinical);
const reportCount = [...combined.filter(r => r.reportCategory), ...(curatedReports.records || []).filter(r => !r.withdrawn)].filter(r => !r.preclinical).length;

// Same groups as EXPG and the population buttons in index.html.
const EXPG = {
  highLevel: ["High-level blast"],
  lowLevel: ["Repetitive low-level blast", "Occupational proxy"],
  mixed: ["High-level and low-level blast", "High-level blast and occupational proxy", "Blast exposure, multiple definitions"]
};
const n = f => human.filter(f).length;
const updated = [records.updated, screened.updated].filter(Boolean).sort().pop() || "";

const summary = {
  schema: "obord-summary/1",
  source: "OBORD, the Occupational Blast Overpressure Research Database",
  url: "https://obordregistry.org/",
  license: "CC BY 4.0",
  catalogUpdated: updated,
  lastChecked: status.lastRun ? String(status.lastRun).slice(0, 10) : "",
  studies: human.length,
  highLevel: n(r => EXPG.highLevel.includes(r.exposure)),
  lowLevel: n(r => EXPG.lowLevel.includes(r.exposure)),
  mixed: n(r => EXPG.mixed.includes(r.exposure)),
  civilian: n(r => r.setting === "Civilian occupational" || r.setting === "Civilian, non-occupational"),
  preclinical: all.length - human.length,
  reports: reportCount,
  military: n(r => r.setting === "Military"),
  militaryAndLawEnforcement: n(r => r.setting === "Military and law enforcement"),
  lawEnforcement: n(r => r.setting === "Law enforcement"),
  appraised: records.records.length,
  note: "Studies exclude government and NATO reports, which are counted under reports. Counts exclude preclinical studies except the preclinical count itself. Low-level blast includes occupational proxy studies."
};
writeFileSync(P("data/summary.json"), JSON.stringify(summary, null, 1) + "\n");
console.log(JSON.stringify(summary));
