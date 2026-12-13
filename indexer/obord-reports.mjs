// OBORD government and NATO reports.
//
// 1. Sorts report records found by the automated search into the categories on
//    reports.html. A record flagged as a report by the screener moves to the reports
//    page only when its venue or DOI shows an issuing government body, a national
//    defence research establishment, NATO, or a commissioned study (RAND, the National
//    Academies). Other report-flagged records, such as journal articles that summarise
//    a meeting, stay with the studies. Fields the screener or the curator already set
//    are left alone.
// 2. Checks the address of every curated report in data/reports.json. A report whose
//    address fails on two indexing runs in a row is withdrawn from the page until the
//    address opens again. A site that refuses scripted requests is not counted as a
//    failure; those addresses are checked by hand at the quarterly review.
//
// Usage: node indexer/obord-reports.mjs [--no-url-check]
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const read = (f, d) => (existsSync(P(f)) ? JSON.parse(readFileSync(P(f), "utf8")) : d);
const today = new Date().toISOString().slice(0, 10);

const VENUES = [
  [/Defense Technical Information Center|\bDTIC\b/i, "U.S. government reports", "Technical report", ""],
  [/OSTI|Office of Scientific and Technical Information/i, "U.S. government reports", "Technical report", ""],
  [/Naval Medical Research/i, "U.S. government reports", "Technical report", "Naval Medical Research Institute"],
  [/Medical Surveillance Monthly Report/i, "U.S. government reports", "Surveillance report", "Armed Forces Health Surveillance Division"],
  [/Department of Veterans Affairs/i, "U.S. government reports", "Evidence synthesis", "U.S. Department of Veterans Affairs"],
  [/RAND Corporation/i, "U.S. government reports", "Commissioned study", "RAND Corporation"],
  [/National Academies Press/i, "U.S. government reports", "Commissioned study", "National Academies of Sciences, Engineering, and Medicine"],
  [/Government Accountability Office|\bGAO\b/i, "Reports to Congress", "GAO report", "U.S. Government Accountability Office"],
  [/Congressional Research Service/i, "Reports to Congress", "CRS report", "Congressional Research Service"],
  [/\bNATO\b|Science and Technology Organization|AGARD|Research and Technology Organisation/i, "NATO", "Technical report", "NATO"],
  [/Defence Research and Development Canada|\bDRDC\b/i, "NATO member-country reports", "Technical report", "Defence Research and Development Canada"],
  [/Defence Science and Technology Laboratory|\bDstl\b|Ministry of Defence/i, "NATO member-country reports", "Technical report", "UK Ministry of Defence"],
  [/\bTNO\b/, "NATO member-country reports", "Technical report", "TNO"],
  [/Norwegian Defence Research|\bFFI\b/, "NATO member-country reports", "Technical report", "Norwegian Defence Research Establishment (FFI)"],
  [/Swedish Defence Research|\bFOI\b/, "NATO member-country reports", "Technical report", "Swedish Defence Research Agency (FOI)"]
];
const DOI_PREFIX = { "10.21236": 0, "10.2172": 1, "10.7249": 5, "10.17226": 6, "10.14339": 9 };

function classify(r) {
  if (!r.report || r.reportCategory) return false;
  const v = `${r.journal || ""} ${r.publisher || ""}`;
  let hit = VENUES.find(([re]) => re.test(v));
  if (!hit && r.doi) { const k = DOI_PREFIX[String(r.doi).split("/")[0]]; if (k != null) hit = VENUES[k]; }
  if (!hit) return false;
  const [, category, type, issuer] = hit;
  r.reportCategory = category;
  if (!r.pubTypes || !r.pubTypes.length) r.pubTypes = [type];
  if (!r.issuer && issuer) r.issuer = issuer;
  if (!r.focus || !r.focus.length) {
    const f = [];
    if (r.stream === "Mitigation") f.push("Mitigation");
    if (r.category === "Exposure assessment and monitoring") f.push("Exposure monitoring");
    if (r.category === "Policy, official reports and surveillance") f.push("Policy");
    if (!f.length) f.push("Medical");
    r.focus = f;
  }
  return true;
}

let sorted = 0;
for (const f of ["data/records.json", "data/screened.json"]) {
  const j = read(f, null); if (!j) continue;
  let n = 0; for (const r of j.records) if (classify(r)) n++;
  if (n) writeFileSync(P(f), JSON.stringify(j, null, 1) + "\n");
  sorted += n;
}
console.log(`Report records sorted into categories: ${sorted}`);

if (!process.argv.includes("--no-url-check")) {
  const rep = read("data/reports.json", null);
  if (rep) {
    for (const r of rep.records) {
      if (!r.url) continue;
      let ok = false, blocked = false, why = "";
      try {
        const res = await fetch(r.url, { redirect: "follow", headers: { "User-Agent": "OBORD indexer (https://obordregistry.org; info@obordregistry.org)" }, signal: AbortSignal.timeout(60000) });
        ok = res.ok; why = String(res.status);
        // Some issuing sites (sto.nato.int among them) refuse all scripted requests. A refusal
        // says nothing about whether the report is still there, so it is not counted as a
        // failure; the curator checks those addresses by hand at the quarterly review.
        blocked = [401, 403, 429].includes(res.status) || res.headers.get("cf-mitigated") === "challenge";
      } catch (e) { why = e.name === "TimeoutError" ? "timed out" : e.message; }
      if (blocked) { r.urlAutoCheck = `refused by the site ${today} (${why}); checked by hand`; console.log(`No. ${r.no} could not be checked automatically (${why}); last checked by hand ${r.urlCheckedOn || "never"}`); continue; }
      delete r.urlAutoCheck;
      if (ok) { r.urlCheckedOn = today; r.urlFailures = 0; if (r.withdrawn) { delete r.withdrawn; console.log(`Restored No. ${r.no}`); } }
      else {
        r.urlFailures = (r.urlFailures || 0) + 1; r.urlLastFailure = `${today} ${why}`;
        if (r.urlFailures >= 2 && !r.withdrawn) { r.withdrawn = true; console.log(`Withdrawn No. ${r.no}: ${why}`); }
      }
      console.log(`No. ${r.no} ${ok ? "opens" : "failed (" + why + ")"}: ${r.url}`);
    }
    writeFileSync(P("data/reports.json"), JSON.stringify(rep, null, 1) + "\n");
  }
}
