/**
 * Unified Integration SDK — IConnector
 *
 * Every external system (Foodics POS, Odoo ERP, future Lightspeed/Square...)
 * implements this contract so the rest of the app stays vendor-agnostic.
 *
 * The connector layer is what populates `datasets` rows with the correct
 * `source_system` + `source_priority` (see migration in Phase 1 hardening).
 */

export type ConnectorId = "foodics" | "odoo" | "manual" | "upload";

export interface ConnectorMeta {
  id: ConnectorId;
  label: string;
  sourcePriority: number; // 90=POS, 80=Accounting, 50=Upload, 30=Manual
  sourceSystem: string;   // free-form, e.g. "foodics_pos_v3"
}

export interface SalesRow {
  date: string;            // ISO YYYY-MM-DD
  branch?: string | null;
  itemName?: string | null;
  category?: string | null;
  quantity: number;
  revenue: number;
  cost?: number | null;
}

export interface InventoryRow {
  itemName: string;
  sku?: string | null;
  branch?: string | null;
  onHand: number;
  unitCost?: number | null;
  reorderLevel?: number | null;
}

export interface PriceUpdate {
  itemId: string;          // vendor-side identifier
  itemName?: string;
  oldPrice?: number;
  newPrice: number;
  currency?: string;       // default "SAR"
  reason?: string;         // human-readable, persisted in audit log
}

export interface WriteResult {
  ok: boolean;
  vendorRef?: string;      // id returned by the POS/ERP after write
  message?: string;
}

export interface FetchOpts {
  from?: string;           // ISO date
  to?: string;             // ISO date
  branch?: string;
}

export interface IConnector {
  readonly meta: ConnectorMeta;

  /** Pull sales transactions in the given window. */
  fetchSales(opts?: FetchOpts): Promise<SalesRow[]>;

  /** Pull current inventory snapshot. */
  fetchInventory(opts?: FetchOpts): Promise<InventoryRow[]>;

  /**
   * Push a price change back to the vendor system.
   * MUST be guarded upstream by: (1) role check, (2) audit log, (3) user confirmation.
   */
  writePriceUpdate(update: PriceUpdate): Promise<WriteResult>;
}
