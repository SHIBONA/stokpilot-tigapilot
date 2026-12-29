import { handleSupplierHub } from "../../lib/supplier-hub/handler";

/**
 * Supplier Hub permanen (port kontrak FastAPI services/supplier-hub/main.py ke Netlify Function).
 * URL publik: https://stokpilot-tigapilot.netlify.app/supplier-hub
 * (set SUPPLIER_HUB_URL ke URL itu di env Netlify; X-API-Key = SUPPLIER_HUB_API_KEY).
 */
export default async function handler(request: Request): Promise<Response> {
  return handleSupplierHub(request);
}

export const config = {
  path: "/supplier-hub/*",
};
