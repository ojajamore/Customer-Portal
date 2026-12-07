# BM product list - normalised catalogue

Source: `product_list/product_list.xlsx`, sheet `REPORT 2` (4,168 rows x 2 columns: `product_name`, `group_name`).

This catalogue is now imported by the application. The migration
`backend/database/migrations/20261207000200_seed_demand_groups.js` reads
`backend/database/imports/bm-products.json`, which was generated from
`product_list_import_preview.csv`. The CSVs and Markdown files in this folder are the
review/audit trail; the application does not read them directly.

## What was normalised

Pack-size and pack-count tokens were removed from `product_name` so that size variants
of the same product collapse into one row:

- weights/volumes: `400G`, `1KG`, `500ML`, `1.5L`, `3Ltr`, `75CL`, `4-9KG`, `1 LITRE`, `1LTR`, ...
- pack counts: `2PC`, `12PCS`, `4PAIRS`, `70PCS`, `X3`, ...
- whitespace, stray brackets, dangling separators, corrupted characters

`normalized_name` is produced with the same rules as
`backend/src/services/normalization.ts`, so it is the exact key stored in
`product_demand_groups.normalized_name`.

Final counts:

- 4,168 source rows
- 2,899 rows changed by normalisation
- 409 duplicate rows collapsed
- 3,759 unique product + BM-group pairs
- **3,752 distinct products** (7 products are listed under two BM groups; the first group wins)
- 820 rows needing review (kept for audit, not blocking the seed)
- 3,752 unique `normalized_name` keys, all lower-case alphanumeric/spaces

## Portal category mapping

The BM group is used as the portal category, with the agreed naming changes:

| Source BM group | Portal category |
| --- | --- |
| `GROCERIES` | Groceries |
| `COSMETICS` | Cosmetics |
| `TOILETORIES` | Toiletries |
| `HOUSEHOLD/ELECTRONICS` | Household & Electronics |
| `DRINKS` | Drinks |
| `LIQUOR & WINE` | Liquor & Wine |
| `BOUTIQUE` | Apparel & Accessories |
| `MOTHERCARE/TOYS` | Baby Care and Toys |
| `ZGroup 49` | Baby Care and Toys |
| `STATIONERY` | Stationery |
| `BUTCHERY/FARM MARKET` | Butchery & Farm Market |
| `BAKERY` | Bakery |
| `RTC/FOC` | Reduced To Clear & FOC |
| `DOG/CAT` | Pet |
| `HAMPERS` | Hampers |
| `Not Grouped` | Groceries |

The old 23 pilot categories were deactivated (not deleted) by
`20261207000100_replace_product_categories.js`. Historical submissions keep their old
category text until reassigned; the public form now shows only these 14 categories.

## Files

| File | Use |
| --- | --- |
| `product_list_import_preview.csv` | Final import candidate: 3,752 rows with `canonical_name`, `normalized_name`, blank `brand`, mapped `category`, source group, variant count and notes. |
| `product_list_normalized.csv` | Every source row with cleaned name, key, removed tokens and duplicate count. Audit trail. |
| `product_list_deduped.csv` | One row per cleaned product per BM group. |
| `product_list_products.csv` | One row per product across groups, with a multi-group conflict flag. |
| `product_list_review.csv` | 820 rows held for human review. The seed uses the cleaned result, but these remain available for QA. |
| `product_list_category_mapping_final.csv` | Authoritative 14-source-group -> portal-category mapping. |
| `product_list_category_mapping.csv` | Earlier draft. Superseded by `_final.csv`; it was open in Excel when the final names were written, so it was left untouched. |
| `product_list_summary.md` | Counts, group table and sample size removals. |

## Data-quality notes

- No brand column exists in the source. `brand` is blank, so the matcher's brand boost (`+0.08`) will not fire for seeded groups.
- 7 products appear under two BM groups; the import uses the first group and records the conflict in `notes`.
- `ZGroup 49` (Molfix baby pants) and `Not Grouped` (Jacob's crackers) were folded into Baby Care and Toys / Groceries as agreed.
- 727 cleaned names still contain meaningful digits (`SIZE3`, `2IN1`, `AA4`, `070-WS`), not missed weights.
- The application's own normaliser does not strip `CL`, `LITRE`, `LTR` or `GRAM`, so a customer typing `1Litre` keeps that text in their submission's `normalized_name`. This can slightly lower the similarity score against the cleaned group names.

## Automation after import

- Demand groups are seeded automatically on Strapi startup by the migration; no manager action is needed.
- Match suggestions are generated automatically by the existing `match-suggestions` cron (`*/5 * * * *`) and immediately after a new non-replayed submission. The matcher only scans submissions with `match_processed_at IS NULL`, uses the `pg_trgm` GIN indexes, scores with `MATCH_THRESHOLD` default `0.5`, and creates at most 3 suggestions per run.
- The seed migration cleared `match_processed_at` once for existing product submissions so the running matcher re-checks them.
- Managers still confirm/reject suggestions in the review queue; high-confidence matches are not auto-linked.
- `getProductsAnalytics` now returns only groups with `submissionCount > 0`, capped at 50, and the Demand ranking UI paginates at 20 rows. This prevents the 3,752 seeded groups from flooding the ranking table or its JSON payload.
