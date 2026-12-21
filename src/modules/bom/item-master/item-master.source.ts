// Read-only access to the Item Master database (SQL Server), where items and rates are approved.
import * as fs from "fs";
import * as path from "path";
import { BomError } from "../shared/bom.error";

// Required without @types/mssql: those types do not compile with this project's TypeScript target.
const sql = require("mssql");

export interface SourceUom {
  code: string;
  name: string;
}

export interface SourceItem {
  itemCode: string;
  name: string;
  itemClass: string | null;
  itemGroup: string | null;
  unit: string | null;
}

export interface SourcePrice {
  sourceId: number;
  itemCode: string;
  unit: string;
  price: number;
  fluctuationRate: number | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

const LIVE_PRICE = "p.lifecycle_status = 'ACTIVE' AND p.archived_at IS NULL";

// Only uploaded items are approved ones; the other statuses are still requests.
const ITEMS = `
  SELECT i.number AS itemCode, CAST(i.description AS NVARCHAR(MAX)) AS name, cl.name AS itemClass, g.name AS itemGroup,
         COALESCE(base.approved_uom, NULLIF(i.inventory_uom, '')) AS unit
  FROM dbo.items i
  LEFT JOIN dbo.item_classes cl ON CAST(cl.code AS NVARCHAR(50)) = i.ItemClass
  LEFT JOIN dbo.item_groups g ON CAST(g.code AS NVARCHAR(50)) = i.ItemGroup
  OUTER APPLY (
    SELECT TOP 1 p.approved_uom FROM dbo.general_price_list p
    WHERE p.item_id = i.id AND ${LIVE_PRICE}
    ORDER BY CASE WHEN p.is_base_uom = 1 THEN 0 ELSE 1 END, p.effective_at DESC
  ) base
  WHERE i.status IN ('uploaded', 'sp_uploaded') AND ISNULL(i.number, '') <> ''`;

const PRICES = `
  SELECT p.id AS sourceId, p.item_code_snapshot AS itemCode, p.approved_uom AS unit, p.approved_price AS price,
         p.allowed_fluctuation_rate AS fluctuationRate, COALESCE(p.effective_at, p.created_at) AS effectiveFrom,
         COALESCE(p.actual_supersession_date, p.original_end_at) AS effectiveTo
  FROM dbo.general_price_list p
  WHERE ${LIVE_PRICE} AND p.approved_price IS NOT NULL AND p.approved_uom IS NOT NULL`;

const UOMS = "SELECT uom_code AS code, uom_name AS name FROM dbo.uoms";

export interface ItemMasterData {
  items: SourceItem[];
  prices: SourcePrice[];
  uoms: SourceUom[];
  /** "database" is the real Item Master; "sample" is the test file in data/. */
  source: "database" | "sample";
}

// Relative to the working directory (the backend folder, also under PM2), so it needs no build step.
const SAMPLE_FILE = path.join(process.cwd(), "data", "bom-item-master.sample.json");

/**
 * Test data, used only while the Item Master database is not configured. Once it is, the database
 * wins and a sync switches the sample items off like any item that left the source.
 */
function readSample(): ItemMasterData | null {
  if (!fs.existsSync(SAMPLE_FILE)) return null;
  const file = JSON.parse(fs.readFileSync(SAMPLE_FILE, "utf-8"));
  const prices: SourcePrice[] = (file.prices ?? []).map((price: any) => ({
    ...price,
    effectiveFrom: new Date(price.effectiveFrom),
    effectiveTo: price.effectiveTo ? new Date(price.effectiveTo) : null,
  }));
  return { items: file.items ?? [], prices, uoms: file.uoms ?? [], source: "sample" };
}

export async function readItemMaster(): Promise<ItemMasterData> {
  const { ITEM_MASTER_DB_HOST, ITEM_MASTER_DB_PORT, ITEM_MASTER_DB_NAME, ITEM_MASTER_DB_USER, ITEM_MASTER_DB_PASSWORD } = process.env;
  if (!ITEM_MASTER_DB_HOST || !ITEM_MASTER_DB_NAME || !ITEM_MASTER_DB_USER || !ITEM_MASTER_DB_PASSWORD) {
    const sample = readSample();
    if (sample) return sample;
    throw new BomError("The Item Master database is not configured on this server.", 503);
  }

  const pool = new sql.ConnectionPool({
    server: ITEM_MASTER_DB_HOST,
    port: Number(ITEM_MASTER_DB_PORT || 1433),
    database: ITEM_MASTER_DB_NAME,
    user: ITEM_MASTER_DB_USER,
    password: ITEM_MASTER_DB_PASSWORD,
    // Local containers use a self-signed certificate. Turn this on only for those.
    options: { encrypt: true, trustServerCertificate: process.env.ITEM_MASTER_DB_TRUST_CERT === "true", readOnlyIntent: true },
  });

  try {
    await pool.connect();
    return { items: (await pool.request().query(ITEMS)).recordset, prices: (await pool.request().query(PRICES)).recordset, uoms: (await pool.request().query(UOMS)).recordset, source: "database" };
  } catch (error) {
    console.error("Item Master read failed:", error);
    throw new BomError("Could not read the Item Master database. Check that it is running.", 502);
  } finally {
    await pool.close().catch(() => undefined);
  }
}
