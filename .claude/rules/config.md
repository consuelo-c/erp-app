---
paths:
  - 'wrangler.jsonc'
  - 'cloudflare.config.ts'
---

# Config rules

- Identifiers come from the CLI's output or `wrangler d1 info`, never from memory; after editing, run `npm run typecheck` (it regenerates `.cloudflare/types`); `cloudflare.config.ts` and `wrangler.jsonc` name the same Worker, account, database and bucket (a test checks it).
- The file stores identity (`account_id`, `database_id`, names), never access: secrets go to `wrangler secret`, `.dev.vars` or GitHub Secrets.
- R2 is never public: no public URL, no domain on the bucket.
