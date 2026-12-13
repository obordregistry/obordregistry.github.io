// OBORD duplicate and non-study cleanup.
//
// Runs after each screening run and applies two published rules to the
// machine-screened records in data/screened.json:
//
// 1. Documents that are not studies are removed: peer-review reports, decision
//    letters, and author responses (for example those registered through Publons).
//
// 2. Each study appears once. Records are treated as the same work when they share
//    a DOI or a PMID, or when they have the same title and the same first author,
//    were published no more than two years apart, and at least one of them is a
//    preprint, a repository or media copy, or a record known only by its PMID.
//    Two published versions with different DOIs are not merged on title alone,
//    because a title can be reused for a different paper (a second part, a later
//    report); such pairs are listed in the report for the curator. Government and
//    technical reports with different DOIs are never merged on title, because
//    agencies issue annual and final reports under one title. When copies are found, one
//    record is kept in this order of preference: a curator-appraised record; a
//    published version with a DOI; a published version known only by its PMID; a
//    preprint; a repository or media copy (Figshare, Zenodo, a video version).
//    Between equals, the record indexed first (lower number) is kept.
//
// 3. Curator exclusions in data/overrides.json are applied to the records too,
//    and pairs listed there under "notDuplicates" are never flagged again.
//
// A removed record's queue item is marked excluded with the reason, so the
// screener never takes it up again, and its record number is never reused.
// Each run writes data/dedupe-report.md.
//
// Usage: node indexer/obord-dedupe.mjs [--dry-run]
// Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const DRY = process.argv.includes("--dry-run");
const today = new Date().toISOString().slice(0, 10);

const records = JSON.parse(readFileSync(P("data/records.json"), "utf8"));
const screened = JSON.parse(readFileSync(P("data/screened.json"), "utf8"));
const queuePath = P("data/candidates.json");
const queue = existsSync(queuePath) ? JSON.parse(readFileSync(queuePath, "utf8")) : { items: [] };

const ent = t => String(t || "").replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" })[k]);
const norm = t => ent(t).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/<[^>]+>/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const family = r => norm((r.authors && r.authors[0] && r.authors[0][0]) || r.group || "");

// Rule 1: not a study
const PEER_REVIEW = r => /publons/i.test(r.journal || "") || /\/v\d+\/(review|decision|response|reply)\d*$/i.test(r.doi || "") ||
  /^(review for|decision letter for|author response for|reply to reviewers? for|reviewer comments? (on|for))\b/i.test(ent(r.title || "").trim());

// Preference order for rule 2 (higher is kept)
const COPY = r => /^10\.(6084|5281)\//.test(r.doi || "") || /^10\.3791\/\d+-v$/i.test(r.doi || "") || /\b(figshare|zenodo)\b/i.test(r.journal || "");
function rank(r) {
  if (r._curated) return 9;
  if (COPY(r)) return 0;
  if (r.preprint) return 1;
  if (!r.doi) return 2;
  return 3;
}
// Pairs the curator has confirmed are different works ("notDuplicates" in overrides.json).
const DISTINCT = new Set();
const REPORTISH = r => !!r.report || /^10\.(21236|2172)\//.test(r.doi || "");
const review = [];
const label = r => r._curated ? "curator-appraised record" : COPY(r) ? "repository or media copy" : r.preprint ? "preprint" : !r.doi ? "PubMed-only record" : "published version";

const all = [...records.records.map(r => ({ ...r, _curated: true })), ...screened.records];
const removed = new Map(); // no -> reason

const overrides = existsSync(P("data/overrides.json")) ? JSON.parse(readFileSync(P("data/overrides.json"), "utf8")) : { exclude: {} };
for (const pair of overrides.notDuplicates || []) DISTINCT.add(pair.map(x => x.toLowerCase()).sort().join(" "));
for (const r of all) {
  if (r._curated) continue;
  if (PEER_REVIEW(r)) removed.set(r.no, "Peer-review document, not a study.");
  else if (r.doi && overrides.exclude?.[r.doi.toLowerCase()]) removed.set(r.no, "Curator exclusion: " + overrides.exclude[r.doi.toLowerCase()]);
}

// Union-find over the remaining records
const live = all.filter(r => !removed.has(r.no));
const parent = new Map(live.map(r => [r.no, r.no]));
const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
const byKey = new Map();
const add = (k, r) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(r); };
for (const r of live) {
  if (r.doi) add("d:" + r.doi.toLowerCase(), r);
  if (r.pmid) add("p:" + r.pmid, r);
  const t = norm(r.title);
  if (t.length >= 20) add("t:" + t + "|" + family(r), r);
}
for (const [k, list] of byKey) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (k.startsWith("t:")) {
      if (Math.abs((a.year || 0) - (b.year || 0)) > 2) continue;
      if (REPORTISH(a) || REPORTISH(b)) continue;
      if (DISTINCT.has([a.doi, b.doi].map(x => (x || "").toLowerCase()).sort().join(" "))) continue;
      if (Math.min(rank(a), rank(b)) >= 3) { review.push([a, b]); continue; }
    }
    union(a.no, b.no);
  }
}
const groups = new Map();
for (const r of live) { const g = find(r.no); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
const merged = [];
for (const g of groups.values()) {
  if (g.length < 2) continue;
  if (g.filter(r => r._curated).length > 1) continue; // two curated records are left to the curator
  g.sort((a, b) => rank(b) - rank(a) || a.no - b.no);
  const keep = g[0];
  for (const r of g.slice(1)) {
    removed.set(r.no, `Duplicate of No. ${keep.no} (${label(r)}; the ${label(keep)} is kept).`);
    merged.push([keep, r]);
  }
}

// Apply
const before = screened.records.length;
const curatedReports = existsSync(P("data/reports.json")) ? JSON.parse(readFileSync(P("data/reports.json"), "utf8")).records : [];
const maxNo = Math.max(0, screened.lastNo || 0, ...all.map(r => r.no || 0), ...curatedReports.map(r => r.no || 0));
const gone = screened.records.filter(r => removed.has(r.no));
screened.records = screened.records.filter(r => !removed.has(r.no));
screened.lastNo = maxNo;
let queueMarked = 0;
for (const i of queue.items) {
  if (i.recordNo && removed.has(i.recordNo)) {
    i.screenReason = removed.get(i.recordNo); i.screening = "excluded"; i.screenedBy = "rules"; i.screenedOn = today;
    i.removedRecordNo = i.recordNo; i.recordNo = undefined; queueMarked++;
  }
}
const lines = [
  "# OBORD duplicate and non-study cleanup", "", `Run ${new Date().toISOString()}${DRY ? " (dry run, nothing written)" : ""}.`, "",
  `- Machine-screened records before: ${before}; after: ${screened.records.length}`,
  `- Peer-review documents removed: ${gone.filter(r => removed.get(r.no).startsWith("Peer-review")).length}`,
  `- Duplicates removed: ${merged.length}`, `- Queue items marked excluded: ${queueMarked}`, "",
  "## Removed", "",
  ...gone.map(r => `- No. ${r.no} | ${r.year ?? ""} | ${ent(r.title)} | ${r.doi ? "https://doi.org/" + r.doi : "PMID " + r.pmid}\n  ${removed.get(r.no)}`), "",
  "## Possible duplicates for the curator", "", "Two published versions with the same title and first author. They are left in place; add a curator exclusion in data/overrides.json for any that are copies.", "",
  ...review.filter(([a, b]) => !removed.has(a.no) && !removed.has(b.no)).map(([a, b]) => `- No. ${a.no} (${a.journal || "venue not given"}, ${a.year}, ${a.doi}) and No. ${b.no} (${b.journal || "venue not given"}, ${b.year}, ${b.doi}): ${ent(a.title)}`), ""
];
console.log(lines.slice(0, 9).join("\n"));
if (DRY) { console.log(lines.slice(9).join("\n")); process.exit(0); }
writeFileSync(P("data/screened.json"), JSON.stringify(screened, null, 1) + "\n");
writeFileSync(queuePath, JSON.stringify(queue, null, 1) + "\n");
writeFileSync(P("data/dedupe-report.md"), lines.join("\n") + "\n");
