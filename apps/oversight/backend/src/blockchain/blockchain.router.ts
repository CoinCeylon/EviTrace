import { Router } from "express";
import {
  getBlockchainStatusHandler,
  getBlockchainTransactions,
  getEvidenceBlockchain,
  getEventBlockchain,
} from "./blockchain.controller.js";

const blockchainRouter = Router();

blockchainRouter.get("/status", getBlockchainStatusHandler);
blockchainRouter.get("/transactions", getBlockchainTransactions);
blockchainRouter.get("/evidence/:evidenceId", getEvidenceBlockchain);
blockchainRouter.get("/events/:eventId", getEventBlockchain);

export default blockchainRouter;
