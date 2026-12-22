---
paths:
  - 'cloudflare.config.ts'
---

# Config rules

- Identifiers come from the CLI's output (`cf d1 list`/`cf d1 get`), never from memory; after editing, run `npm run typecheck` (it regenerates `.cloudflare/types`).
- The database UUID lives only here: `scripts/d1.js` (behind the `db:*` scripts and the Deploy workflow) reads it from this file. The account ID is also literal in `.github/workflows/backup-d1.yml`: changing the account means updating it there too.
- The file stores identity (`account_id`, `database_id`, names), never access: secrets go to `wrangler secret`, `.dev.vars` or GitHub Secrets.
- R2 is never public: no public URL, no domain on the bucket.
