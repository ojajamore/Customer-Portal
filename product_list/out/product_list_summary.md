# Product list normalization summary

Source file: product_list.xlsx (sheet REPORT 2)
Source rows: 4168
Columns: product_name, group_name

## Result counts

| Measure | Value |
| --- | --- |
| Rows in source | 4168 |
| Rows with a pack size removed | 2899 |
| Distinct cleaned names | 3759 |
| Duplicate rows collapsed | 409 |
| Distinct products (ignoring group) | 3752 |
| Products listed in more than one group | 7 |
| Rows needing manual review | 820 |

## Groups (before -> after dedupe)

| BM group | Raw rows | Unique products |
| --- | --- | --- |
| Groceries | 1063 | 909 |
| Cosmetics | 917 | 880 |
| Toiletries | 487 | 423 |
| Household & Electronics | 386 | 384 |
| Drinks | 369 | 287 |
| Liquor & Wine | 289 | 261 |
| Apparel & Accessories | 183 | 183 |
| Baby Care and Toys | 157 | 126 |
| Stationery | 128 | 123 |
| Butchery & Farm Market | 103 | 98 |
| Bakery | 30 | 30 |
| Reduced To Clear & FOC | 27 | 26 |
| Pet | 20 | 20 |
| Hampers | 9 | 9 |

## Removed token samples

- `SHRIMP SPRING ROLLS 12PCS. 240G` -> `SHRIMP SPRING ROLLS`  (removed: 12PCS; 240G)
- `VANNILA SKY PARFUM 100ML` -> `VANNILA SKY PARFUM`  (removed: 100ML)
- `BINIOWAN SHEA BUTTER WITH CARROT OIL 250G` -> `BINIOWAN SHEA BUTTER WITH CARROT OIL`  (removed: 250G)
- `TUBBEE UNICORN COLA PARFUM 50ML` -> `TUBBEE UNICORN COLA PARFUM`  (removed: 50ML)
- `COSMO WHITENING FACE CREAM 125ML` -> `COSMO WHITENING FACE CREAM`  (removed: 125ML)
- `BLACK QPIUM SOUL DANCER FRAGRANCE MIST 250ML` -> `BLACK QPIUM SOUL DANCER FRAGRANCE MIST`  (removed: 250ML)
- `UKEBAY SUPER LACE BOND MELT SPRAY 180ML` -> `UKEBAY SUPER LACE BOND MELT SPRAY`  (removed: 180ML)
- `CADY STORM FOR WOMEN LINEN DRY 150ML` -> `CADY STORM FOR WOMEN LINEN DRY`  (removed: 150ML)
- `ROMANO CLASSIC DEODORANT BODYSPRAY 150ML` -> `ROMANO CLASSIC DEODORANT BODYSPRAY`  (removed: 150ML)
- `HOMIES ICE CREAM CHOCOLATE FLAVOURED 1L` -> `HOMIES ICE CREAM CHOCOLATE FLAVOURED`  (removed: 1L)
- `PRINGLES - SOUR CREAM AND ONION - 21G` -> `PRINGLES - SOUR CREAM AND ONION`  (removed: 21G)
- `FROLIC TOMATO KETCHUP BOTTLE -1KG` -> `FROLIC TOMATO KETCHUP BOTTLE`  (removed: 1KG)
- `NUTZY CHOCOLATE PEANUT SPREAD - 510G` -> `NUTZY CHOCOLATE PEANUT SPREAD`  (removed: 510G)
- `FUN SNAX CHEESE BALLS FAMILY PACK 15G` -> `FUN SNAX CHEESE BALLS FAMILY PACK`  (removed: 15G)
- `THREE CROWN MILK TIN (150G)` -> `THREE CROWN MILK TIN`  (removed: 150G)
- `CHEWING GUM PURE FRESH PURE BREATH 87.5G` -> `CHEWING GUM PURE FRESH PURE BREATH`  (removed: 87.5G)
- `TASTY CUBES CHICKEN FLAVOUR 80G` -> `TASTY CUBES CHICKEN FLAVOUR`  (removed: 80G)
- `AIR BAR MINI 2000 PUFFS- WATERMELON ICE 1PCS` -> `AIR BAR MINI 2000 PUFFS- WATERMELON ICE`  (removed: 1PCS)
- `ORIJIN SPIRIT MIXED DRINK 60CL` -> `ORIJIN SPIRIT MIXED DRINK`  (removed: 60CL)
- `8PM GRAIN BLENDED WHISKY 1LITRE` -> `8PM GRAIN BLENDED WHISKY`  (removed: 1LITRE)
- `MAGIC MOMENTS GRAIN VODKA 750ML` -> `MAGIC MOMENTS GRAIN VODKA`  (removed: 750ML)
- `MOMEASY STANDARD PP FEEDING BOTTLE 0m+ 120ml` -> `MOMEASY STANDARD PP FEEDING BOTTLE 0m+`  (removed: 120ml)
- `GLADE AIR FRESHENER ELEGANT JASMINE 300ML` -> `GLADE AIR FRESHENER ELEGANT JASMINE`  (removed: 300ML)
- `SAVLON ANTISEPTIC 2LITRE` -> `SAVLON ANTISEPTIC`  (removed: 2LITRE)
- `DETTOL ANTISEPTIC DISINFECTATNT- 250ML` -> `DETTOL ANTISEPTIC DISINFECTATNT`  (removed: 250ML)

## Files

- `product_list_import_preview.csv` - final import candidate (3,752 rows), also converted to `backend/database/imports/bm-products.json`.
- `product_list_normalized.csv` - every source row, with cleaned name, key and removed tokens.
- `product_list_deduped.csv` - one row per cleaned product per BM group.
- `product_list_products.csv` - one row per cleaned product across all groups.
- `product_list_review.csv` - 820 rows held for human review; not blocking the seed.
- `product_list_category_mapping_final.csv` - authoritative source-group to portal-category mapping. The older `product_list_category_mapping.csv` is superseded.
