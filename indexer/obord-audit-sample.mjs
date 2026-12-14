// OBORD monthly audit sample.
//
// Draws a reproducible random sample of machine-screened study records for the
// operator's monthly review against the abstracts. The draw is seeded by the month
// (for example 2026-12), so the same month always gives the same sample. Human and
// preclinical records are drawn in proportion to their numbers in the registry.
// Records already reviewed in an earlier month are skipped.
//
// Usage: node indexer/obord-audit-sample.mjs [YYYY-MM] [size]
// Writes data/audit/YYYY-MM-sample.json. Needs Node 18 or later. No packages.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const P = f => new URL(f, ROOT);
const month = process.argv[2] || new Date().toISOString().slice(0, 7);
const size = parseInt(process.argv[3] || "30", 10);

const screened = JSON.parse(readFileSync(P("data/screened.json"), "utf8")).records;
const queue = JSON.parse(readFileSync(P("data/candidates.json"), "utf8")).items;
const reasonByNo = new Map(queue.filter(i => i.recordNo).map(i => [i.recordNo, i.screenReason || ""]));

if (!existsSync(P("data/audit/"))) mkdirSync(P("data/audit/"), { recursive: true });
const seen = new Set();
for (const f of readdirSync(P("data/audit/"))) {
  if (!/^\d{4}-\d{2}-sample\.json$/.test(f) || f.startsWith(month)) continue;
  for (const r of JSON.parse(readFileSync(P("data/audit/" + f), "utf8")).records) seen.add(r.no);
}

// Seeded generator (Park-Miller) from the month string.
let s = [...month].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
function draw(pool, n) {
  const a = pool.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n).sort((x, y) => x.no - y.no);
}

const pool = screened.filter(r => r.status === "screened" && !r.reportCategory && !seen.has(r.no));
const human = pool.filter(r => !r.preclinical), pcl = pool.filter(r => r.preclinical);
const nHuman = Math.round(size * human.length / pool.length);
const picked = [...draw(human, nHuman), ...draw(pcl, size - nHuman)];

const out = {
  month, size: picked.length, drawnFrom: { human: human.length, preclinical: pcl.length }, skippedAsReviewed: seen.size,
  records: picked.map(r => ({
    no: r.no, title: r.title, year: r.year, journal: r.journal,
    link: r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : (r.doi ? `https://doi.org/${r.doi}` : r.url || ""),
    preclinical: !!r.preclinical, setting: r.setting, exposure: r.exposure, stream: r.stream, topic: r.category,
    type: r.type, organs: (r.organs || []).join("; "), conditions: (r.cond || []).join("; "),
    screenerReason: reasonByNo.get(r.no) || ""
  }))
};
writeFileSync(P(`data/audit/${month}-sample.json`), JSON.stringify(out, null, 1) + "\n");
console.log(`Drew ${out.size} records for ${month}: ${nHuman} human, ${out.size - nHuman} preclinical, from ${pool.length} not yet reviewed.`);
