// OBORD citation fields.
//
// Runs after screening. A DOI that is not registered with Crossref reaches the screener with
// thinner citation data: author names as single strings, and often no volume or pages. This
// step:
//   1. applies the checked corrections in data/biblio.json,
//   2. for a newer record whose authors are all single strings, takes the names, volume, issue,
//      and pages from PubMed (through Europe PMC), DataCite, or OpenAlex, in that order,
//   3. compares the journal with the ISSN inside the DOI, where there is one, and
//   4. turns leftover codes such as &amp; in journal names into plain characters.
// A name is split only when it is a person's; group and organization names stay whole.
// What it could not settle is listed in data/biblio-report.md for the operator.
//
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { ORG, plain, splitName } from "./obord-names.mjs";

const P = f => new URL("../" + f, import.meta.url);
const UA = "OBORD-biblio/1.0 (https://obordregistry.org)";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(40000) });
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
      await sleep(2000 * (i + 1));
    } catch (e) { await sleep(2000 * (i + 1)); }
  }
  return undefined;
}
const doc = JSON.parse(readFileSync(P("data/screened.json"), "utf8"));
const fixes = existsSync(P("data/biblio.json")) ? JSON.parse(readFileSync(P("data/biblio.json"), "utf8")).records || {} : {};
const FIELDS = ["authors", "group", "journal", "volume", "issue", "pages"];
let applied = 0, cleaned = 0; const report = [];
for (const r of doc.records) {
  const j = plain(r.journal); if (r.journal && j !== r.journal) { r.journal = j; cleaned++; }
  const f = fixes[(r.doi || "").toLowerCase()];
  if (!f) continue;
  for (const k of FIELDS) if (k in f) r[k] = f[k];
  applied++;
}

const unsplit = r => (r.authors || []).length && r.authors.every(a => !a[1] && /\s/.test(a[0]) && !ORG.test(a[0]));
const todo = doc.records.filter(r => r.doi && !fixes[r.doi.toLowerCase()] && (r.screenedOn || "") > "2026-12-31" && unsplit(r));
for (const r of todo) {
  const e = await get("https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=" + encodeURIComponent(r.pmid ? `EXT_ID:${r.pmid} AND SRC:MED` : `DOI:"${r.doi}"`));
  const x = e?.resultList?.result?.[0], hit = x && (String(x.pmid || "") === String(r.pmid || "-") || (x.doi || "").toLowerCase() === r.doi.toLowerCase());
  const o = await get("https://api.openalex.org/works/doi:" + encodeURIComponent(r.doi)), b = o?.biblio || {};
  let authors = hit ? (x.authorList?.author || []).filter(a => a.lastName).map(a => [a.lastName, a.firstName || a.initials || ""]) : [], from = "PubMed";
  if (!authors.length) {
    const d = (await get("https://api.datacite.org/dois/" + encodeURIComponent(r.doi)))?.data?.attributes;
    authors = (d?.creators || []).map(a => a.familyName ? [a.familyName, a.givenName || ""] : splitName(a.name)); from = "DataCite";
  }
  if (!authors.length) { authors = r.authors.map(a => splitName(a[0])); from = "split from the full name; check the order"; }
  r.authors = authors;
  const ji = hit ? x.journalInfo || {} : {};
  if (!r.volume) r.volume = ji.volume || b.volume || "";
  if (!r.issue) r.issue = ji.issue || b.issue || "";
  if (!r.pages) r.pages = (hit && x.pageInfo) || (b.first_page ? b.first_page + (b.last_page && b.last_page !== b.first_page ? "-" + b.last_page : "") : "");
  let note = "";
  const issn = (r.doi.match(/issn\.?(\d{4}-\d{3}[\dx])/i) || [])[1], have = o?.primary_location?.source?.issn_l;
  if (issn && (have || "").toUpperCase() !== issn.toUpperCase()) {
    const s = await get("https://api.openalex.org/sources/issn:" + issn.toUpperCase());
    note = ` | The DOI carries ISSN ${issn.toUpperCase()}${s?.display_name ? ", which is " + s.display_name : ""}; the record says "${r.journal}". Check the journal.`;
  }
  report.push(`- No. ${r.no} | ${r.title} | https://doi.org/${r.doi}\n  Authors: ${r.authors.map(a => a.filter(Boolean).join(", ")).join("; ")} (${from})\n  Volume, issue, pages: ${[r.volume, r.issue, r.pages].map(v => v || "blank").join(", ")}${note}`);
}
writeFileSync(P("data/screened.json"), JSON.stringify(doc, null, 1) + "\n");
writeFileSync(P("data/biblio-report.md"), [`# OBORD citation fields`, ``, `- Checked corrections applied: ${applied}`, `- New records repaired this run: ${report.length}`, ``, ...report, ``].join("\n"));
console.log(`Citation fields: ${applied} corrections applied, ${cleaned} journal names cleaned, ${report.length} new records repaired.`);
