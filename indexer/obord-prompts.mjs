// OBORD AI instructions, in readable form.
//
// Writes data/ai-instructions.md from the scripts themselves: the model named in the
// code, the full instructions it is given, and the fixed vocabulary it may choose from.
// Generated on every indexing run, so the published copy always matches what is used,
// and archived on Zenodo with each quarterly release.
//
// Usage: node indexer/obord-prompts.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { WORDS, RULES } from "./obord-tagrules.mjs";
const P = f => new URL("../" + f, import.meta.url);
const read = f => readFileSync(P(f), "utf8").replace(/\r\n/g, "\n");
const grab = (src, re, what) => { const m = src.match(re); if (!m) throw new Error("obord-prompts: could not find " + what); return m[1]; };
const sys = (src, f) => grab(src, /const SYSTEM = `([\s\S]*?)`;/, "the instructions in " + f).replace("${WORDS}", () => WORDS).replace("${RULES}", () => RULES);
const lit = (src, re, what) => new Function("return " + grab(src, re, what))();

const scr = read("indexer/obord-screener.mjs"), enr = read("indexer/obord-enrich.mjs"), set = read("indexer/obord-setting.mjs"), chk = read("indexer/obord-tagcheck.mjs");
const model = grab(scr, /OBORD_MODEL \|\| "([^"]+)"/, "the model");
const V = lit(scr, /const V = (\{[\s\S]*?\n\});/, "the vocabulary");
const M = { approach: lit(enr, /const APPROACH = (\[.*?\]);/, "approach"), timing: lit(enr, /const TIMING = (\[.*?\]);/, "timing") };
const NAMES = { setting: "Setting", exposure: "Exposure", stream: "Evidence stream", category: "Topic", type: "Study type", organ: "Organ systems", cond: "Conditions", reportCategory: "Report category", pubType: "Report publication type", focus: "Report focus", approach: "Methodology, approach", timing: "Methodology, timing" };
const list = o => Object.entries(o).map(([k, v]) => `- **${NAMES[k] || k}:** ${v.join("; ")}`).join("\n");

const out = `# OBORD AI instructions

This file holds the system prompts OBORD gives to the AI language model that screens and tags its records, and the fixed vocabulary the model may choose from. It is generated from OBORD's code on every indexing run. The answer format, with a short description of each field, is in the source files named below. The model is ${model}, by Anthropic. It reads each work's title and abstract. For a human study whose setting they do not establish, it also reads the open-access full text, for that tag alone. Neither text is stored. How the instructions are used, and their limits, are described at https://obordregistry.org/methods.html.

Curator decisions in data/overrides.json (exclusions, corrections, and restorations, each with its reason) take precedence over anything the model returns.

## 1. Screening and tagging

Source: indexer/obord-screener.mjs

\`\`\`text
${sys(scr, "obord-screener.mjs")}
\`\`\`

## 2. Methodology labels

Source: indexer/obord-enrich.mjs. Reviews and modeling studies are set to Not applicable by rule and are not read by the model. Timing is set to Not applicable by rule for preclinical, laboratory, and field-measurement work.

\`\`\`text
${sys(enr, "obord-enrich.mjs")}
\`\`\`

## 3. Setting check

Source: indexer/obord-setting.mjs. Read once for each human study whose setting is missing or not specific after screening.

\`\`\`text
${sys(set, "obord-setting.mjs")}
\`\`\`

## 4. Tag check

Source: indexer/obord-tagcheck.mjs and indexer/obord-tagrules.mjs. A second reading of each record's tags. The model must quote the words that support each tag. Code then compares its answer with a word check of the title, author keywords, and abstract, and changes a tag only where the two agree. Other doubts are listed for the operator in data/tag-report.md.

\`\`\`text
${sys(chk, "obord-tagcheck.mjs")}
\`\`\`

## 5. Fixed vocabulary

The model can choose only from these values. Any other answer is discarded.

${list(V)}
${list(M)}
`;
writeFileSync(P("data/ai-instructions.md"), out);
console.log("wrote data/ai-instructions.md", out.length);
