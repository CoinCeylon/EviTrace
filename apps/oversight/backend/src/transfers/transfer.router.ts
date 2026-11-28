import { Router } from "express";
import {
  getTransfer,
  getTransfers,
  getTransfersSummary,
} from "./transfer.controller.js";

const transferRouter = Router();

transferRouter.get("/summary", getTransfersSummary);
transferRouter.get("/", getTransfers);
transferRouter.get("/:transferId", getTransfer);

export default transferRouter;
