/**
 * Unified Sync Engine — Adapter Registry
 *
 * Adding a new POS = drop a new `IAdapter` into ADAPTERS. The engine never
 * changes. Each adapter implements:
 *   - validateConnection() — credential smoke test
 *   - fetchData()          — pull a normalized batch
 *   - parseWebhook()       — convert vendor push payload → normalized rows
 *
 * Output is always `NormalizedRow[]` so dataset-aggregator can consume it
 * regardless of which POS it came from.
 */

export type AdapterId =
  | "loyverse"
  | "foodics"
  | "odoo"
  | "square"
  | "toast"
  | "custom";

export interface AdapterMeta {
  id: AdapterId;
  label: string;
  sourcePriority: number;      // 90 = POS, 80 = ERP, 50 = generic
  needsBaseUrl: boolean;
  needsApiKey: boolean;
  needsWebhookSecret: boolean;
  docsUrl?: string;
}

/**
 * Adapter credentials — what we read out of `integration_configs` for a run.
 * Decryption (api_key_encrypted → apiKey) happens server-side before this
 * struct is built.
 */
export interface AdapterCredentials {
  baseUrl?: string;
  apiKey?: string;
  webhookSecret?: string;
  settings?: Record<string, unknown>;
}

/**
 * NormalizedRow — the ONE shape every adapter must emit so the
 * dataset-aggregator and metrics layer stay vendor-agnostic.
 */
export interface NormalizedRow {
  date: string;                  // ISO YYYY-MM-DD
  branch?: string | null;
  category?: string | null;
  itemName?: string | null;
  sku?: string | null;
  quantity?: number | null;
  revenue?: number | null;
  cost?: number | null;
  waste?: number | null;
  currency?: string | null;
  vendorRef?: string | null;     // upstream order/transaction id
  raw?: Record<string, unknown>; // original row, kept for audit/lineage
}

export interface FetchOpts {
  from?: string; // ISO date
  to?: string;   // ISO date
  branch?: string;
}

export interface ValidationResult {
  ok: boolean;
  message?: string;
  detectedBranches?: string[];
}

export interface IAdapter {
  readonly meta: AdapterMeta;
  validateConnection(creds: AdapterCredentials): Promise<ValidationResult>;
  fetchData(creds: AdapterCredentials, opts?: FetchOpts): Promise<NormalizedRow[]>;
  parseWebhook(payload: unknown, creds: AdapterCredentials): NormalizedRow[];
}

// ───────────────────────── helpers ─────────────────────────
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

const str = (v: unknown): string | null =>
  typeof v === "string" && v.length ? v : null;

const isoDate = (v: unknown): string => {
  if (typeof v === "string") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
};

// ───────────────────────── adapters ─────────────────────────
/**
 * Vendors expose different field names; we map them once here. New POS?
 * Add a new adapter object below and register it in ADAPTERS.
 */
function makeRestAdapter(meta: AdapterMeta, fieldMap: {
  date: string[]; branch?: string[]; item?: string[]; category?: string[];
  sku?: string[]; qty?: string[]; revenue: string[]; cost?: string[];
  waste?: string[]; currency?: string[]; ref?: string[];
}): IAdapter {
  const pick = (row: Record<string, unknown>, keys?: string[]): unknown => {
    if (!keys) return undefined;
    for (const k of keys) if (row[k] !== undefined) return row[k];
    return undefined;
  };

  const normalize = (rows: unknown[]): NormalizedRow[] =>
    rows.filter(isObj).map((r) => ({
      date: isoDate(pick(r, fieldMap.date)),
      branch: str(pick(r, fieldMap.branch)),
      itemName: str(pick(r, fieldMap.item)),
      category: str(pick(r, fieldMap.category)),
      sku: str(pick(r, fieldMap.sku)),
      quantity: num(pick(r, fieldMap.qty)),
      revenue: num(pick(r, fieldMap.revenue)),
      cost: num(pick(r, fieldMap.cost)),
      waste: num(pick(r, fieldMap.waste)),
      currency: str(pick(r, fieldMap.currency)) ?? "SAR",
      vendorRef: str(pick(r, fieldMap.ref)),
      raw: r,
    }));

  return {
    meta,
    async validateConnection(creds) {
      if (meta.needsBaseUrl && !creds.baseUrl) return { ok: false, message: "Missing base URL" };
      if (meta.needsApiKey && !creds.apiKey) return { ok: false, message: "Missing API key" };
      // Real network probes would happen in a server fn; client-side we just
      // verify the credential shape is complete.
      return { ok: true, message: "Credentials look complete (dry-run validation)" };
    },
    async fetchData(_creds, _opts) {
      // Live HTTP belongs in a server function (createServerFn) so the
      // api key never reaches the browser. Return [] here so the UI flow
      // is testable end-to-end.
      return [];
    },
    parseWebhook(payload) {
      if (Array.isArray(payload)) return normalize(payload);
      if (isObj(payload)) {
        const rows =
          (Array.isArray(payload.rows) && payload.rows) ||
          (Array.isArray(payload.data) && payload.data) ||
          (Array.isArray(payload.items) && payload.items) ||
          [payload];
        return normalize(rows as unknown[]);
      }
      return [];
    },
  };
}

const LoyverseAdapter = makeRestAdapter(
  { id: "loyverse", label: "Loyverse POS", sourcePriority: 90, needsBaseUrl: false, needsApiKey: true, needsWebhookSecret: true, docsUrl: "https://developer.loyverse.com" },
  { date: ["receipt_date", "created_at"], branch: ["store_id", "store"], item: ["item_name", "name"], category: ["category_name"], sku: ["sku"], qty: ["quantity"], revenue: ["total_money", "total"], cost: ["cost_total"], currency: ["currency"], ref: ["receipt_number", "id"] },
);

const FoodicsAdapter = makeRestAdapter(
  { id: "foodics", label: "Foodics", sourcePriority: 90, needsBaseUrl: false, needsApiKey: true, needsWebhookSecret: true, docsUrl: "https://developers.foodics.com" },
  { date: ["business_date", "created_at"], branch: ["branch_id", "branch"], item: ["product_name", "name"], category: ["category_name"], sku: ["sku"], qty: ["quantity"], revenue: ["total", "total_amount"], cost: ["cost"], waste: ["wasted_quantity"], currency: ["currency"], ref: ["reference", "id"] },
);

const OdooAdapter = makeRestAdapter(
  { id: "odoo", label: "Odoo ERP", sourcePriority: 80, needsBaseUrl: true, needsApiKey: true, needsWebhookSecret: false, docsUrl: "https://www.odoo.com/documentation" },
  { date: ["date_order", "date"], branch: ["warehouse_id", "company_id"], item: ["product_name", "name"], category: ["categ_id"], sku: ["default_code"], qty: ["product_uom_qty", "qty"], revenue: ["price_total", "amount_total"], cost: ["purchase_price"], currency: ["currency_id"], ref: ["name", "id"] },
);

const SquareAdapter = makeRestAdapter(
  { id: "square", label: "Square", sourcePriority: 90, needsBaseUrl: false, needsApiKey: true, needsWebhookSecret: true, docsUrl: "https://developer.squareup.com" },
  { date: ["created_at"], branch: ["location_id"], item: ["name"], category: ["category"], sku: ["sku"], qty: ["quantity"], revenue: ["total_money.amount", "gross_sales_money"], cost: ["total_tax_money"], currency: ["currency"], ref: ["id"] },
);

const ToastAdapter = makeRestAdapter(
  { id: "toast", label: "Toast POS", sourcePriority: 90, needsBaseUrl: true, needsApiKey: true, needsWebhookSecret: true, docsUrl: "https://doc.toasttab.com" },
  { date: ["businessDate", "openedDate"], branch: ["restaurantGuid"], item: ["itemName", "name"], category: ["salesCategory"], sku: ["itemSku"], qty: ["quantity"], revenue: ["netAmount", "totalAmount"], cost: ["costPrice"], currency: ["currency"], ref: ["guid", "checkGuid"] },
);

/**
 * Custom adapter — used when the user pastes their own endpoint contract.
 * The user-supplied field mapping comes from `settings.field_map` and is
 * resolved at runtime, so a "Custom" integration is a real first-class
 * adapter, not a special case.
 */
const CustomAdapter: IAdapter = {
  meta: { id: "custom", label: "Custom / Manual", sourcePriority: 50, needsBaseUrl: true, needsApiKey: false, needsWebhookSecret: true },
  async validateConnection(creds) {
    if (!creds.baseUrl && !creds.webhookSecret) return { ok: false, message: "Provide at least a base URL or webhook secret" };
    return { ok: true, message: "Custom integration ready" };
  },
  async fetchData() { return []; },
  parseWebhook(payload, creds) {
    const map = (creds.settings?.field_map ?? {}) as Record<string, string[]>;
    const def = (k: string, fallback: string[]) => map[k] ?? fallback;
    const fm = {
      date: def("date", ["date", "created_at"]),
      branch: def("branch", ["branch"]),
      item: def("item", ["item", "name"]),
      category: def("category", ["category"]),
      sku: def("sku", ["sku"]),
      qty: def("qty", ["quantity", "qty"]),
      revenue: def("revenue", ["revenue", "total"]),
      cost: def("cost", ["cost"]),
      waste: def("waste", ["waste"]),
      currency: def("currency", ["currency"]),
      ref: def("ref", ["id", "ref"]),
    };
    return makeRestAdapter(this.meta, fm).parseWebhook(payload, creds);
  },
};

// ───────────────────────── registry ─────────────────────────
export const ADAPTERS: Record<AdapterId, IAdapter> = {
  loyverse: LoyverseAdapter,
  foodics: FoodicsAdapter,
  odoo: OdooAdapter,
  square: SquareAdapter,
  toast: ToastAdapter,
  custom: CustomAdapter,
};

export function getAdapter(id: string): IAdapter {
  return ADAPTERS[(id as AdapterId)] ?? CustomAdapter;
}

export function listAdapters(): IAdapter[] {
  return Object.values(ADAPTERS);
}

// ───────────────────────── engine ─────────────────────────
export interface SyncResult {
  adapter: AdapterId;
  rowsFetched: number;
  rows: NormalizedRow[];
  sourcePriority: number;
  startedAt: string;
  finishedAt: string;
  ok: boolean;
  message?: string;
}

/**
 * Runs a fetch through a chosen adapter and returns normalized rows ready
 * for `dataset-aggregator`. Persistence + audit is owned by the caller.
 */
export async function runSync(
  adapterId: string,
  creds: AdapterCredentials,
  opts?: FetchOpts,
): Promise<SyncResult> {
  const adapter = getAdapter(adapterId);
  const startedAt = new Date().toISOString();
  try {
    const validation = await adapter.validateConnection(creds);
    if (!validation.ok) {
      return { adapter: adapter.meta.id, rowsFetched: 0, rows: [], sourcePriority: adapter.meta.sourcePriority, startedAt, finishedAt: new Date().toISOString(), ok: false, message: validation.message };
    }
    const rows = await adapter.fetchData(creds, opts);
    return { adapter: adapter.meta.id, rowsFetched: rows.length, rows, sourcePriority: adapter.meta.sourcePriority, startedAt, finishedAt: new Date().toISOString(), ok: true };
  } catch (e) {
    return { adapter: adapter.meta.id, rowsFetched: 0, rows: [], sourcePriority: adapter.meta.sourcePriority, startedAt, finishedAt: new Date().toISOString(), ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Parse + normalize an inbound webhook payload using the right adapter.
 * Pure function — safe to call from the webhook route handler.
 */
export function normalizeWebhook(
  adapterId: string,
  payload: unknown,
  creds: AdapterCredentials = {},
): NormalizedRow[] {
  return getAdapter(adapterId).parseWebhook(payload, creds);
}
