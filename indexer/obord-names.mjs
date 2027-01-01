// Author names, shared by the screener and the citation step. A person's name is split into
// surname and given names; group and organization names stay whole.

const CODES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
export const plain = t => String(t || "").replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (m, k) => CODES[k]).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/\s+/g, " ").trim();

export const ORG = /\b(group|team|consorti\w*|universit\w*|institut\w*|department|ministry|cent(er|re)|committee|council|agency|office|command|laborator\w*|corporation|association|society|network|study|collaborat\w*|panel|board|academ\w*|organi[sz]ation|administration|force|investigators|program(me)?|workgroup|college|digest|on behalf|inc|llc|ltd)\b/i;
const PARTICLE = new Set(["de", "da", "di", "del", "della", "der", "den", "van", "von", "la", "le", "el", "al", "bin", "ibn", "ben", "dos", "du", "ter", "ten"]);
export function splitName(raw) {
  const s = plain(raw).replace(/^(dr|prof|professor|mr|mrs|ms)\.?\s+/i, "").replace(/(?<=\p{L})\d+$/u, "").trim();
  if (!s || !/\s/.test(s) || ORG.test(s)) return [s, ""];
  const c = s.indexOf(",");
  if (c > 0) return [s.slice(0, c).trim(), s.slice(c + 1).trim()];
  const w = s.split(" "), last = w[w.length - 1];
  if (/^[A-Z]{1,3}$/.test(last) && w.length > 1 && !/^[A-Z]\.?$/.test(w[0])) return [w.slice(0, -1).join(" "), last];
  let i = w.length - 1;
  while (i > 1 && PARTICLE.has(w[i - 1].toLowerCase()) && w[i - 1] === w[i - 1].toLowerCase()) i--;
  return [w.slice(i).join(" "), w.slice(0, i).join(" ")];
}
