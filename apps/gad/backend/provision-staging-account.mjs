import { readFileSync } from "node:fs";
import { openPersistentStaging } from "./blockchain/staging-persistence.mjs";
process.umask(0o077);
const userId = process.argv[2];
if (process.argv.length !== 3 || !/^[A-Z0-9_-]{4,50}$/.test(userId || "")) {
    throw new Error("Usage: provide one approved user ID, password on stdin");
}
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 200) throw new Error("Password length must be 12–200 characters");
const persistent = openPersistentStaging({ postgresUrl:process.env.GAD_POSTGRES_URL, directory: process.env.GAD_CARDANO_DATA_DIR || undefined });
try {
    persistent.provisionAccount({ userId, password });
    console.log("Provisioned approved account:", userId);
} finally { persistent.close(); }
