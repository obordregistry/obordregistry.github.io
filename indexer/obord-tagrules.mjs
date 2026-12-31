// OBORD tagging rules, shared by the screener and the tag check.
//
// Written from the December 2026 audit, in which most wrong tags named something the
// abstract did not say. RULES is the text given to the model. supportedTags() is the
// check made in code afterward: a condition, organ system, setting, or low-level or
// proxy exposure tag stands only when the words the model quotes are in the title,
// author keywords, or abstract and name that thing.

export const RULES = `Tag what the title, author keywords, and abstract say. Never tag what is likely, typical, or implied.
- Words: for each condition, organ system, setting, and exposure, copy the exact words, at most 12, that support it. A tag with no supporting words is removed.
- Conditions: tag a condition only when the text names it and the study measured it, treated it, reported it in its participants, used it to define its participants, or, for a review, covers it as a topic. General phrases such as neurobehavioral symptoms, neurological deficits, sequelae, mental health problems, or behavioral outcomes do not support any specific condition. Never list the usual companions of traumatic brain injury because brain injury is present.
- Add a condition the text names as an outcome, a diagnosis of the participants, or an author keyword, even when it is not the main subject. For example, a vestibular migraine diagnosis is tagged Migraine as well as Dizziness, vertigo, and balance.
- Traumatic brain injury needs words such as brain injury, TBI, concussion, or neurotrauma. Head injury, facial injury, skull fracture, or exposure to blast alone is not enough.
- Hearing loss needs hearing, deafness, or a hearing test. A perforated eardrum alone is an Auditory organ-system tag.
- Organ systems: tag "Brain and nervous system" only when the study examines the brain, spinal cord, nerves, cognition, or mental health. Fractures of the spine or skull and wounds of the head or face are "Musculoskeletal and extremity" or "Skin and burns".
- Setting: each group needs its own words. "Military and law enforcement" requires both groups to be named; military breachers or service members alone are "Military". For animal, laboratory, and modeling work, tag the group the study says it is meant to inform, or "Not setting-specific" when it names none.
- Exposure: "Low-level blast" needs words that say so: low-level, low-intensity, subconcussive, or subclinical blast, or blast from the person's own weapons fire, breaching, demolition, or training. Mild brain injury is not low-level blast, and repeated blast is not low-level unless the text says so.
- Exposure: "High-level and low-level blast" needs separate words for each. Combat blast injury or blast-related brain injury alone is "High-level blast".
- Exposure: people injured or killed by an explosion had "High-level blast", even when the abstract does not use that term. Animal, laboratory, and modeling studies of blast injury are "High-level blast" unless the authors call the exposure low-level, low-intensity, subconcussive, or subclinical.
- Exposure: "Occupational proxy" is only for studies that assign exposure from a job, occupational specialty, or unit in place of measuring it or asking about it. A patient's occupation is not a proxy.
- Group: a study of human patients, volunteers, or donated tissue from people who were exposed in life is human, including post-mortem case series. Cadavers or donated bodies exposed to blast in a laboratory are preclinical.
- Study type: use the design the abstract describes. Work done only by computer is "Modeling or simulation".`;

const N = t => String(t || "").normalize("NFKD").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
const flat = t => N(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const COND = {
  "Traumatic brain injury": /brain[- ]injur|TBI|concuss|neuro-?trauma|brain[- ]trauma|closed head injur|penetrating (head|cranio)|craniocerebral|brain (damage|contusion|lesion)|shell ?shock/i,
  "Cognitive problems and memory loss": /cognit|memor|attention|executive|neuropsych|processing speed|concentrat|learning|reaction time|intellect|\bANAM\b|maze|object recognition/i,
  "Headache": /headache|migrain|cephalalg/i,
  "Tinnitus": /tinnitus/i,
  "Hearing loss": /hearing|deaf|threshold shift|audiomet|audiolog|\bABR\b|otoacoustic|auditory|cochlea/i,
  "Sleep disturbance": /sleep|insomnia|apn(o)?ea|nightmare/i,
  "PTSD": /PTSD|post-? ?traumatic[- ]stress|\bPTSS?\b/i,
  "Adjustment disorder": /adjustment/i,
  "Depressive disorders": /depress|\bmood\b|\bPHQ/i,
  "Anxiety disorders": /anxi|panic|\bGAD\b/i,
  "Bipolar disorder": /bipolar/i,
  "Migraine": /migrain/i,
  "Dizziness, vertigo, and balance": /dizz|vertig|balanc|vestib|postur|gait|equilib|rot[ao]-?rod|canal dehiscence/i,
  "Post-concussive syndrome": /concussi\w* (syndrome|symptom|disorder|complaint)|post-?concuss|\bPCS\b|\bPPCS\b|neurobehaviou?ral symptom inventory|\bNSI\b|Rivermead|persist\w* (post-?concuss|symptoms)/i,
  "Delirium and dementia": /delirium|dementia|alzheimer/i,
  "Chronic traumatic encephalopathy and neurodegeneration": /\bCTE\b|traumatic encephalopath|\btau\b|tauopath|p-?tau|neuro-?degenerat|amyloid|alzheimer|dementia|parkinson|synuclein|TDP-?43|neurofibrill|lewy|astroglial scar/i,
  "Vision problems": /vis(ion|ual)|ocul|\beyes?\b|ophthal|retin|cornea|optic|blind|photophob|saccad|accommodat|convergence|globe/i,
  "Syncope": /syncop|faint/i,
  "Fatigue": /fatigu|tired|exhaust/i
};
const ORGAN = {
  "Brain and nervous system": /brain|cereb|neur(o|al)|nerv(e|ous)|concuss|TBI|cognit|intracran|\bCNS\b|spinal cord|cortex|cortical|hippocamp|white matter|mental|psych|PTSD|stress disorder|headache|encephal|axon|glia|synap|memory|tau|\bEEG\b|sleep|depress|anxi/i,
  "Auditory": /hear|audi|\bears?\b|tympan|tinnit|cochlea|oto|otitis|acoustic|threshold shift|eardrum|ossic/i,
  "Vestibular": /vestib|vertig|dizz|balanc|semicircular|canal|postur|otolith/i,
  "Visual and ocular": /vis(ion|ual)|ocul|\beyes?\b|ophthal|retin|cornea|optic|orbit|blind|globe/i,
  "Pulmonary": /lung|pulmon|respirat|thora|chest|airway|bronch|alveol|pneumo|breath/i,
  "Cardiovascular": /cardi|heart|vascul|arter|h(a)?emodynam|blood pressure|aort|arrhythm|troponin|venous|thromb/i,
  "Abdominal and gastrointestinal": /abdom|gastro|bowel|intestin|liver|hepat|splen|spleen|colon|visceral|gut\b|kidney|renal|laparot|mesent|stomach|perine|genit|urolog|pelvi/i,
  "Musculoskeletal and extremity": /muscul|bone|fractur|extremit|limb|amput|orthop|spin(e|al)|ossif|\blegs?\b|f(oo|ee)t\b|hand|ankle|tibi|femur|femor|pelvi|joint|vertebra|lumbar|calcane|maxillo|facial|face|mandib|osteo|\barms?\b|finger|knee|heel|muscle|neck|cervical|jaw|skelet|skull/i,
  "Skin and burns": /burn|skin|derm|cutane|wound|soft[- ]tissue|lacerat|scar|graft|tattoo/i
};
const MIL = /militar|soldier|service[- ]?(members?|m[ae]n|women|personnel)|servicemember|veteran|warfight|warfare|\bwars?\b|combat|\barm(y|ed forces)|navy|naval|marines?\b|troops|battle|deploy|air force|ranger|special (operations|forces)|mortar|artiller|grenadier|weapon|howitzer|defen[cs]e|\bOEF\b|\bOIF\b|\bIEDs?\b|gunner|sniper|recoilless|helmet|body armou?r/i;
const LAW = /police|law[- ]enforcement|\bSWAT\b|bomb (disposal|squad|technician)|\bEOD\b|officers?\b|ordnance disposal/i;
const SETTING = {
  "Military": t => MIL.test(t), "Law enforcement": t => LAW.test(t), "Military and law enforcement": t => MIL.test(t) && LAW.test(t),
  "Civilian occupational": t => /worker|occupation|industr|\bmin(e|er|ers|ing)\b|quarr|factory|plant\b|employee|at work|workplace|labou?rer|technician|mechanic|demolition|construct|welder|firefight/i.test(t),
  "Civilian, non-occupational": t => /civilian|terror|bomb|bystander|firework|firecracker|resident|refugee|child|p(a)?ediatr|passenger|attack|public|domestic|household|victim|survivor|accident|explosion|landmine/i.test(t)
};
const LOW = /low[- ]?(er)?[- ]?(level|intensity|magnitude|pressure)|sub-?concuss|sub-?clinical|\bLLB|breach|muzzle|mortar|artiller|howitzer|recoil|shoulder[- ](fired|launched|mounted)|gun ?fire|gunner|\bguns?\b|rifle|cannon|weapons?|firing|shoot|sniper|small arms|training|demolition|grenade (throw|launch)|instructor|occupational|own/i;
const PROXY = /occupation|\bMOS\b|specialt|\bjobs?\b|career|military (role|branch|unit)|units?\b|duties|high[- ]risk/i;

// text: what the model was given. words: the words it quoted for this tag.
export const quoted = (text, words) => { const w = flat(words); return w.length > 2 && (" " + flat(text) + " ").includes(" " + w + " "); };
export const namesCondition = (c, words) => !!COND[c] && COND[c].test(N(words));
export const namesOrgan = (o, words) => !!ORGAN[o] && ORGAN[o].test(N(words));
export const namesSetting = (s, words) => !!SETTING[s] && SETTING[s](N(words));
export const namesExposure = (e, words) => (!/low-level/i.test(e) || LOW.test(N(words))) && (!/proxy/i.test(e) || PROXY.test(N(words)));

// tags: [{ name, words }]. Returns the names that stand and those removed.
export function supportedTags(kind, tags, text) {
  const names = kind === "condition" ? namesCondition : namesOrgan, kept = [], removed = [];
  for (const t of tags || []) { if (!t?.name || t.name === "Not stated in abstract") continue; (quoted(text, t.words) && names(t.name, t.words) ? kept : removed).push(t.name); }
  return { kept: [...new Set(kept)], removed: [...new Set(removed)].filter(x => !kept.includes(x)) };
}
