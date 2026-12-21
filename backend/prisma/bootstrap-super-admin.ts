import { prisma, disconnectDatabase } from "../src/infrastructure/database.js";

const emailArgument = process.argv.slice(2).find((argument) => argument.startsWith("--email="))?.slice("--email=".length).trim().toLowerCase();
if (!emailArgument || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailArgument)) {
  throw new Error("Usage: npm run admin:bootstrap -- --email=existing-account@example.com");
}

try {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.platformRoleAssignment.count({ where: { role: "SUPER_ADMIN" } });
    if (existing > 0) throw new Error("A Super Admin already exists. Use the protected administration interface to assign additional roles.");
    const user = await tx.user.findUnique({ where: { email: emailArgument }, select: { id: true, status: true, deletedAt: true } });
    if (!user || user.status !== "ACTIVE" || user.deletedAt) throw new Error("The email must belong to an existing active account.");
    await tx.platformRoleAssignment.create({ data: { userId: user.id, role: "SUPER_ADMIN" } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "platform.bootstrap.super_admin", targetType: "USER", targetId: user.id, metadata: { method: "cli_bootstrap" } } });
  }, { isolationLevel: "Serializable" });
  console.log("Super Admin role granted to the existing account.");
} finally {
  await disconnectDatabase();
}
