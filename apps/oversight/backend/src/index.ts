import gadRouter from "./integrations/gad.router.js";
import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import { prisma } from "./config/database.js";
import dashboardRouter from "./dashboard/dashboard.router.js";
import institutionRouter from "./institutions/institution.router.js";
import evidenceRouter from "./evidence/evidence.router.js";
import custodyAuditRouter from "./custody-audit/custody-audit.router.js";
import transferRouter from "./transfers/transfer.router.js";
import signatureRouter from "./signatures/signature.router.js";
import blockchainRouter from "./blockchain/blockchain.router.js";
import cardanoSdkRouter from "./blockchain/cardano-sdk.router.js";
import alertRouter from "./alerts/alert.router.js";
import authRouter from "./auth/auth.router.js";
import { requireAuth, requirePermission } from "./auth/auth.middleware.js";
import userRouter from "./users/user.router.js";
import auditLogRouter from "./audit/audit.router.js";
import reportRouter from "./reports/report.router.js";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 4004);

app.use(helmet());

app.use(cors({
  origin: process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173",
  credentials: true,
}));

app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/dashboard", requireAuth, requirePermission("VIEW_OVERSIGHT"), dashboardRouter);
app.use("/api/institutions", requireAuth, requirePermission("VIEW_OVERSIGHT"), institutionRouter);
app.use("/api/evidence", requireAuth, requirePermission("VIEW_OVERSIGHT"), evidenceRouter);
app.use("/api/custody-audit", requireAuth, requirePermission("VIEW_OVERSIGHT"), custodyAuditRouter);
app.use("/api/transfers", requireAuth, requirePermission("VIEW_OVERSIGHT"), transferRouter);
app.use("/api/signatures", requireAuth, requirePermission("VIEW_OVERSIGHT"), signatureRouter);
app.use("/api/blockchain", requireAuth, requirePermission("VIEW_OVERSIGHT"), blockchainRouter);
app.use(
  "/api/cardano",
  requireAuth,
  requirePermission("VIEW_OVERSIGHT"),
  cardanoSdkRouter
);
app.use("/api/alerts", requireAuth, requirePermission("VIEW_OVERSIGHT"), alertRouter);
app.use("/api/users", requireAuth, requirePermission("MANAGE_USERS"), userRouter);
app.use("/api/audit-logs", requireAuth, requirePermission("VIEW_AUDIT_LOGS"), auditLogRouter);
app.use("/api/reports", requireAuth, requirePermission("VIEW_OVERSIGHT"), reportRouter);
app.use(
  "/api/integrations/gad",
  requireAuth,
  requirePermission("VIEW_OVERSIGHT"),
  gadRouter
);
// Application health check
app.get("/api/health", (_req, res) => {
  res.json({
    application: "EviTrace Oversight",
    status: "healthy",
    timestamp: new Date().toISOString()
  });
});

// Database health check
app.get("/api/health/database", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      database: "PostgreSQL",
      status: "connected"
    });
  } catch {
    res.status(503).json({
      database: "PostgreSQL",
      status: "disconnected"
    });
  }
});

// Serve the React frontend in production
if (process.env.NODE_ENV === "production") {
  const frontendPath = path.resolve(
    process.cwd(),
    "../frontend/dist"
  );

  app.use(express.static(frontendPath));

  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(frontendPath, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(
    `EviTrace Oversight API running on port ${PORT}`
  );
});