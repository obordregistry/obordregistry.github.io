// OBORD tagging rules, shared by the screener and the tag check.
//
// Written from the December 2026 audit, in which most wrong tags named something the
// abstract did not say. RULES is the text given to the model in both. WORDS, used by the
// tag check alone, asks for the supporting words, and mergeTags() decides in code which
// changes those words justify.

export const WORDS = `- Words: for each condition, organ system, setting, and exposure, copy the exact words, at most 12, that support it. A tag with no supporting words is removed. Separate two passages with a semicolon.`;
export const RULES = `Tag what the title, author keywords, and abstract say. Never tag what is likely, typical, or implied.
- Conditions: tag a condition only when the text names it and the study measured it, treated it, reported it in its participants, used it to define its participants, or, for a review, covers it as a topic. General phrases such as neurobehavioral symptoms, neurological deficits, sequelae, mental health problems, or behavioral outcomes do not support any specific condition. Never list the usual companions of traumatic brain injury because brain injury is present.
- Add a condition the text names as an outcome, a diagnosis of the participants, or an author keyword, even when it is not the main subject. For example, a vestibular migraine diagnosis is tagged Migraine as well as Dizziness, vertigo, and balance.
- Traumatic brain injury needs words such as brain injury, TBI, concussion, or neurotrauma. Head injury, facial injury, skull fracture, or exposure to blast alone is not enough.
- Hearing loss needs hearing, deafness, or a hearing test. A perforated eardrum alone is an Auditory organ-system tag.
- Pain is pain other than headache, including pain-related behavior in animals. Headache alone is Headache.
- Peripheral nerve disorders are injury or disease of nerves outside the brain and spinal cord, such as nerve injury, neuropathy, neuralgia, and plexus or nerve-root injury. Optic nerve injury is Vision problems.
- Motor function problems are weakness, paralysis, or slowed, impaired, or uncoordinated movement from injury to the brain, spinal cord, or nerves, including motor tests in animals. Walking ability after limb loss or fracture, and balance alone, do not count.
- Gastrointestinal problems are changes in how the gut works: gut permeability, microbiome changes, bowel dysfunction, and digestive symptoms. Perforation, bleeding, and other wounds of the abdomen are the organ system tag alone. Nausea or vomiting with dizziness, migraine, or concussion does not count.
- Organ systems: tag "Brain and nervous system" only when the study examines the brain, spinal cord, nerves, cognition, or mental health. Fractures of the spine or skull and wounds of the head or face are "Musculoskeletal and extremity" or "Skin and burns".
- Setting: each group needs its own words. "Military and law enforcement" requires both groups to be named; military breachers or service members alone are "Military". Firefighters, rescue workers, and emergency medical crews exposed on the job are "Civilian occupational"; police and bomb disposal teams outside the military are "Law enforcement". Guidance written for responders does not make them the people exposed. For animal, laboratory, and modeling work, tag the group the study says it is meant to inform, or "Not setting-specific" when it names none.
- Exposure: "Low-level blast" needs words that say so: low-level, low-intensity, subconcussive, or subclinical blast, or blast from the person's own weapons fire, breaching, demolition, or training. Mild brain injury is not low-level blast, and repeated blast is not low-level unless the text says so.
- Exposure: "High-level and low-level blast" needs separate words for each. Combat blast injury or blast-related brain injury alone is "High-level blast".
- Exposure: people injured or killed by an explosion had "High-level blast", even when the abstract does not use that term. Acoustic trauma or noise from the person's own weapons is not a high-level blast.
- Exposure: "Occupational proxy" is only for studies that assign exposure from a job, occupational specialty, or unit in place of measuring it or asking about it. A patient's occupation is not a proxy.
- Group: a study of human patients, volunteers, or donated tissue from people who were exposed in life is human, including post-mortem case series. Cadavers or donated bodies exposed to blast in a laboratory are preclinical.
- Study type: use the design the abstract describes. Work done only by computer is "Modeling or simulation".`;

const N = t => String(t || "").normalize("NFKD").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
const flat = t => N(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const COND = {
  "Traumatic brain injury": /brain[- ]injur|TBI|concuss|neuro-?trauma|brain[- ]trauma|closed head injur|penetrating (head|cranio)|craniocerebral|brain (damage|contusion|lesion)|shell ?shock|neurosurg|craniotom|craniectom|intracerebral|brainstem/i,
  "Cognitive problems and memory loss": /cognit|memor|attention|executive|neuropsych|processing speed|concentrat|learning|reaction time|intellect|\bANAM\b|maze|object recognition/i,
  "Headache": /headache|migrain|cephalalg/i,
  "Tinnitus": /tinnitus|ringing/i,
  "Hearing loss": /hearing|deaf|threshold shift|audiomet|audiolog|\bABR\b|otoacoustic|auditory|cochlea|acoustic trauma/i,
  "Sleep disturbance": /sleep|insomnia|apn(o)?ea|nightmare/i,
  "PTSD": /PTSD|post-? ?traumatic[- ]stress|\bPTSS?\b/i,
  "Adjustment disorder": /(adjustment|adaptation) (disorder|reaction)/i,
  "Depressive disorders": /depress|\bmood\b|\bPHQ/i,
  "Anxiety disorders": /anxi|panic|\bGAD\b/i,
  "Bipolar disorder": /bipolar/i,
  "Migraine": /migrain/i,
  "Dizziness, vertigo, and balance": /dizz|vertig|\b(im)?balance|balancing|vestib|postur|\bgait|equilib|rot[ao]-?rod|canal dehiscence/i,
  "Post-concussive syndrome": /concussi\w* (syndrome|symptom|disorder|complaint)|post-?concuss|\bPCS\b|\bPPCS\b|neurobehaviou?ral symptom inventory|\bNSI\b|Rivermead|symptom checklist|persist\w* (post-?concuss|symptoms)/i,
  "Delirium and dementia": /delirium|dementia|alzheimer/i,
  "Chronic traumatic encephalopathy and neurodegeneration": /\bCTE\b|traumatic encephalopath|\btau\b|tauopath|p-?tau|neuro-?degenerat|amyloid|alzheimer|dementia|parkinson|synuclein|TDP-?43|neurofibrill|lewy|astroglial scar/i,
  "Vision problems": /\bvis(ion|ual)|\bocul|(intra|peri|extra|oto|naso)ocul|\beyes?\b|ophthal|retin|cornea|optic|blind|photophob|saccad|accommodat|convergence|globe|seeing|sensitivity to light|light sensitivity|blurr/i,
  "Syncope": /syncop|faint/i,
  "Fatigue": /fatigu|tired|exhaust/i,
  "Pain": /\bpain(ful)?\b|nocicept|allodyn|hyperalges|(mechanical|thermal|tactile|pain) hypersensitiv|neuralgia|otalgia|arthralg|myalg/i,
  "Peripheral nerve disorders": /peripheral nerv|(?<!optic |cochlear |auditory |oculomotor )nerve (injur|pals|damage|lesion|deficit|repair|graft|compress|transect|allograft)|(?<!optic |auditory |cochlear |-related )neuropath(y|ies)\b|neuralgia|paresthetica|radiculopath|plexopath|plexus|(ulnar|median|radial|sciatic|facial|tibial|peroneal|auriculotemporal|hypoglossal|cutaneous|cranial) nerve|neuroma\b|schwannoma|denervat/i,
  "Motor function problems": /(?<!ocular )\b(neuro|vestibulo|senso|sensori)?motor (function|deficit|impair|dysfunction|slow|coordinat|incoordinat|perform|control|skill|symptom|recover|behavio|abnormal|disabilit|weakness|speed|outcome|and sensory)|movement disorder|parkinsonism|tremor|ataxia|paralys|paralyz|pares(is|es)\b|plegi|weakness|foot drop|dexterity|grip strength|finger tapping|pegboard|dystonia|bradykines|spastic|beam walk|rot[ao]-?rod/i,
  "Gastrointestinal problems": /leaky gut|microbio(me|ta)|microbial abundance|dysbiosis|zonulin|(intestinal|gut|bowel|blood)[- ](hyper)?(permeab|barrier)|bacterial translocation|gut-derived|irritable bowel|diarrh|constipat|dyspepsia|reflux|upset stomach|bowel (dysfunction|symptom|disorder|disease|habit)|colitis|abdominal pain|dysphagia|visceral hypersens|(digestive|gastrointestinal) (symptom|disorder|disease|problem|complaint|dysfunction|motility)/i,
};
const ORGAN = {
  "Brain and nervous system": /brain|cereb|neur(o|al)|nerv(e|ous)|concuss|TBI|cognit|intracran|\bCNS\b|spinal cord|cortex|cortical|hippocamp|white matter|mental|psych|PTSD|stress disorder|headache|encephal|axon|glia|synap|memory|\btau(\b|opath)|\bEEG\b|sleep|depress|anxi/i,
  "Auditory": /hearing|\bhear\b|deaf|\baural|\baudi|\bears?\b|tympan|tinnit|cochlea|\boto|otitis|acoustic|threshold shift|eardrum|ossic|sound[- ]induced/i,
  "Vestibular": /vestib|vertig|dizz|\b(im)?balance|semicircular|canal dehisc|postur|otolith/i,
  "Visual and ocular": /\bvis(ion|ual)|\bocul|(intra|peri|extra)ocul|\beyes?\b|ophthal|retin|cornea|optic|orbit|blind|globe/i,
  "Pulmonary": /lung|pulmon|respirat|thora|chest|airway|bronch|alveol|pneumo|breath|inhal|emphysema/i,
  "Cardiovascular": /cardi|heart|vascul|\barter|\bendarter|h(a)?emodynam|blood pressure|aort|arrhythm|troponin|venous|thromb/i,
  "Abdominal and gastrointestinal": /abdom|\bG\.?-?I\.? tract|esophag|digestive|colorect|hollow (organ|visc)|penile|penis|scrot|testic|groin|gastro|bowel|intestin|\bliver\b|hepat|splen|spleen|\bcolon(ic)?\b|visceral|gut\b|kidney|\brenal|laparot|mesent|stomach|perine|genit|urolog|pelvi/i,
  "Musculoskeletal and extremity": /muscul|soft[- ]tissue|\bhips?\b|bone|fractur|extremit|limb|amput|orthop|spin(e|al)|ossif|\blegs?\b|f(oo|ee)t\b|\bhands?\b|ankle|tibi|femur|femor|pelvi|joint|vertebra|lumbar|calcane|maxillo|facial|\bface\b|mandib|osteo|\barms?\b|finger|knee|\bheel|muscle|neck|cervical|jaw|skelet|skull|prosthe/i,
  "Skin and burns": /\bburn|thermal injur|skin|derm|cutane|wound|soft[- ]tissue|lacerat|\bscar(s|ring|red)?\b|graft|tattoo/i
};
const MIL = /militar|soldier|service[- ]?(members?|m[ae]n|women|personnel)|servicemember|veteran|warfight|warfare|\bwars?\b|combat|\barm(y|ed forces)|navy|naval|marines?\b|troops|battle|deploy|air force|ranger|special (operations|forces)|mortar|artiller|grenadier|weapon|howitzer|defen[cs]e|\bOEF\b|\bOIF\b|\bIEDs?\b|gunner|sniper|recoilless|helmet|body armou?r/i;
const LAW = /police|law[- ]enforcement|\bSWAT\b|bomb (disposal|squad|technician)|\bEOD\b|officers?\b|ordnance disposal/i;
const SETTING = {
  "Military": t => MIL.test(t), "Law enforcement": t => LAW.test(t), "Military and law enforcement": t => MIL.test(t) && LAW.test(t),
  "Civilian occupational": t => /worker|occupation|industr|\bmin(e|er|ers|ing)\b|quarr|factory|plant\b|employee|at work|workplace|labou?rer|technician|mechanic|demolition|construct|welder|firefight|firem[ae]n|rescue (work|team|person)|paramedic|first responder|ambulance|emergency medical/i.test(t),
  "Civilian, non-occupational": t => /civilian|terror|bomb|bystander|firework|firecracker|resident|refugee|child|p(a)?ediatr|passenger|attack|public|domestic|household|victim|survivor|accident|explosion|landmine/i.test(t)
};
const LOW = /low[- ]?(er)?[- ]?(level|intensity|magnitude|pressure)|sub-?concuss|sub-?clinical|\bLLB|breach|muzzle|mortar|artiller|howitzer|recoil|shoulder[- ](fired|launched|mounted)|gun ?fire|gunner|\bguns?\b|rifle|cannon|heavy weapon|weapons? (systems?|fire|firing|training|use|operat)|firing|shoot|sniper|small arms|(military|combat|weapons|tactical|field|live[- ]fire|explosives?) training|training (exercise|range|course|event)|demolition|instructor|occupational (blast|expos|overpressure)/i;
// Words that leave open whether the exposure was low-level. They keep a present tag but do not support a new one.
const LOW_MAYBE = /repetit|repeated|cumulative|multiple (blast|expos)|training|weapon|occupational|chronic (blast|expos)|lifetime|career|multiple primary|number of blast/i;
const PROXY = /occupation|\bMOS\b|specialt|\bjobs?\b|career|military (role|branch|unit)|assigned units?|duties/i;

const OWN = /muzzle|howitzer|recoilless|shoulder[- ](fired|launched)|breaching|breachers?|weapons? (fire|firing|training|systems?)|heavy weapon|firing range|live[- ]fire|mortar (fire|firing|crew|m[ae]n|training)|artillery (fire|firing|crew|personnel)|gunfire|small arms/i;
const ATTACK = /\bIEDs?\b|improvised|bomb(ing|ed|s)?\b|landmine|attack|terror|combat|casualt/i;

// text: what the model was given. words: what it quoted for one tag. It may join several
// passages, so each is checked by itself and one good passage is enough.
const passages = w => String(w || "").split(/\s*[;|]\s*|\s*\.\.\.\s*|\s*\u2026\s*/).filter(Boolean);
export const quoted = (text, words) => { const w = flat(words); return w.length > 2 && (" " + flat(text) + " ").includes(" " + w + " "); };
const backed = (text, words, names) => [words, ...passages(words)].some(p => quoted(text, p) && names(N(p)));
export const conditionBacked = (c, words, text) => !!COND[c] && backed(text, words, p => COND[c].test(p));
export const organBacked = (o, words, text) => !!ORGAN[o] && backed(text, words, p => ORGAN[o].test(p));
export const conditionNamed = (c, text) => !COND[c] || COND[c].test(N(text));
// Neuropathic pain is a pain type, not an examination of the nervous system.
export const organNamed = (o, text) => !ORGAN[o] || ORGAN[o].test(N(text).replace(/neuropathic/gi, " "));

// The word checks are in English, so a record in another language is left to the operator.
const english = t => { const L = (t.match(/\p{L}/gu) || []).length, A = (t.match(/[A-Za-z]/g) || []).length; return L > 0 && A / L > 0.9 && (t.length < 600 || (t.match(/\b(the|of|and|with|in|to)\b/gi) || []).length / t.split(/\s+/).length > 0.05); };

const OPEN = new Set(["", "Not setting-specific", "Not stated in abstract"]);
const NS = "Not stated in abstract";

const TESTS = new Set(["Modeling or simulation", "Laboratory or field test", "Field exposure measurement", "Validation study", "Technical or surveillance report"]);
const mayAdd = (r, n, head) => conditionNamed(n, head) && !TESTS.has(r.type) && (n !== "Delirium and dementia" || /delirium|dementia/i.test(head)) && (n !== "Vision problems" || /vis(ion|ual)|blind|photophob|accommodat|oculomotor/i.test(head));

// Compares a record's tags with a second reading (x) and returns the changes to make and
// the ones to leave for the operator. Changes are made only where two tests agree:
// - a condition or organ system is removed when the model gives no supporting words and the
//   text never names it. A condition is added when the model quotes it and the title or the
//   author keywords name it, except in engineering, laboratory, and measurement work, which
//   measures no condition. An organ system is added only when every present one is removed.
// - a named setting is changed when the text has no word for it and the model quotes words
//   for another. A setting left open is only suggested, since a mention of service members
//   in the background of an animal study does not make its setting military.
// - an exposure is changed when the present tag needs words the text does not have, or is
//   "not stated" while a human study describes an explosion injury.
// Group and study type are only suggested.
export function mergeTags(r, x, text) {
  if (!english(text)) return { set: {}, suggest: ["text is not in English; check by hand"] };
  const set = {}, suggest = [], head = N([r.title, (r.keywords || []).join("; ")].join(" . "));
  const said = (list, ok) => new Set((list || []).filter(t => t?.name && t.name !== NS && ok(t.name, t.words, text)).map(t => t.name));
  const c = said(x.conditions, conditionBacked), o = said(x.organs, organBacked);
  const cond = (r.cond || []).filter(n => c.has(n) || conditionNamed(n, text));
  for (const n of c) if (!cond.includes(n)) { if (mayAdd(r, n, head)) cond.push(n); else suggest.push("condition may be missing: " + n); }
  for (const n of cond) if (!c.has(n)) suggest.push("condition may be background only: " + n);
  if (String(cond) !== String(r.cond || [])) set.cond = cond;
  const had = (r.organs || []).filter(n => n !== NS), org = had.filter(n => o.has(n) || organNamed(n, text));
  for (const n of o) if (!org.includes(n)) suggest.push("organ system may be missing: " + n);
  if (had.length && !org.length) for (const n of o) if (organNamed(n, text)) org.push(n);
  const organs = org.length ? org : [NS];
  if (String(organs) !== String(r.organs || [])) set.organs = organs;
  const sWas = r.setting || "", sBacked = !OPEN.has(x.setting) && SETTING[x.setting] && backed(text, x.settingWords, SETTING[x.setting]) || (!OPEN.has(x.setting) && quoted(text, x.settingWords) && SETTING[x.setting]?.(x.settingWords));
  if (x.setting !== sWas) {
    const held = OPEN.has(sWas) ? false : SETTING[sWas]?.(N(text));
    if (!OPEN.has(sWas) && !held && sBacked && !r.settingFrom) set.setting = x.setting;
    else if (!OPEN.has(sWas) && !held && !sBacked) suggest.push("setting has no supporting words: " + sWas);
    else if (sBacked) suggest.push("setting may be: " + x.setting);
  }
  const eWas = r.exposure || "", T = N(text), lowOk = !/low-level/i.test(eWas) || LOW.test(T) || LOW_MAYBE.test(T), proxyOk = !/proxy/i.test(eWas) || PROXY.test(T);
  if (eWas === "High-level blast" && x.exposure === "Low-level blast" && /low[- ](level|intensity) (primary )?blast|sub-?concussive/i.test(head) && backed(text, x.exposureWords, p => LOW.test(p))) set.exposure = x.exposure;
  else if (x.exposure !== eWas) {
    const e = x.exposure, eBacked = e !== NS && backed(text, x.exposureWords, p => (!/low-level/i.test(e) || LOW.test(p)) && (!/proxy/i.test(e) || PROXY.test(p)));
    if (eWas === "High-level and low-level blast" && !lowOk) set.exposure = "High-level blast";
    else if (eWas === "High-level blast and occupational proxy" && !proxyOk) set.exposure = "High-level blast";
    else if ((!lowOk || !proxyOk || !eWas) && eBacked) set.exposure = e;
    else if (eWas === NS && e === "High-level blast" && eBacked && !r.preclinical && !/acoustic trauma|noise/i.test(T)) set.exposure = e;
    else if (eBacked) suggest.push("exposure may be: " + e);
    else if (!lowOk || !proxyOk) suggest.push("exposure has no supporting words: " + eWas);
  }
  if (eWas === "High-level blast" && !set.exposure && OWN.test(T) && !ATTACK.test(T)) suggest.push("exposure may be low-level: the text describes the person's own weapons, breaching, or training");
  if (!!x.preclinical !== !!r.preclinical) suggest.push("group may be: " + (x.preclinical ? "Preclinical" : "Human"));
  if (x.type && x.type !== r.type) { if (!r.type) set.type = x.type; else suggest.push("study type may be: " + x.type); }
  return { set, suggest };
}
