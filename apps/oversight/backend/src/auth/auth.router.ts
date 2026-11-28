import { Router } from "express";
import { login, logout, me } from "./auth.controller.js";
import { requireAuth, requireMutationSafety } from "./auth.middleware.js";

const authRouter = Router();

authRouter.post("/login", login);
authRouter.post("/logout", requireAuth, requireMutationSafety, logout);
authRouter.get("/me", requireAuth, me);

export default authRouter;
