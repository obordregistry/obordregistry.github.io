// OBORD government and NATO reports.
//
// 1. Completes and checks the report fields on records found by the automated search.
//    The screener sets the category, issuer, sponsor, types, and focus. Records held in
//    a report repository (DTIC, OSTI) or published by RAND or the National Academies are
//    always reports. A repository is never named as the issuer, and a sponsor is shown
//    only for a commissioned study. Curator corrections in data/overrides.json win.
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
  [/Defense Technical Information Center|\bDTIC\b/, "U.S. government reports", "Technical report", ""],
  [/\bOSTI\b|Office of Scientific and Technical Information/, "U.S. government reports", "Technical report", ""],
  [/Naval Medical Research/, "U.S. government reports", "Technical report", "Naval Medical Research Institute"],
  [/Medical Surveillance Monthly Report/i, "U.S. government reports", "Surveillance report", "Armed Forces Health Surveillance Division"],
  [/Department of Veterans Affairs/i, "U.S. government reports", "Evidence synthesis", "U.S. Department of Veterans Affairs"],
  [/RAND Corporation eBooks/, "U.S. government reports", "Technical report", "RAND Corporation"],
  [/National Academies Press/, "U.S. government reports", "Commissioned study", "National Academies of Sciences, Engineering, and Medicine"],
  [/Government Accountability Office|\bGAO\b/, "Reports to Congress", "GAO report", "U.S. Government Accountability Office"],
  [/Congressional Research Service/i, "Reports to Congress", "CRS report", "Congressional Research Service"],
  [/\bNATO\b|NATO Science and Technology Organization|\bAGARD\b|Research and Technology Organisation/, "NATO", "Technical report", "NATO"],
  [/Defence Research and Development Canada|\bDRDC\b/, "NATO member-country reports", "Technical report", "Defence Research and Development Canada"],
  [/Defence Science and Technology Laboratory|\bDstl\b|Ministry of Defence/, "NATO member-country reports", "Technical report", "UK Ministry of Defence"],
  [/\bTNO\b/, "NATO member-country reports", "Technical report", "TNO"],
  [/Norwegian Defence Research|\bFFI\b/, "NATO member-country reports", "Technical report", "Norwegian Defence Research Establishment (FFI)"],
  [/Swedish Defence Research|\bFOI\b/, "NATO member-country reports", "Technical report", "Swedish Defence Research Agency (FOI)"]
];
const DOI_PREFIX = { "10.21236": 0, "10.2172": 1, "10.17226": 6, "10.14339": 9 };

const REPOSITORY = /^10\.(21236|2172|17226)\/|^10\.7249\/(?!rhq)/;
const REPOSITORY_VENUE = /Defense Technical Information Center|\bDTIC\b|\bOSTI\b|Office of Scientific and Technical Information|RAND Corporation eBooks|National Academies Press/;
const NOT_ISSUER = /Defense Technical Information|\bDTIC\b|\bOSTI\b|Office of Scientific and Technical|PubMed|Europe PMC|Not stated/;
const overrides = read("data/overrides.json", {});
const curated = overrides.reports || {};

function venueHit(r) {
  const v = `${r.journal || ""} ${r.publisher || ""}`;
  let hit = VENUES.find(([re]) => re.test(v));
  if (!hit && r.doi) { const k = DOI_PREFIX[String(r.doi).split("/")[0]]; if (k != null) hit = VENUES[k]; }
  return hit;
}

function classify(r) {
  const before = JSON.stringify(r);
  // A work held in a government report repository (DTIC, OSTI) or published as a RAND or
  // National Academies study is a report whatever the screener judged.
  const repository = REPOSITORY.test(r.doi || "") || REPOSITORY_VENUE.test(`${r.journal || ""} ${r.publisher || ""}`);
  if (repository) r.report = true;
  if (r.report && !r.reportCategory) {
    const hit = venueHit(r);
    if (hit) {
      const [, category, type, issuer] = hit;
      r.reportCategory = category;
      if (!r.pubTypes || !r.pubTypes.length) r.pubTypes = [type];
      if (!r.issuer && issuer) r.issuer = issuer;
    }
  }
  if (r.reportCategory) {
    if (r.issuer && NOT_ISSUER.test(r.issuer)) delete r.issuer;
    if (/RAND Corporation eBooks/.test(r.journal || "")) r.issuer = "RAND Corporation";
    if (/National Academies Press/i.test(r.journal || "")) r.issuer = "National Academies of Sciences, Engineering, and Medicine";
    // A sponsor is shown only for a commissioned study.
    if (r.commissionedBy && !(r.pubTypes || []).includes("Commissioned study")) delete r.commissionedBy;
    if (!r.focus || !r.focus.length) {
      const f = [];
      if (r.stream === "Mitigation") f.push("Mitigation");
      if (r.category === "Exposure assessment and monitoring") f.push("Exposure monitoring");
      if (r.category === "Policy, official reports and surveillance") f.push("Policy");
      if (!f.length) f.push("Medical");
      r.focus = f;
    }
  }
  // Curator corrections in data/overrides.json ("reports", keyed by DOI or pmid:<PMID>) win.
  const fix = curated[(r.doi || "").toLowerCase()] || (r.pmid ? curated["pmid:" + r.pmid] : null);
  if (fix) for (const [k, v] of Object.entries(fix)) { if (k === "reason") continue; if (v === null || v === "") delete r[k]; else r[k] = v; }
  return JSON.stringify(r) !== before;
}

let sorted = 0;
for (const f of ["data/records.json", "data/screened.json"]) {
  const j = read(f, null); if (!j) continue;
  let n = 0; for (const r of j.records) if (classify(r)) n++;
  if (n) writeFileSync(P(f), JSON.stringify(j, null, 1) + "\n");
  sorted += n;
}
console.log(`Report records sorted or corrected: ${sorted}`);

if (!process.argv.includes("--no-url-check")) {
  const rep = read("data/reports.json", null);
  if (rep) {
    for (const r of rep.records) {
      if (!r.url) continue;
      let ok = false, blocked = false, why = "";
      const get = async ua => {
        try { return await fetch(r.url, { redirect: "follow", headers: { "User-Agent": ua, "Accept": "text/html,application/pdf,*/*" }, signal: AbortSignal.timeout(60000) }); }
        catch (e) { why = e.name === "TimeoutError" ? "timed out" : e.message; return null; }
      };
      let res = await get("OBORD indexer (https://obordregistry.org; info@obordregistry.org)");
      // Some sites (health.mil among them) answer a declared indexer with "not found", and
      // some (dva.gov.au among them) never answer it at all; the address is tried once more
      // as an ordinary browser before it counts as failed.
      if (!res || !res.ok) res = (await get("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")) || res;
      if (res) {
        ok = res.ok; why = String(res.status);
        // Some issuing sites (sto.nato.int among them) refuse all scripted requests. A refusal
        // says nothing about whether the report is still there, so it is not counted as a
        // failure; the curator checks those addresses by hand at the monthly review.
        blocked = [401, 403, 429].includes(res.status) || res.headers.get("cf-mitigated") === "challenge";
      } else if (why === "timed out") blocked = true; // a site that never answers the runner is treated as a refusal
      if (blocked) { r.urlAutoCheck = `refused by the site ${today} (${why}); checked by hand`; console.log(`No. ${r.no} could not be checked automatically (${why}); last checked by hand ${r.urlCheckedOn || "never"}`); continue; }
      delete r.urlAutoCheck;
      if (ok) { r.urlCheckedOn = today; r.urlFailures = 0; if (r.withdrawn) { delete r.withdrawn; console.log(`Restored No. ${r.no}`); } }
      else {
        // Failures count once per day, so two runs on the same day cannot withdraw a report.
        if (!(r.urlLastFailure || "").startsWith(today)) r.urlFailures = (r.urlFailures || 0) + 1;
        r.urlLastFailure = `${today} ${why}`;
        if (r.urlFailures >= 2 && !r.withdrawn) { r.withdrawn = true; console.log(`Withdrawn No. ${r.no}: ${why}`); }
      }
      console.log(`No. ${r.no} ${ok ? "opens" : "failed (" + why + ")"}: ${r.url}`);
    }
    writeFileSync(P("data/reports.json"), JSON.stringify(rep, null, 1) + "\n");
  }
}
