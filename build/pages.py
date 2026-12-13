# Builds OBORD's policy pages from one template. Run: python3 build/pages.py
import pathlib, html
ROOT = pathlib.Path(__file__).resolve().parent.parent
UPDATED = "December 7, 2026"

FOOTER = """<footer class="site">
  <div class="wrap">
    <h2>About OBORD</h2>
    <p>OBORD, the Occupational Blast Overpressure Research Database, is a free index of published research on blast overpressure and blast injury among people exposed at work and civilians exposed to explosions. It links to each study's primary source and does not host full text. It is operated by Timothy J. Grossman.</p>
    <ul class="footlinks">
      <li><a href="methods.html">Methods and AI Disclosure</a></li>
      <li><a href="disclaimer.html">Disclaimer</a></li>
      <li><a href="terms.html">Terms of Use</a></li>
      <li><a href="privacy.html">Privacy Notice</a></li>
      <li><a href="accessibility.html">Accessibility</a></li>
      <li><a href="corrections.html">Corrections and Contact</a></li>
      <li><a href="reports.html">Government and NATO reports</a></li>
      <li><a href="embed.html">Embed OBORD</a></li>
      <li><button type="button" data-privacy-settings>Privacy settings</button></li>
    </ul>
    <p>Data licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Software released under the <a href="https://github.com/obordregistry/obordregistry.github.io/blob/main/LICENSE">MIT License</a>. Contact: <a href="mailto:info@obordregistry.org">info@obordregistry.org</a>.</p>
    <p>Cite OBORD as: Grossman, T. J. (2026). <i>OBORD: Occupational Blast Overpressure Research Database</i> [Data set]. Zenodo. <a href="https://doi.org/10.5281/zenodo.25135939">https://doi.org/10.5281/zenodo.25135939</a></p>
    <p><button type="button" class="btn" THEMEATTR>Switch light or dark</button></p>
  </div>
</footer>"""

HEAD = """<!DOCTYPE html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | OBORD</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="https://obordregistry.org/{fname}">
<link rel="icon" href="assets/favicon.ico" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="stylesheet" href="assets/site.css">
<script src="assets/privacy.js"></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="page-head">
  <div class="wrap">
    <a class="home" href="./" aria-label="OBORD home"><img class="logo-l" src="assets/obord-lockup.svg" alt=""><img class="logo-d" src="assets/obord-lockup-reverse.svg" alt=""><span class="home-name" aria-hidden="true">Occupational Blast Overpressure<br>Research Database</span></a>
    <nav aria-label="Site"><a href="./">Search the registry</a> <a href="reports.html">Government and NATO reports</a></nav>
  </div>
</header>
<main id="content">
  <div class="wrap">
    <article class="policy">
      <h1>{title}</h1>
      <p class="updated">Last updated {updated}</p>
{body}
    </article>
  </div>
</main>
{footer}
{extra}
</body>
</html>
"""

def P(*paras): return "\n".join(f"      <p>{p}</p>" for p in paras)
def S(head, *paras): return f"      <h2>{head}</h2>\n" + P(*paras)

PAGES = {}

PAGES["disclaimer.html"] = ("Disclaimer", "What OBORD is, what its tags mean, and the limits of its records.", "\n".join([
  S("About this site", "OBORD, the Occupational Blast Overpressure Research Database, is a free index of published research on blast overpressure and blast injury among people exposed at work and civilians exposed to explosions. Timothy J. Grossman operates it. OBORD links to studies published elsewhere and describes what each study examined. It is offered for research and educational use."),
  S("What a condition tag means", "A condition appears on a record when the study measured it as an outcome. The tag does not mean the study found an effect, and it never means that an exposure caused a condition in any person."),
  """      <h2>Record status</h2>
      <p>Each record carries one of three statuses:</p>
      <ul>
        <li>An <em>appraised</em> record has been reviewed by the curator against the study's abstract.</li>
        <li>A <em>machine-screened</em> record was selected and tagged automatically by an AI language model applying OBORD's published inclusion rules to the title and abstract. Its tags have not been verified by a person and may contain errors.</li>
        <li>An <em>indexed</em> record has been identified and awaits appraisal.</li>
      </ul>
      <p>The <a href="methods.html">Methods page</a> describes each step.</p>""",
  S("Accuracy and completeness", "Bibliographic details come from Crossref, Europe PMC, and OpenAlex, and OBORD does not guarantee that they are complete, current, or free of error. The index does not hold every relevant study, and a study's absence says nothing about its quality. Readers should rely on and cite the published study itself. The site and its data are provided as is, without warranty of any kind, as the <a href=\"terms.html\">Terms of Use</a> set out."),
  S("Outside links", "Links lead to publishers, repositories, and other sites that OBORD does not control. OBORD is not responsible for their content, availability, or privacy practices, and a link is not an endorsement."),
  S("Independence", "OBORD is not affiliated with, sponsored by, or endorsed by any government agency, or any publisher or author whose work it lists."),
  S("Live research feed", "The \"Latest research\" section is drawn automatically from outside services each time the page loads. Its items have not been screened or appraised."),
  S("Corrections", "To report an error, write to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>. The <a href=\"corrections.html\">Corrections page</a> explains how reports are handled."),
]))

PAGES["terms.html"] = ("Terms of Use", "The terms for using OBORD, its data, and its software.", "\n".join([
  S("Who operates OBORD", "OBORD, the Occupational Blast Overpressure Research Database, is operated by Timothy J. Grossman as a free public resource. You can reach the operator at <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>. Using the site means you accept these terms."),
  S("Licenses", "OBORD's own content is licensed under the <a href=\"https://creativecommons.org/licenses/by/4.0/\">Creative Commons Attribution 4.0 International License (CC BY 4.0)</a>. That covers its records, tags, screening decisions, and reports. You may copy, share, and adapt it for any purpose, including commercial use, if you give credit as described below. The site's software is released under the MIT License, and a copy is kept in the <a href=\"https://github.com/obordregistry/obordregistry.github.io\">public repository</a>. The studies OBORD lists, and the abstracts and full texts they link to, belong to their authors and publishers and are governed by their own terms. The OBORD name and logo are not covered by either license. You may use them only to credit OBORD or to link to it."),
  S("Credit", "When you share or adapt OBORD content, CC BY 4.0 requires you to do four things: name OBORD as the source, link to obordregistry.org, link to the license, and say whether you changed the material. A suggested citation:") +
  "\n      <blockquote>Grossman, T. J. (2026). <em>OBORD: Occupational Blast Overpressure Research Database</em> [Data set]. https://obordregistry.org</blockquote>\n      <p>To cite a particular search, use Cite this search on the home page; its catalog version identifies the data exactly as it stood when you searched.</p>",
  S("Embedding", "You may embed OBORD on your own website at no charge, using the code on the <a href=\"embed.html\">Embed page</a>. Leave the embedded content unaltered, keep the link back to OBORD in place, and do not present the embed in a way that suggests OBORD endorses your site or its views."),
  S("Fair use of the site", "Please draw data from the published data files rather than through repeated automated page requests. Do not interfere with the site's operation, and do not misrepresent its records. That includes presenting machine-screened tags as verified, or presenting a condition tag as a finding that an exposure caused a condition."),
  S("No warranty", "The site and its data are provided as is and as available, without warranty of any kind, express or implied. This includes any warranty of accuracy, completeness, fitness for a particular purpose, or uninterrupted availability."),
  S("Limitation of liability", "To the fullest extent the law allows, the operator is not liable for any loss or damage arising from use of the site, its data, or the sites it links to. This covers direct, indirect, incidental, and consequential loss."),
  S("Changes", "The operator may change the site, its content, or these terms at any time. The date at the top shows when the terms last changed. Continued use after a change means acceptance of the revised terms."),
  S("Governing law", "These terms are governed by the laws of the Commonwealth of Kentucky."),
  S("Contact", "Questions about these terms can be sent to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>."),
]))

PAGES["privacy.html"] = ("Privacy Notice", "What OBORD collects, what your browser stores, and how to turn optional features off.", "\n".join([
  S("Cookies", "OBORD sets no cookies. It has no accounts or sign-up forms, and the operator does not collect or store personal information about visitors."),
  S("Your choices", "Three optional features go beyond displaying the page. Visits are counted with Cloudflare Web Analytics, the live research feed is requested from outside services by your browser, and your light or dark theme choice is remembered in your browser. On your first visit, a notice explains all three and lets you keep them on or turn them off. You can change your choice at any time through Privacy settings, linked at the foot of every page. With all three turned off, the site contacts no outside service and stores nothing on your device except a record of that choice. If your browser blocks site storage, the notice appears on each visit.") +
  "\n      <p><button type=\"button\" class=\"btn\" data-privacy-settings>Open Privacy settings</button></p>",
  S("Visit counting", "OBORD counts visits with <a href=\"https://www.cloudflare.com/web-analytics/\">Cloudflare Web Analytics</a>, a service of Cloudflare, Inc. When a page loads, a script from Cloudflare reports the page address, the referring site, the visitor's country, device type, browser, and operating system, and page-load timing. Cloudflare states that the service uses no cookies or browser storage and does not track individual visitors (<a href=\"https://blog.cloudflare.com/privacy-first-web-analytics/\">Cloudflare, December 9, 2020</a>). As with any request, Cloudflare receives your IP address when the script loads. The script does not load when your browser sends a Global Privacy Control or Do Not Track signal, and you can turn visit counting off under Privacy settings. The embed described below counts its own loads the same way and honors the same signals."),
  S("Embedding", "The embed does not use the live research feed, sets no cookies, and stores nothing in the visitor's browser. Each time it loads, it reports the load to Cloudflare Web Analytics: the embed's page address, the referring site, and the visitor's country, device type, browser, and operating system. Cloudflare receives the visitor's IP address with that request, as with any web request. The count does not run when the visitor's browser sends a Global Privacy Control or Do Not Track signal, and the embed has no separate off switch."),
  S("Hosting", "OBORD is hosted on GitHub Pages. GitHub states that when a visitor views a GitHub Pages site, the visitor's IP address is logged and stored for security purposes. The operator does not receive or use these logs. GitHub's handling of them is described in the <a href=\"https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement\">GitHub General Privacy Statement</a>."),
  """      <h2>The live research feed</h2>
      <p>The "Latest research" section is drawn from three outside services, Europe PMC, Crossref, and OpenAlex. Your browser requests it from them directly each time the page loads. As with any request on the web, those services receive your IP address and the details of the request. Each service's handling of that information is governed by its own privacy policy:</p>
      <ul>
        <li>Europe PMC: <a href="https://europepmc.org">europepmc.org</a></li>
        <li>Crossref: <a href="https://www.crossref.org/operations-and-sustainability/privacy/">crossref.org/operations-and-sustainability/privacy</a></li>
        <li>OpenAlex: <a href="https://openalex.org/OpenAlex_privacy_policy.pdf">openalex.org/OpenAlex_privacy_policy.pdf</a></li>
      </ul>
      <p>You can turn the feed off in Privacy settings.</p>""",
  S("Links to studies", "A link to a study takes you to a publisher, repository, or other outside site, and that site's privacy practices then apply."),
  S("OBORD on other websites", "When OBORD is embedded on another website, that website's own privacy practices also apply to your visit."),
  S("Email", "Mail sent to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a> is forwarded to the operator's mailbox. It is used only to answer the message or act on a correction, and is never shared or sold."),
  S("Changes", "If OBORD's practices change, this notice will be revised and the date above updated."),
  S("Contact", "Questions about privacy can be sent to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>."),
]))

PAGES["methods.html"] = ("Methods and AI Disclosure", "How OBORD finds, screens, and tags studies, and how an AI model is used.", "\n".join([
  S("Scope", "OBORD indexes research on blast overpressure and blast injury among people exposed at work, in military, law-enforcement, and civilian occupational settings, and among civilians physically exposed to explosions, including victims of bombings and terrorist attacks, of explosive weapons in war, and of industrial or accidental explosions. Eligibility follows a PECO framework (population, exposure, comparator, outcome), the frame developed for questions about exposures. Four evidence streams are covered: exposure and outcome, diagnostic accuracy, mitigation, and epidemiology."),
  """      <h2>Finding studies</h2>
      <p>Twice a week, on Mondays and Thursdays, an automated search queries four open sources:</p>
      <ul>
        <li><strong>Europe PMC</strong>, which includes PubMed and MEDLINE records, PubMed Central, and preprints.</li>
        <li><strong>PubMed</strong>, the National Library of Medicine's index of biomedical literature, searched directly with the same phrases.</li>
        <li><strong>Crossref</strong>, the registry of DOIs.</li>
        <li><strong>OpenAlex</strong>, an open index of scholarly works.</li>
      </ul>
      <p>The search counts the word "blast" only within defined phrases, such as "blast overpressure," "blast-induced," "primary blast," and "low-level blast," or one of a set of explosion terms, such as "improvised explosive device," "explosively formed penetrator," and "bombing," and it requires a health, occupational, or protective term alongside. Each search looks back two weeks from the previous run so that late-indexed works are not missed, and a backfill extends the collection back to the earliest records the sources hold. Results from the four sources are merged by DOI, or by title for a work without one, and works already in the registry are set aside. Keyword rules then remove clear mismatches, such as blast furnaces, rice blast, and astrophysics. Everything that remains enters a public screening queue.</p>""",
  """      <h2>Screening</h2>
      <p>Each work in the queue passes through four steps:</p>
      <ol>
        <li>The DOI must resolve to the cited work. For a work without a DOI, its PubMed ID (PMID) must match a record in PubMed. A government or NATO report with neither may be added by the operator from its address on the issuing body's official website. A work that passes none of these checks is held for the operator and is not published.</li>
        <li>Bibliographic details are taken from the work's Crossref registration, or from its PubMed record when it has no DOI.</li>
        <li>The abstract is retrieved from Europe PMC, OpenAlex, or Crossref. Abstracts are read for screening only and are never stored or published by OBORD.</li>
        <li>An AI language model, Anthropic's Claude Haiku 5.5, reads the title and abstract and applies OBORD's published inclusion rules. It decides whether to include, exclude, or hold the work, and gives a one-sentence reason.</li>
      </ol>
      <p>For included works, the model assigns tags for setting, exposure type, evidence stream, topic, study design, organ systems examined, and conditions measured. It can only choose from the fixed vocabulary set out below. It is instructed to mark a point "Not stated in abstract" rather than infer it, and to tag a condition only when the study measured it as an outcome.</p>
      <p>Each study appears once. Peer-review reports and decision letters are removed. When the same work is found more than once, by a shared DOI or PubMed ID, or by the same title and first author within two years where one copy is a preprint, a repository or media copy, or a PubMed-only record, OBORD keeps one record, the published version where there is one. Record numbers of removed copies are never reused. Every indexing run is kept in the public repository's history, and each published catalog carries a version code, so any past state of the registry can be recovered.</p>""",
  S("What is included and excluded", "High-level blast events, such as improvised explosive devices (IEDs), vehicle-borne IEDs (VBIEDs), explosively formed penetrators (EFPs), mines, bombs, and industrial or accidental explosions, are included, as is repetitive low-level exposure from weapons fire, breaching, demolition, and training. Blast injury to any organ system is included, and each record is tagged by the organ systems it examined. Animal, cadaver, cell, and computational studies are included in a separate preclinical group, hidden from search by default. Civilian victims are included when they were physically exposed to the blast and the study measures a physical, neurological, auditory, vestibular, or visual outcome, a blast injury, or its treatment. Mental-health studies of survivors, witnesses, or responders are excluded unless the study establishes physical blast exposure and measures it as the exposure, because the psychological trauma of an attack is not blast exposure. For every population, studies of care delivery, triage, logistics, preparedness, public health planning, or media coverage, in which blast is only the cause of injury, are excluded. Also excluded are works that are not about blast overpressure or blast injury, and editorials, commentary, and news."),
  """      <h2>Record status</h2>
      <ul>
        <li>An <em>appraised</em> record has been reviewed by the operator against the study's abstract.</li>
        <li>A <em>machine-screened</em> record carries the model's tags, which a person has not yet verified.</li>
        <li>An <em>indexed</em> record has been identified and awaits appraisal.</li>
      </ul>""",
  """      <h2>Condition vocabulary</h2>
      <p>Conditions are held in tiers according to the state of the evidence:</p>
      <ul>
        <li><em>Tier 1, supported for both high-level and low-level exposure:</em> traumatic brain injury; cognitive problems and memory loss; headache; tinnitus; hearing loss; sleep disturbance; PTSD; adjustment disorder.</li>
        <li><em>Tier 2, supported for high-level blast and mixed or absent for low-level exposure:</em> depressive disorders; anxiety disorders; bipolar disorder; migraine; dizziness, vertigo, and balance; post-concussive syndrome; delirium and dementia; vision problems; syncope; fatigue.</li>
      </ul>
      <p>Terms without a supporting record are held out of the vocabulary until one is found.</p>""",
  S("Auditing and limits", "Every screening decision, with its reason, is logged in OBORD's public repository at <a href=\"https://github.com/obordregistry/obordregistry.github.io\">github.com/obordregistry/obordregistry.github.io</a>. Each run also produces a report listing a random sample of decisions for human review. The operator can exclude a study by its DOI with a stated reason, and the automated screening never reverses that decision. The model works from titles and abstracts alone and can misclassify a study or mistag it. Records can be corrected at any time, and the <a href=\"corrections.html\">Corrections page</a> explains how to report an error."),
  S("Citing OBORD", "OBORD is archived on Zenodo with a dated snapshot each quarter. Cite it as: Grossman, T. J. (2026). <i>OBORD: Occupational Blast Overpressure Research Database</i> [Data set]. Zenodo. <a href=\"https://doi.org/10.5281/zenodo.25135939\">https://doi.org/10.5281/zenodo.25135939</a>. This DOI always resolves to the newest snapshot; each snapshot also has its own DOI, listed on the Zenodo record, for citing the exact version used."),
]))

PAGES["accessibility.html"] = ("Accessibility Statement", "OBORD's accessibility standard, current features, known limits, and how to report a barrier.", "\n".join([
  S("Commitment", "OBORD is meant to be usable by everyone, including people who use screen readers, keyboard navigation, magnification, or other assistive technology."),
  S("Standard", "The target is Level AA of the Web Content Accessibility Guidelines (WCAG) 2.2, the current W3C Recommendation. The site also aims to meet the Level A and Level AA criteria of WCAG 2.0, which the Section 508 standards incorporate for electronic content (36 C.F.R. pt. 1194, app. A, E205.4)."),
  """      <h2>What the site does now</h2>
      <ul>
        <li>Pages declare their language, and a skip link leads past the header to the main content.</li>
        <li>Every search box, filter, and setting has a visible label, and the search area is marked as a search region.</li>
        <li>All controls work from the keyboard and show a visible focus outline.</li>
        <li>Buttons that toggle, such as condition filters and citation panels, announce their state to assistive technology.</li>
        <li>The results count is announced as it changes.</li>
        <li>Light and dark themes follow the visitor's system setting and can be switched by hand.</li>
        <li>Scrolling effects switch off when the visitor's system asks for reduced motion.</li>
      </ul>""",
  """      <h2>Known limits</h2>
      <ul>
        <li>The site has not yet had a formal conformance audit, so no claim of full conformance is made.</li>
        <li>Content from outside sources, including the live research feed and the publisher pages that records link to, is outside the operator's control and may not meet these standards.</li>
      </ul>""",
  S("Reporting a barrier", "If any part of OBORD is hard to use with your technology, write to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>. Say which page and feature it was and what assistive technology you were using. Reports are answered as soon as practicable, and fixes are recorded in the public repository."),
]))

PAGES["corrections.html"] = ("Corrections and Contact", "How to report an error, suggest a study, or contact OBORD.", "\n".join([
  S("Reporting an error", "If a record is wrong, write to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>. Give the record number or the study's DOI or PubMed ID (PMID), describe the error, and, where you can, point to the passage in the study that shows the correct information. Errors worth reporting include a wrong title, author, or journal, a missing or incorrect tag, a condition tagged that the study did not measure, and a study that does not belong in the registry."),
  S("Suggesting a study", "To suggest a study that OBORD has missed, send its DOI or PMID to the same address. It will be checked against the inclusion rules on the <a href=\"methods.html\">Methods page</a> and added if it meets them."),
  S("How reports are handled", "Each report is checked against the study itself. Corrections are made in OBORD's public repository, with the date and the reason, so anyone can see what changed. A study removed from the registry is recorded with its reason, and the automated screening will not add it back. A study reported as retracted will be removed once the retraction is confirmed at its source."),
  S("Response", "OBORD is operated by one person, and reports are answered as soon as practicable. The names and addresses of people who write in are not published or shared."),
  S("Other questions", "Questions about the site, its data, embedding, or these policies can be sent to <a href=\"mailto:info@obordregistry.org\">info@obordregistry.org</a>."),
]))

def footer(): return FOOTER.replace("THEMEATTR", "data-theme-toggle")

# Pages revised after the common date carry their own.
DATES = {"terms.html": "December 13, 2026", "methods.html": "December 13, 2026", "corrections.html": "December 12, 2026", "privacy.html": "December 12, 2026"}
for fname, (title, desc, body) in PAGES.items():
    out = HEAD.format(title=html.escape(title), desc=html.escape(desc), fname=fname, updated=DATES.get(fname, UPDATED), body=body, footer=footer(), extra="")
    (ROOT / fname).write_text(out, encoding="utf-8")
    print("wrote", fname, len(out))

# ---- Government and NATO reports page ----
REPORTS_UPDATED = "December 12, 2026"
reports_body = """      <p>Official reports on blast overpressure and blast injury, kept apart from the academic studies: U.S. government reports, reports to the U.S. Congress, NATO reports, and reports from NATO member countries and allied nations. Each record links to the report on the issuing body's own website, or to its DOI. Reports found by the automated search are tagged automatically. Reports marked <em>appraised</em> were reviewed by the operator against the report itself; those marked <em>indexed, not yet appraised</em> were added by the operator and await that review. Condition and organ tags on a report mean the report addresses that topic.</p>
      <form class="rp-controls" id="rp-form" role="search" onsubmit="return false">
        <div class="rp-row">
          <div class="rp-fld rp-cat"><label for="rp-cat">Report category</label><select id="rp-cat"><option value="">All government and NATO reports</option></select></div>
          <div class="rp-fld rp-q"><label for="rp-q">Search</label><input id="rp-q" type="search" placeholder="Title, issuer, report number, topic"></div>
        </div>
        <div class="rp-row">
          <div class="rp-fld"><label for="rp-type">Publication type</label><select id="rp-type"><option value="">Any type</option></select></div>
          <div class="rp-fld"><label for="rp-focus">Focus</label><select id="rp-focus"><option value="">Any focus</option></select></div>
          <div class="rp-fld"><label for="rp-exp">Exposure</label><select id="rp-exp"><option value="">Any exposure</option><option value="hlb">High-level blast</option><option value="llb">Low-level blast</option><option value="mix">Mixed exposure</option></select></div>
          <div class="rp-fld"><label for="rp-sort">Sort</label><select id="rp-sort"><option value="date">Newest first</option><option value="old">Oldest first</option><option value="rel">Best match</option></select></div>
          <label class="rp-chk"><input type="checkbox" id="rp-pcl"> Include preclinical reports</label>
        </div>
      </form>
      <p class="rp-n" id="rp-n" aria-live="polite" tabindex="-1">Loading reports.</p>
      <ol class="rp-list" id="rp-list" aria-label="Government and NATO reports"></ol>
      <nav class="rp-pager" id="rp-pager" aria-label="Pages" hidden><button type="button" class="btn" id="rp-prev">Previous</button><span id="rp-pg"></span><button type="button" class="btn" id="rp-next">Next</button></nav>"""
reports_script = r"""<style>
.policy:has(#rp-list){max-width:1000px}
.rp-controls{border:1px solid var(--line);border-radius:10px;background:var(--surface);padding:14px 16px;margin:16px 0 12px;display:grid;gap:12px}
.rp-row{display:flex;flex-wrap:wrap;gap:12px 16px;align-items:flex-end}
.rp-fld{display:flex;flex-direction:column;gap:4px}
.rp-fld label{font-size:.8rem;font-weight:700;color:var(--muted)}
.rp-fld select,.rp-fld input{padding:7px 9px;border:1px solid var(--line);border-radius:7px;background:var(--bg);color:var(--ink);font:inherit;font-size:.92rem}
.rp-cat select{font-size:1rem;font-weight:600;min-width:280px}
.rp-q{flex:1;min-width:220px}
.rp-chk{display:flex;gap:6px;align-items:center;font-size:.9rem}
.rp-n{font-size:.9rem;color:var(--muted)}
article.policy ol.rp-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.rp-item{border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:9px;background:var(--surface);padding:12px 14px}
.rp-item a.t{font-weight:700;color:var(--ink);text-decoration:none}
.rp-item a.t:hover{text-decoration:underline}
.rp-meta{display:block;font-size:.86rem;color:var(--muted);margin-top:3px}
.rp-comm{display:block;font-size:.86rem;margin-top:3px}
.rp-sum{font-size:.92rem;margin:8px 0 0}
.rp-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.rp-tags span{font-size:.74rem;padding:2px 8px;border-radius:999px;background:var(--pill-type);color:var(--pill-type-ink);font-weight:600}
.rp-tags span.c{background:var(--pill-set);color:var(--pill-set-ink)}
.rp-tags span.f{background:var(--pill-stream);color:var(--pill-stream-ink)}
.rp-tags span.e{background:var(--pill-exp);color:var(--pill-exp-ink)}
.rp-acts{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:8px;font-size:.85rem}
.rp-cite{margin-top:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:10px}
.rp-cite pre{white-space:pre-wrap;font-family:inherit;font-size:.85rem;background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:8px;margin:8px 0}
.rp-pager[hidden]{display:none}
.rp-pager{display:flex;gap:12px;align-items:center;justify-content:center;margin:14px 0}
</style>
<script>
(function(){
  "use strict";
  function $(id){ return document.getElementById(id); }
  var CATS=["U.S. government reports","Reports to Congress","NATO","NATO member-country reports","Allied nation reports"];
  var EXPG={hlb:["High-level blast"],llb:["Repetitive low-level blast","Occupational proxy"],mix:["High-level and low-level blast","High-level blast and occupational proxy","Blast exposure, multiple definitions"]};
  var DATA=[], BYNO={}, page=1, PER=25;
  var P=new URLSearchParams(location.search);
  function ent(t){ return String(t||"").replace(/&(amp|lt|gt|quot|#39|apos);/g,function(m,k){ return {amp:"&",lt:"<",gt:">",quot:'"',"#39":"'",apos:"'"}[k]; }); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c];}); }
  function link(d){ return d.url||(d.doi?"https://doi.org/"+d.doi:(d.pmid?"https://pubmed.ncbi.nlm.nih.gov/"+d.pmid+"/":"")); }
  function hay(d){ return [d.title,d.issuer,d.group,d.journal,d.reportNumber,d.commissionedBy,(d.authors||[]).map(function(a){return a.join(" ");}).join(" "),(d.pubTypes||[]).join(" "),(d.focus||[]).join(" "),(d.cond||[]).join(" "),d.exposure,d.setting,d.summary,d.year].join(" ").toLowerCase(); }
  function fill(sel,vals){ vals.forEach(function(v){ var o=document.createElement("option"); o.value=v; o.textContent=v; sel.appendChild(o); }); }
  function citation(d){
    var A=(d.authors&&d.authors.length)?d.authors.map(function(a){return a[1]?a[0]+", "+a[1].split(/[\s.]+/).filter(Boolean).map(function(x){return x.charAt(0)+".";}).join(" "):a[0];}).join(", "):(d.group||d.issuer||"Anonymous");
    return A+(/\.$/.test(A)?"":".")+" ("+(d.year||"n.d.")+"). "+ent(d.title)+(d.reportNumber?" ("+d.reportNumber+")":"")+". "+(d.issuer||d.journal||"")+". "+link(d);
  }
  function draw(){
    var term=$("rp-q").value.trim().toLowerCase(), cat=$("rp-cat").value, ty=$("rp-type").value, fo=$("rp-focus").value, ex=$("rp-exp").value, pcl=$("rp-pcl").checked, mode=$("rp-sort").value;
    var rows=DATA.filter(function(d){
      if(!pcl&&d.preclinical) return false;
      if(cat&&d.reportCategory!==cat) return false;
      if(ty&&(d.pubTypes||[]).indexOf(ty)===-1) return false;
      if(fo&&(d.focus||[]).indexOf(fo)===-1) return false;
      if(ex&&EXPG[ex].indexOf(d.exposure)===-1) return false;
      if(term&&d._h.indexOf(term)===-1) return false;
      return true;
    });
    rows.sort(function(a,b){
      if(mode==="rel"&&term){ var sa=(a.title.toLowerCase().indexOf(term)!==-1?2:0)+((a.issuer||"").toLowerCase().indexOf(term)!==-1?1:0), sb=(b.title.toLowerCase().indexOf(term)!==-1?2:0)+((b.issuer||"").toLowerCase().indexOf(term)!==-1?1:0); if(sb!==sa) return sb-sa; }
      if(mode==="old") return (a.year||0)-(b.year||0)||a.no-b.no;
      return (b.year||0)-(a.year||0)||String(b.date||"").localeCompare(String(a.date||""))||b.no-a.no;
    });
    var pages=Math.max(1,Math.ceil(rows.length/PER)); if(page>pages) page=pages;
    var start=(page-1)*PER, slice=rows.slice(start,start+PER);
    $("rp-n").textContent=rows.length?("Showing "+(start+1)+" to "+(start+slice.length)+" of "+rows.length+" reports."):"No reports match. Clear a filter or the search to see more.";
    var L=$("rp-list"); L.innerHTML="";
    slice.forEach(function(d){
      var meta=[d.issuer&&d.issuer!==d.journal?d.issuer:d.journal,d.reportNumber,d.date&&d.date.length>4?d.date:d.year].filter(Boolean).join(" · ");
      var tags=['<span class="c">'+esc(d.reportCategory)+'</span>'].concat((d.pubTypes||[]).map(function(t){return '<span>'+esc(t)+'</span>';})).concat((d.focus||[]).map(function(t){return '<span class="f">'+esc(t)+'</span>';}));
      if(d.exposure&&d.exposure!=="Not stated in abstract") tags.push('<span class="e">'+esc(d.exposure)+'</span>');
      (d.cond||[]).slice(0,4).forEach(function(t){ tags.push('<span>'+esc(t)+'</span>'); });
      if(d.preclinical) tags.push('<span>Preclinical</span>');
      tags.push('<span>'+(d.status==="appraised"?"Appraised":d.status==="indexed"?"Indexed, not yet appraised":"Machine-screened")+'</span>');
      var li=document.createElement("li"); li.className="rp-item";
      li.innerHTML='<a class="t" href="'+esc(link(d))+'" target="_blank" rel="noopener">'+esc(ent(d.title))+'</a>'+
        '<span class="rp-meta">No. '+d.no+(meta?' · '+esc(meta):'')+'</span>'+
        (d.commissionedBy?'<span class="rp-comm">Commissioned by '+esc(d.commissionedBy)+'</span>':'')+
        (d.summary?'<p class="rp-sum">'+esc(d.summary)+'</p>':'')+
        '<div class="rp-tags">'+tags.join("")+'</div>'+
        '<div class="rp-acts"><button type="button" class="btn rp-cb" aria-expanded="false" data-no="'+d.no+'">Cite</button><a href="'+esc(link(d))+'" target="_blank" rel="noopener">'+(d.doi?"DOI "+esc(d.doi):d.url&&!/doi\.org|pubmed/.test(d.url)?"View on issuer's site":"View source")+'</a></div>'+
        '<div class="rp-cite" hidden><pre tabindex="0" id="rc'+d.no+'">'+esc(citation(d))+'</pre><button type="button" class="btn rp-cc" data-no="'+d.no+'">Copy</button> <span role="status" id="rcs'+d.no+'"></span></div>';
      L.appendChild(li);
    });
    $("rp-pager").hidden=pages<2; $("rp-pg").textContent="Page "+page+" of "+pages; $("rp-prev").disabled=page<=1; $("rp-next").disabled=page>=pages;
  }
  $("rp-list").addEventListener("click",function(e){
    var cb=e.target.closest(".rp-cb"); if(cb){ var p=cb.closest("li").querySelector(".rp-cite"); p.hidden=!p.hidden; cb.setAttribute("aria-expanded",String(!p.hidden)); return; }
    var cc=e.target.closest(".rp-cc"); if(cc){ var t=$("rc"+cc.dataset.no).textContent, s=$("rcs"+cc.dataset.no); if(navigator.clipboard) navigator.clipboard.writeText(t).then(function(){ s.textContent="Copied."; },function(){ s.textContent="Select the citation and copy it."; }); else s.textContent="Select the citation and copy it."; }
  });
  ["rp-cat","rp-type","rp-focus","rp-exp","rp-sort","rp-pcl"].forEach(function(id){ $(id).addEventListener("change",function(){ page=1; draw(); }); });
  $("rp-q").addEventListener("input",function(){ page=1; draw(); });
  $("rp-prev").addEventListener("click",function(){ page--; draw(); $("rp-n").focus(); });
  $("rp-next").addEventListener("click",function(){ page++; draw(); $("rp-n").focus(); });
  function get(u){ return fetch(u,{cache:"no-cache"}).then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); }); }
  Promise.all([get("data/reports.json").catch(function(){return {records:[]};}),get("data/screened.json").catch(function(){return {records:[]};}),get("data/records.json").catch(function(){return {records:[]};})]).then(function(v){
    function isRep(d){ return d.reportCategory && !d.withdrawn; }
    DATA=(v[0].records||[]).filter(isRep).concat((v[1].records||[]).filter(isRep),(v[2].records||[]).filter(isRep));
    DATA.forEach(function(d){ d.title=ent(d.title); d.journal=ent(d.journal); d.issuer=ent(d.issuer); d.cond=d.cond||[]; d.pubTypes=d.pubTypes||[]; d.focus=d.focus||[]; d._h=hay(d); BYNO[d.no]=d; });
    fill($("rp-cat"),CATS);
    var types={}, foc={}; DATA.forEach(function(d){ (d.pubTypes||[]).forEach(function(t){types[t]=1;}); (d.focus||[]).forEach(function(t){foc[t]=1;}); });
    fill($("rp-type"),Object.keys(types).sort()); fill($("rp-focus"),Object.keys(foc).sort());
    if(CATS.indexOf(P.get("cat"))!==-1) $("rp-cat").value=P.get("cat");
    draw();
  }).catch(function(){ $("rp-n").textContent="The reports could not be loaded. Refresh the page to try again."; });
})();
</script>"""
out = HEAD.format(title="Government and NATO reports", desc="Official U.S. government, congressional, NATO, and NATO member-country reports on blast overpressure and blast injury.", fname="reports.html", updated=REPORTS_UPDATED, body=reports_body, footer=footer(), extra=reports_script)
(ROOT / "reports.html").write_text(out, encoding="utf-8"); print("wrote reports.html", len(out))

# ---- Embed page ----
EMBED_UPDATED = "December 12, 2026"
CONDS = ["Traumatic brain injury","Cognitive problems and memory loss","Headache","Tinnitus","Hearing loss","Sleep disturbance","PTSD","Adjustment disorder","Depressive disorders","Anxiety disorders","Bipolar disorder","Migraine","Dizziness, vertigo, and balance","Post-concussive syndrome","Delirium and dementia","Vision problems","Syncope","Fatigue"]
cond_opts = "".join(f'<option value="{html.escape(c)}">{html.escape(c)}</option>' for c in CONDS)
embed_body = "\n".join([
  P("You can place an OBORD search on your own website at no charge. Visitors can search by keyword, filter by population, exposure, condition, and year, sort the results, page through them, and copy a citation for any study. Choose the starting settings below, then copy the code into any page that accepts HTML. On WordPress, paste it into a Custom HTML block."),
  f"""      <h2>Build your embed</h2>
      <form class="embed-form" id="eb" onsubmit="return false">
        <div><label for="eb-q">Starting search term</label><input id="eb-q" type="text" placeholder="Optional, for example breacher"></div>
        <div><label for="eb-set">Population</label><select id="eb-set"><option value="">All populations</option><option value="mil">Military</option><option value="mle">Military and law enforcement</option><option value="le">Law enforcement</option><option value="civ">Civilian</option></select></div>
        <div><label for="eb-exp">Exposure</label><select id="eb-exp"><option value="">All exposures</option><option value="hlb">High-level blast</option><option value="llb">Low-level blast</option><option value="mix">Mixed exposure</option></select></div>
        <div><label for="eb-cond">Condition</label><select id="eb-cond"><option value="">Any condition</option>{cond_opts}</select></div>
        <div><label for="eb-from">From year</label><input id="eb-from" type="number" inputmode="numeric" min="1900" max="2100" placeholder="Any"></div>
        <div><label for="eb-to">To year</label><input id="eb-to" type="number" inputmode="numeric" min="1900" max="2100" placeholder="Any"></div>
        <div><label for="eb-sort">Sort</label><select id="eb-sort"><option value="date">Newest first</option><option value="rel">Best match</option><option value="old">Oldest first</option></select></div>
        <div><label for="eb-n">Studies per page</label><select id="eb-n"><option>10</option><option>25</option><option>50</option></select></div>
        <div><label for="eb-search">Search box</label><select id="eb-search"><option value="1">Show</option><option value="0">Hide</option></select></div>
        <div><label for="eb-filters">Filters and sorting</label><select id="eb-filters"><option value="open">Show, open</option><option value="closed">Show, closed</option><option value="0">Hide</option></select></div>
        <div><label for="eb-rep">Government and NATO reports switch</label><select id="eb-rep"><option value="1">Show</option><option value="0">Hide</option></select></div>
        <div><label for="eb-view">Show at first</label><select id="eb-view"><option value="">Studies</option><option value="reports">Government and NATO reports</option></select></div>
        <div><label for="eb-head">OBORD heading</label><select id="eb-head"><option value="1">Show</option><option value="0">Hide</option></select></div>
        <div><label for="eb-pcl">Preclinical studies</label><select id="eb-pcl"><option value="0">Hidden at first</option><option value="1">Shown at first</option></select></div>
        <div><label for="eb-theme">Colors</label><select id="eb-theme"><option value="">Match the visitor's setting</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
        <div><label for="eb-bg">Background color</label><input id="eb-bg" type="text" placeholder="Optional, for example f5f3ee" maxlength="7"></div>
        <div><label for="eb-ink">Text color</label><input id="eb-ink" type="text" placeholder="Optional, for example 0b0b0b" maxlength="7"></div>
        <div><label for="eb-acc">Accent color</label><input id="eb-acc" type="text" placeholder="Optional, for example 1f6f8b" maxlength="7"></div>
        <div><label for="eb-font">Typeface</label><select id="eb-font"><option value="">Sans serif</option><option value="serif">Serif</option></select></div>
        <div><label for="eb-auto">Height</label><select id="eb-auto"><option value="1">Resize to fit (adds a short script)</option><option value="0">Fixed height</option></select></div>
      </form>
      <p class="embed-help">The embed shows studies, with a switch to OBORD's government and NATO reports and a report category list. Hide the switch to show studies only. Colors are six-digit hex codes. Custom colors replace OBORD's light and dark colors, so the embed keeps them whatever the visitor's setting. If your site does not allow scripts in pages, choose a fixed height; the embed then scrolls inside its frame.</p>
      <h2>Your code</h2>
      <pre class="embed-code" id="eb-code" tabindex="0"></pre>
      <p><button type="button" class="btn" id="eb-copy">Copy code</button> <span id="eb-status" role="status" style="font-size:.86rem;color:var(--muted)"></span></p>
      <h2>Preview</h2>
      <iframe class="embed-preview" id="eb-preview" title="Preview of the OBORD embed"></iframe>""",
  S("Terms for embedding", "Embedding is free. Leave the embedded content unaltered, keep the link back to OBORD in place, and do not present the embed in a way that suggests OBORD endorses your site or its views. The full terms are in the <a href=\"terms.html\">Terms of Use</a>."),
  S("Privacy", "The embed loads OBORD's data files from obordregistry.org. It does not use the live research feed and stores nothing in the visitor's browser. It counts each time it loads with Cloudflare Web Analytics, as described in the Privacy Notice. The optional resize script only reads the embed's height. GitHub, which hosts OBORD, logs visitors' IP addresses as described in the <a href=\"privacy.html\">Privacy Notice</a>."),
  S("Showing OBORD's counts", "The numbers in OBORD's catalog headings are published in a small open data file, <a href=\"data/summary.json\">data/summary.json</a>, updated with each indexing run. A site that shows these numbers should credit OBORD and link to obordregistry.org."),
  S("For developers", "OBORD's records are published as open data files: <a href=\"data/records.json\">data/records.json</a> for appraised records and <a href=\"data/screened.json\">data/screened.json</a> for machine-screened records, and <a href=\"data/reports.json\">data/reports.json</a> for government and NATO reports added by the operator. They are licensed under CC BY 4.0, and any site may read them directly. Please give credit as the <a href=\"terms.html\">Terms of Use</a> describe."),
])
embed_script = """<script>
(function(){
  var BASE="https://obordregistry.org/widget.html";
  var ids=["eb-q","eb-set","eb-exp","eb-cond","eb-from","eb-to","eb-sort","eb-n","eb-search","eb-filters","eb-rep","eb-view","eb-head","eb-pcl","eb-theme","eb-bg","eb-ink","eb-acc","eb-font","eb-auto"];
  function v(id){ return document.getElementById(id).value.trim(); }
  function hx(id){ var x=v(id).replace(/^#/,""); return /^[0-9a-fA-F]{6}$/.test(x)?x.toLowerCase():""; }
  function params(){
    var p=new URLSearchParams();
    if(v("eb-q")) p.set("q",v("eb-q"));
    if(v("eb-set")) p.set("setting",v("eb-set"));
    if(v("eb-exp")) p.set("exp",v("eb-exp"));
    if(v("eb-cond")) p.set("cond",v("eb-cond"));
    if(/^\\d{4}$/.test(v("eb-from"))) p.set("from",v("eb-from"));
    if(/^\\d{4}$/.test(v("eb-to"))) p.set("to",v("eb-to"));
    if(v("eb-sort")!=="date") p.set("sort",v("eb-sort"));
    p.set("per",v("eb-n"));
    if(v("eb-search")==="0") p.set("search","0");
    if(v("eb-filters")!=="open") p.set("filters",v("eb-filters"));
    if(v("eb-rep")==="0") p.set("reports","0");
    if(v("eb-view")==="reports"&&v("eb-rep")!=="0") p.set("view","reports");
    if(v("eb-head")==="0") p.set("head","0");
    if(v("eb-pcl")==="1") p.set("preclinical","1");
    if(v("eb-theme")) p.set("theme",v("eb-theme"));
    if(hx("eb-bg")) p.set("bg",hx("eb-bg"));
    if(hx("eb-ink")) p.set("ink",hx("eb-ink"));
    if(hx("eb-acc")) p.set("accent",hx("eb-acc"));
    if(v("eb-font")) p.set("font",v("eb-font"));
    return p.toString();
  }
  function update(){
    var qs=params(), auto=v("eb-auto")==="1";
    var h=Math.round(330+parseInt(v("eb-n"),10)*108); if(h>1400) h=1400;
    var frame='<iframe id="obord-embed" src="'+BASE+'?'+qs+'" title="OBORD research index" width="100%" height="'+(auto?900:h)+'" style="border:1px solid #dde2e9;border-radius:10px;width:100%" loading="lazy"></iframe>';
    var script='\\n<script>window.addEventListener("message",function(e){if(e.origin!=="https://obordregistry.org"||!e.data||e.data.obord!=="height")return;var f=document.getElementById("obord-embed");if(f)f.style.height=(e.data.h+2)+"px";});<\\/script>';
    document.getElementById("eb-code").textContent=frame+(auto?script:"");
    var pv=document.getElementById("eb-preview");
    pv.src="widget.html?"+qs; pv.style.height=(auto?900:h)+"px"; pv.dataset.auto=auto?"1":"";
  }
  window.addEventListener("message",function(e){
    var pv=document.getElementById("eb-preview");
    if(e.origin===location.origin && e.data && e.data.obord==="height" && pv.dataset.auto) pv.style.height=(e.data.h+2)+"px";
  });
  ids.forEach(function(id){ var e=document.getElementById(id); e.addEventListener("input",update); e.addEventListener("change",update); });
  document.getElementById("eb-copy").addEventListener("click",function(){
    var t=document.getElementById("eb-code").textContent, s=document.getElementById("eb-status");
    if(navigator.clipboard){ navigator.clipboard.writeText(t).then(function(){ s.textContent="Copied."; },function(){ s.textContent="Select the code and copy it."; }); }
    else s.textContent="Select the code and copy it.";
  });
  update();
})();
</script>"""
out = HEAD.format(title="Embed OBORD", fname="embed.html", desc="Place an OBORD search on your own website.", updated=EMBED_UPDATED, body=embed_body, footer=footer(), extra=embed_script)
(ROOT / "embed.html").write_text(out, encoding="utf-8"); print("wrote embed.html", len(out))
