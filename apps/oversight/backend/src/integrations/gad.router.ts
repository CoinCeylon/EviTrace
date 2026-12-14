import { Router } from "express";
import { fetchGadEvidence } from "./gad.service.js";

const gadRouter = Router();

gadRouter.get("/evidence", async (_req, res) => {
  try {
    const data = await fetchGadEvidence();
    res.json(data);
  } catch {
    res.status(502).json({
      error: "Unable to retrieve GAD evidence.",
    });
  }
});

export default gadRouter;