# OBORD: Occupational Blast Overpressure Research Database

OBORD is a standalone, searchable registry of research on occupational blast overpressure. Military occupational blast is the core, with a civilian-occupations section that takes in law enforcement. Each record points to its primary source; the registry does not host full text.

## How it works

- `index.html` is the public site. It reads the registry from `data/records.json`.
- `data/records.json` holds the registry. Records enter it only by curator decision. Each record has a bibliographic layer (from its DOI registration) and an appraisal layer (setting, exposure type, evidence stream, design, linked conditions). A record marked `indexed` has its bibliographic layer only and awaits appraisal.
- `indexer/obord-indexer.mjs` searches Europe PMC, Crossref, and OpenAlex, merges and de-duplicates by DOI, sets aside off-topic work, and adds new works to the screening queue in `data/candidates.json`. It never edits the registry.
- `.github/workflows/index-and-publish.yml` runs the indexer daily and republishes the site.
- `data/status.json` and `data/index-report.md` record each indexing run.

The method (schema, condition taxonomy, inclusion rules, and civilian regulatory mapping) is set out in the OBORD research and architecture memo.

## Licence

The registry data in `data/` are released under the Creative Commons Attribution 4.0 International license (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/

The software is released under the MIT License; see `LICENSE`.

## Contact

Maintained by Timothy J. Grossman.
