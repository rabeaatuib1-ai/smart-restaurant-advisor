import type { IConnector, ConnectorId } from "./types";
import { FoodicsConnector, OdooConnector } from "./foodics";

const REGISTRY: Partial<Record<ConnectorId, IConnector>> = {
  foodics: new FoodicsConnector(),
  odoo: new OdooConnector(),
};

/**
 * Returns the active write-back connector. For now we default to Foodics;
 * a future workspace setting (`profiles.active_connector`) can override.
 */
export function getActiveConnector(preferred?: ConnectorId): IConnector {
  if (preferred && REGISTRY[preferred]) return REGISTRY[preferred]!;
  return REGISTRY.foodics!;
}

export function listConnectors(): IConnector[] {
  return Object.values(REGISTRY).filter(Boolean) as IConnector[];
}
