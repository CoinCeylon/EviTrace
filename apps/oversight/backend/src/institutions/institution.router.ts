import { Router } from "express";
import {
  getInstitution,
  getInstitutionActivityHandler,
  getInstitutions,
} from "./institution.controller.js";

const institutionRouter = Router();

institutionRouter.get("/", getInstitutions);
institutionRouter.get("/:institutionId/activity", getInstitutionActivityHandler);
institutionRouter.get("/:institutionId", getInstitution);

export default institutionRouter;
