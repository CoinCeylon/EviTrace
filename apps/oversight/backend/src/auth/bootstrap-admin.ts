import readline from "node:readline";
import "dotenv/config";
import { prisma } from "../config/database.js";
import { hashPassword } from "./password.js";

async function prompt(question: string, secret = false): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: secret ? undefined : process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  const fullName = await prompt("Full name: ");
  const email = (await prompt("Email: ")).toLowerCase();
  const password = await prompt("Temporary password (input will not be echoed if supported): ", true);
  if (fullName.length < 2 || !email.includes("@") || password.length < 12) {
    throw new Error("Invalid bootstrap details.");
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new Error("Refusing to overwrite an existing user.");
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { fullName, email, passwordHash, role: "ADMIN", isActive: true },
    select: { id: true, fullName: true, email: true, role: true, isActive: true },
  });
  await prisma.oversightAuditLog.create({
    data: { userId: user.id, action: "BOOTSTRAP_ADMIN_CREATED", target: user.id, outcome: "SUCCESS" },
  });
  console.log(`Administrator bootstrap created for ${user.email}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Bootstrap failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
