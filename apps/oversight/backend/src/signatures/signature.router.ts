import { Router } from "express";
import {
  getEventSignature,
  getEvidenceSignatures,
  getSignatureKeys,
} from "./signature.controller.js";

const signatureRouter = Router();

signatureRouter.get("/keys", getSignatureKeys);
signatureRouter.get("/evidence/:evidenceId", getEvidenceSignatures);
signatureRouter.get("/events/:eventId", getEventSignature);

export default signatureRouter;
