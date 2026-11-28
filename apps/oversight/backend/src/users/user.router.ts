import { Router } from "express";
import { getUserDetail, getUsers, patchUser, postUser } from "./user.controller.js";
import { requireMutationSafety } from "../auth/auth.middleware.js";

const userRouter = Router();

userRouter.get("/", getUsers);
userRouter.get("/:userId", getUserDetail);
userRouter.post("/", requireMutationSafety, postUser);
userRouter.patch("/:userId", requireMutationSafety, patchUser);

export default userRouter;
