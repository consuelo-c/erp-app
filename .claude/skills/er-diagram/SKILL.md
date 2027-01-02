---
name: er-diagram
description: Draws the app's entity-relationship diagram as an SVG from the Drizzle schema and the migrations. Use when asked for an ER diagram, a data model or database diagram, or to redraw it after a migration.
---

# ER diagram

The look lives in `scripts/render.py`: table boxes with a slate header, PK/FK/UQ badges, NN/null flags, crow's-foot ends, dashed purple logical links, grouped panels, stubs and a legend. You write a JSON **spec** (what's in the diagram and where), and the script draws it. To change the style, change the script; never hand-edit the SVG.

`examples/erp-app-0012.json` is the spec of the diagram after migration 0012. Start from it.

## Steps

1. **Ask where to save it.** If the request doesn't name a path, ask with AskUserQuestion before reading anything, offering `~/Downloads/erp-data-model.svg` first.
2. **Read the schema.** Read `src/lib/server/db/schema.ts`, then every file in `migrations/*.sql`, oldest first, so dropped tables and columns don't reach the diagram. Put today's date (`date +%F`) in the title and the newest migration's number in the subtitle. Done when every table and column in the schema is accounted for, and the migrations agree with it.
3. **Find the links.**
   - **Declared foreign keys** (`.references(...)`) are solid lines.
   - **Logical references** are dashed, with `"logical": true`: an `entity_type` + `entity_id` pair, or an id inside a JSON column (`order_items[].product_id`, `attributes.receivable_id`). Confirm each one in `src/lib/server/services/` before drawing it, and list any you inferred without confirming in the report.
   - **Ends:**
     - the FK side is `many0`, or `one0` when the FK column is also unique;
     - the referenced side is `one` when the FK is NOT NULL, `one0` when it's nullable.
4. **Write the spec.** Copy the example to a new directory outside the repo and edit it (the format is below). Keep the example's positions for the tables that didn't change, so the diagrams stay comparable over time. Put new tables in their domain's group, and grow the group and the canvas if needed.
5. **Render and fix.** Run `python3 -I scripts/render.py <spec.json> <out.svg>`. It prints a `layout:` line for every box that overlaps another or runs past the canvas; fix the spec until it prints none. Then run `xmllint --noout <out.svg>`.
6. **Look at it.** Run `scripts/preview.sh <out.svg> <tmp-dir>`. Quick Look crops every render to a square, so the script writes one PNG per square crop; Read each PNG it prints. Fix any line that runs through a box, any label covering another label or a crow's foot, and any route that's hard to follow, then render again. Done when every crop has been read after the last render and none shows a problem.
7. **Deliver.** Save the SVG at the destination from step 1 and keep the spec next to it, with the same name and `.json`, for the next redraw. Report the table, foreign-key and logical-link counts, and anything you simplified or inferred.

## The spec

```jsonc
{
	"title": "Banquetes Consuelo C — ERP data model (2027-01-01)",
	"subtitle": "Source: …",
	"width": 2040,
	"height": 1640,
	"groups": [
		{ "label": "Staff, login & hours", "x": 20, "y": 60, "w": 400, "h": 960, "labelOffset": 12 }
	],
	"tables": [
		{
			"name": "users",
			"x": 100,
			"y": 290,
			"audit": true,
			"columns": [
				["id", "integer", "pk"],
				["employee_id", "integer", "fk", "uq"],
				["active", "integer", "nn"]
			]
		}
	],
	"stubs": [
		{ "x": 1700, "y": 540, "w": 290, "h": 50, "title": "Any table (audited row)", "lines": ["…"] }
	],
	"relations": [
		{
			"path": [
				["sessions.left", "sessions.user_id"],
				[80, "sessions.user_id"],
				[80, "users.id"],
				["users.left", "users.id"]
			],
			"ends": ["many0", "one"],
			"label": "user_id",
			"labelSegment": 1
		}
	],
	"legend": { "x": 1300, "y": 1130, "w": 700, "h": 290, "notes": ["Audit row: …"] }
}
```

- **Tables** are 290 wide; each row is 18 high under a 30-high header. Column flags are `pk`, `fk`, `uq` and `nn`; without `nn` or `pk` the row reads `null`. `"audit": true` (the default) adds one row for `created_at/by · updated_at/by`; set it to `false` for `events`, which has none.
- **A path** is a list of orthogonal points, from the FK side to the referenced side. Each coordinate is a number or an anchor:
  - `x`: `"<table>.left"` or `"<table>.right"`;
  - `y`: `"<table>.<column>"` (the row's middle), `"<table>.top"` or `"<table>.bottom"`.

  Run vertical segments through the gaps between the columns of tables, each on its own `x`.

- **Ends** are `many0`, `many`, `one`, `one0`, or `null` for no mark (a logical link's target side).
- **Labels** sit in the middle of segment `labelSegment` (0 by default), or at `labelAt: [x, y]`, adding `"end"` to right-align them against a line.
- **Stubs** are dashed boxes for the target of a polymorphic link (`events`, `notes`).
- **Groups** are drawn in upper case. `labelOffset` moves a label clear of a line.
