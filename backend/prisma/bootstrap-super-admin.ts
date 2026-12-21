import { prisma, disconnectDatabase } from "../src/infrastructure/database.js";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const emailArgument = process.argv.slice(2).find((argument) => argument.startsWith("--email="))?.slice("--email=".length).trim().toLowerCase();
if (!emailArgument || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailArgument)) {
  throw new Error("Usage: npm run admin:bootstrap -- --email=existing-account@example.com");
}

try {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Super Admin bootstrap requires an interactive terminal for target confirmation.");
  const target = await prisma.user.findUnique({ where: { email: emailArgument }, select: { id: true, email: true, status: true, deletedAt: true, profile: { select: { displayName: true } } } });
  if (!target || target.status !== "ACTIVE" || target.deletedAt) throw new Error("The email must belong to an existing active account.");
  console.log(`Target account: ${target.profile?.displayName ?? "CommunityLink member"} (${target.email})`);
  const prompt = createInterface({ input: stdin, output: stdout });
  let confirmation: string;
  try {
    confirmation = await prompt.question("Type the exact account email to confirm Super Admin bootstrap: ");
  } finally {
    prompt.close();
  }
  if (confirmation.trim().toLowerCase() !== target.email?.toLowerCase()) throw new Error("Confirmation did not match the target account email. No role was granted.");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.platformRoleAssignment.count({ where: { role: "SUPER_ADMIN" } });
    if (existing > 0) throw new Error("A Super Admin already exists. Use the protected administration interface to assign additional roles.");
    const current = await tx.user.findUnique({ where: { id: target.id }, select: { status: true, deletedAt: true } });
    if (!current || current.status !== "ACTIVE" || current.deletedAt) throw new Error("The target account is no longer active. No role was granted.");
    await tx.platformRoleAssignment.create({ data: { userId: target.id, role: "SUPER_ADMIN" } });
    await tx.auditLog.create({ data: { actorId: target.id, action: "platform.bootstrap.super_admin", targetType: "USER", targetId: target.id, metadata: { method: "cli_bootstrap" } } });
  }, { isolationLevel: "Serializable" });
  console.log("Super Admin role granted to the existing account.");
} finally {
  await disconnectDatabase();
}
