---
paths:
  - 'src/lib/server/db/schema.ts'
  - 'migrations/**'
---

# Schema rules

- The app is launched (see **Launch** in `GLOSSARY.md`): `migrations/` is append-only. Never edit, delete or squash a migration already in it.
- A preference, not a hard rule: a value no list searches, filters or sorts by goes in the table's `attributes` JSON, validated with Zod, rather than a column of its own; a migration that already alters a table may move such columns there (copy, then drop). A column wins whenever it performs better or keeps the code simpler (SQL that sums or compares the value, for example): say why in the ticket.
- A migration that drops a column or a table, or runs `DELETE`, needs the developer's explicit approval in its ticket.
- A table recreation (drizzle's `__new_` copy, for example to add a CHECK) must copy every row; for `events`, it must also re-add the hand-written triggers that abort UPDATE and DELETE.
