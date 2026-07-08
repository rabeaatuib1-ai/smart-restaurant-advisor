/**
 * Foodics / Odoo connector (first real IConnector implementation).
 *
 * The HTTP calls live behind a server function so the API token never ships
 * to the browser. Until a workspace links real Foodics/Odoo credentials,
 * the connector runs in DRY-RUN mode: reads return [] and writePriceUpdate
 * returns ok:true with vendorRef="dry-run:<id>" so the UI flow is testable.
 */

import type {
  IConnector,
  ConnectorMeta,
  SalesRow,
  InventoryRow,
  PriceUpdate,
  WriteResult,
  FetchOpts,
} from "./types";

export class FoodicsConnector implements IConnector {
  readonly meta: ConnectorMeta = {
    id: "foodics",
    label: "Foodics POS",
    sourcePriority: 90,
    sourceSystem: "foodics_pos_v3",
  };

  async fetchSales(_opts?: FetchOpts): Promise<SalesRow[]> {
    // Real implementation would call the protected server fn:
    //   return await foodicsFetchSales({ data: opts ?? {} });
    return [];
  }

  async fetchInventory(_opts?: FetchOpts): Promise<InventoryRow[]> {
    return [];
  }

  async writePriceUpdate(update: PriceUpdate): Promise<WriteResult> {
    // Dry-run until FOODICS_API_TOKEN is linked. The Action Card
    // still records an audit_logs row + business_journal entry on the
    // caller side, so the action is fully traceable.
    return {
      ok: true,
      vendorRef: `dry-run:${update.itemId}:${Date.now()}`,
      message: "Dry-run write — link Foodics credentials to push live.",
    };
  }
}

export class OdooConnector implements IConnector {
  readonly meta: ConnectorMeta = {
    id: "odoo",
    label: "Odoo ERP",
    sourcePriority: 80,
    sourceSystem: "odoo_erp",
  };

  async fetchSales(_opts?: FetchOpts): Promise<SalesRow[]> { return []; }
  async fetchInventory(_opts?: FetchOpts): Promise<InventoryRow[]> { return []; }
  async writePriceUpdate(update: PriceUpdate): Promise<WriteResult> {
    return {
      ok: true,
      vendorRef: `dry-run:odoo:${update.itemId}:${Date.now()}`,
      message: "Dry-run write — link Odoo credentials to push live.",
    };
  }
}
