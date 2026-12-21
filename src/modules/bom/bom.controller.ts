import { Request, Response } from "express";

/** Lets the BOM Portal (and deploy checks) confirm the BOM API is reachable and allowed. */
export const getBomStatus = (_req: Request, res: Response) => {
  res.json({ success: true, module: "bom" });
};
