import { Request, Response } from "express";
import { BomError } from "./bom.error";

/** Same response shape and error handling for every BOM endpoint. */
export const handle = (action: (req: any) => Promise<unknown>, status = 200) => async (req: Request, res: Response) => {
  try {
    res.status(status).json({ success: true, data: await action(req) });
  } catch (error: any) {
    if (error instanceof BomError) {
      res.status(error.status).json({ success: false, message: error.message });
      return;
    }
    if (error?.code === "P2002") {
      res.status(409).json({ success: false, message: "That item code is already used." });
      return;
    }
    console.error("BOM request failed:", error);
    res.status(500).json({ success: false, message: "Something went wrong in the BOM Portal." });
  }
};
