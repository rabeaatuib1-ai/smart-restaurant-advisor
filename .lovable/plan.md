
# Wave 13.2 — Stabilization: One Financial Truth

Goal: fix the split between the AI engine (which sees the uploaded rows) and the Financial engine (Revenue = 0, COGS coverage = 0%) by making every module read the **same** normalized Unified Financial Model, and by auto-detecting/auto-tagging uploads so a user upload can never silently be routed to "other".

## Root cause (from the code)

- `src/lib/dataset-aggregator.ts` only counts a dataset as revenue when its tag is `sales`/`menu_sales`, and as COGS when tag is `procurement`/`cogs`. Anything tagged `other` (the default) contributes **zero** to Revenue / Profit / Coverage, even though the AI's product/Pareto layer iterates rows by `item` and still "sees" the file. That is exactly the reported contradiction.
- `src/lib/cost-coverage.ts` matches SKUs by exact `item` string only — no trim, case-fold, or ProductCode/SKU alias — so a Cost file with slightly different names shows 0% coverage.
- There is no post-upload validation summary surfaced to the user, so a mis-tagged upload silently drops out of the Financial Engine.

## Scope

Data plumbing + one new page. No changes to AI reasoning, no new backend tables. Reuses existing `datasets.summary.tags` and `parsed_data`.

## Changes

### 1. Auto-detect data type on parse — `src/lib/parse-file.ts`
Add `detectDataType(mappedColumns, rows)` returning `sales | cogs | procurement | expenses | menu_sales | other` from column signals (revenue+quantity+item → sales; cost/procurement dominant, no revenue → cogs/procurement; vendor+dueDate → procurement). Emit `summary.suggestedDataType` and `summary.detectionConfidence`.

### 2. Upload wizard applies detection — `src/routes/_authenticated/ingest.tsx`
Default the `data_type` selector to `summary.suggestedDataType` instead of `other`, show a "Detected as Sales — change?" chip, and block save when detection is `other` + confidence low (force the user to pick). Prevents silent mis-tagging.

### 3. Unified Financial Model as the single read path — `src/lib/unified-model.ts`
Add `buildUnifiedFinancialModel(datasets, opts)` returning:
```
{ revenue, cogs, grossProfit, grossMarginPct, quantity, avgSellingPrice,
  topProducts, timeseries, coverage:{ revenuePct, costPct, mappingPct },
  productMap: Map<sku, { revenue, qty, unitCost|null, matched:boolean }>,
  integrity: { totalRows, importedRows, rejectedRows, duplicateRows,
               missingRequired, invalidValues, aiReadinessScore } }
```
This becomes the one function every dashboard/KPI/command panel calls. `aggregate()` in `dataset-aggregator.ts` is rewritten as a thin wrapper over it (keeps existing call sites working).

### 4. Robust product mapping — new `src/lib/product-mapping.ts`
`normalizeSku(s)` (trim, collapse whitespace, case-fold, strip punctuation) + alias table pulled from `sku_catalog`. Used by:
- `computeCostCoverage` (fixes 0% coverage on near-matches)
- `buildUnifiedFinancialModel.productMap`
- SKU intelligence panel

Reports `duplicateSkus`, `missingKeys`, `unmatchedCostRows` for the Integrity Center.

### 5. Data Integrity Center — new route `src/routes/_authenticated/integrity.tsx`
Per-dataset card:
- Total / imported / rejected / duplicate rows
- Mapping success %
- Revenue coverage %, Cost coverage %
- Missing required fields, invalid values
- Financial model status (`in_model` / `excluded` + reason)
- AI Readiness score (0–100)

Global banner: "Unified Model status: Revenue ✓ / COGS ✗ — upload Cost to unlock margin". Link from dashboard header + Command Center.

### 6. Point every consumer at the unified model
Rewire (read-only refactor, no logic change) so these read `buildUnifiedFinancialModel` instead of ad-hoc aggregations:
- `src/routes/_authenticated/dashboard.tsx` (Revenue / Profit / Coverage KPIs)
- `src/routes/_authenticated/command.tsx` (Command Cockpit)
- `src/components/financial-health-score.tsx`, `profitability-breakdown.tsx`, `cost-activation-panel.tsx`, `system-kpi-strip.tsx`

### 7. Regression tests — new `src/lib/__tests__/unified-model.test.ts`
Fixture: 3-row sales CSV + 3-row cost CSV. Assertions:
- sales upload → revenue > 0, quantity == sum, top product detected
- cost upload → cogs > 0, gross margin = (rev−cogs)/rev
- product mapping: case + whitespace variants still match
- Pareto: top product share matches AI panel
- AI-vs-Financial parity: `unifiedModel.revenue == aiPanel.totalSalesValue`
- Command cockpit reads the same model reference

Runs under existing `bunx vitest`.

## Technical details

- No DB migration. `datasets.summary.tags.data_type` stays authoritative; we just stop defaulting it to `other`.
- Backward compat: legacy datasets tagged `other` get re-classified on read via `detectDataType(summary.fnb.mappedColumns)` so already-uploaded files start contributing to Revenue immediately, without a re-upload.
- Pure functions in `src/lib/*`; UI changes limited to ingest wizard, new integrity route, and re-wiring consumer components to a single hook `useUnifiedFinancialModel()`.

## Out of scope

- No changes to AI reasoning, execution bridge, accountability, or auto-executor.
- No new Supabase tables; no changes to RLS.
- No CI wiring for the regression tests beyond the local `vitest` script.
