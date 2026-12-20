import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { AccountStatus, Prisma, VerificationKind, VerificationStatus } from "../../../generated/prisma/client.js";
import { AppError } from "../../middleware/errors.js";
import { prisma } from "../../infrastructure/database.js";
import type { AuthDeliveryProvider, DeliveryStatus } from "./auth.delivery.js";
import {
  createOpaqueToken,
  hashToken,
  PASSWORD_RESET_TTL_MILLISECONDS,
  REFRESH_TOKEN_TTL_MILLISECONDS,
  signAccessToken,
  VERIFICATION_TTL_MILLISECONDS,
} from "./auth.tokens.js";

const passwordOptions = {
  type: argon2.argon2id,
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 1,
} as const;
const dummyPasswordHashPromise = argon2.hash(randomBytes(32), passwordOptions);

export interface RegisterInput {
  displayName: string;
  email?: string | undefined;
  phone?: string | undefined;
  password: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface PublicMemberProfile {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  status: AccountStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: Date;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function isDisabled(status: AccountStatus): boolean {
  return status === AccountStatus.SUSPENDED || status === AccountStatus.CLOSED;
}

function toPublicProfile(user: {
  id: string;
  email: string | null;
  phone: string | null;
  status: AccountStatus;
  createdAt: Date;
  profile: { displayName: string } | null;
  verifications: { kind: VerificationKind; status: VerificationStatus }[];
}): PublicMemberProfile {
  return {
    id: user.id,
    displayName: user.profile?.displayName ?? "CommunityLink member",
    email: user.email,
    phone: user.phone,
    status: user.status,
    emailVerified: user.verifications.some(
      (verification) => verification.kind === VerificationKind.EMAIL && verification.status === VerificationStatus.VERIFIED,
    ),
    phoneVerified: user.verifications.some(
      (verification) => verification.kind === VerificationKind.PHONE && verification.status === VerificationStatus.VERIFIED,
    ),
    createdAt: user.createdAt,
  };
}

async function createSession(userId: string): Promise<AuthTokens & { sessionId: string }> {
  const refreshToken = createOpaqueToken();
  const session = await prisma.authenticationSession.create({
    data: {
      userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MILLISECONDS),
    },
    select: { id: true },
  });
  return {
    sessionId: session.id,
    refreshToken,
    accessToken: await signAccessToken(userId, session.id),
  };
}

export async function registerMember(input: RegisterInput, delivery: AuthDeliveryProvider) {
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.trim() || null;
  if (!email && !phone) {
    throw new AppError(400, "CONTACT_REQUIRED", "Provide an email address or phone number.");
  }

  const passwordHash = await argon2.hash(input.password, passwordOptions);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        email,
        phone,
        status: AccountStatus.PENDING,
        credential: { create: { passwordHash } },
        profile: { create: { displayName: input.displayName.trim() } },
      },
      include: {
        profile: true,
        verifications: { select: { kind: true, status: true } },
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(409, "ACCOUNT_ALREADY_EXISTS", "An account with that email or phone already exists.");
    }
    throw error;
  }

  const kind = email ? VerificationKind.EMAIL : VerificationKind.PHONE;
  const deliveryStatus = await issueVerification(user.id, kind, delivery);
  return { profile: toPublicProfile(user), verification: { channel: kind.toLowerCase(), delivery: deliveryStatus } };
}

export async function loginMember(identifier: string, password: string) {
  const normalizedIdentifier = identifier.includes("@") ? identifier.trim().toLowerCase() : identifier.trim();
  const user = await prisma.user.findFirst({
    where: normalizedIdentifier.includes("@") ? { email: normalizedIdentifier } : { phone: normalizedIdentifier },
    include: {
      credential: true,
      profile: true,
      verifications: { select: { kind: true, status: true } },
    },
  });
  const hash = user?.credential?.passwordHash ?? (await dummyPasswordHashPromise);
  const passwordMatches = await argon2.verify(hash, password).catch(() => false);

  if (!user || !user.credential || !passwordMatches || isDisabled(user.status)) {
    throw new AppError(401, "INVALID_CREDENTIALS", "The email/phone or password is incorrect.");
  }

  const tokens = await createSession(user.id);
  return { ...tokens, profile: toPublicProfile(user) };
}

export async function rotateRefreshToken(refreshToken: string): Promise<AuthTokens> {
  const tokenHash = hashToken(refreshToken);
  const now = new Date();
  const result = await prisma.$transaction(async (transaction) => {
    const oldSession = await transaction.authenticationSession.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, status: true } } },
    });
    if (!oldSession || oldSession.revokedAt || oldSession.expiresAt <= now || isDisabled(oldSession.user.status)) {
      return null;
    }

    const revoked = await transaction.authenticationSession.updateMany({
      where: { id: oldSession.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (revoked.count !== 1) return null;

    const nextRefreshToken = createOpaqueToken();
    const nextSession = await transaction.authenticationSession.create({
      data: {
        userId: oldSession.user.id,
        tokenHash: hashToken(nextRefreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MILLISECONDS),
      },
      select: { id: true },
    });
    return { userId: oldSession.user.id, sessionId: nextSession.id, refreshToken: nextRefreshToken };
  });

  if (!result) throw new AppError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  return {
    refreshToken: result.refreshToken,
    accessToken: await signAccessToken(result.userId, result.sessionId),
  };
}

export async function revokeSessionByRefreshToken(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) return;
  await prisma.authenticationSession.updateMany({
    where: { tokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await prisma.authenticationSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function authenticateSession(userId: string, sessionId: string): Promise<boolean> {
  const session = await prisma.authenticationSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { user: { select: { status: true } } },
  });
  return Boolean(session && !isDisabled(session.user.status));
}

export async function getMemberProfile(userId: string): Promise<PublicMemberProfile> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      verifications: {
        where: { status: VerificationStatus.VERIFIED },
        select: { kind: true, status: true },
      },
    },
  });
  if (!user || isDisabled(user.status)) throw new AppError(401, "ACCOUNT_UNAVAILABLE", "This account is unavailable.");
  return toPublicProfile(user);
}

async function issueVerification(
  userId: string,
  kind: VerificationKind,
  delivery: AuthDeliveryProvider,
): Promise<DeliveryStatus | "failed"> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, phone: true } });
  const recipient = kind === VerificationKind.EMAIL ? user?.email : user?.phone;
  if (!recipient) throw new AppError(400, "CONTACT_UNAVAILABLE", "No contact is available for this verification method.");

  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MILLISECONDS);
  await prisma.$transaction([
    prisma.verificationRecord.updateMany({
      where: { userId, kind, status: VerificationStatus.PENDING },
      data: { status: VerificationStatus.EXPIRED },
    }),
    prisma.verificationRecord.create({
      data: { userId, kind, status: VerificationStatus.PENDING, targetHash: hashToken(token), expiresAt },
    }),
  ]);

  try {
    return kind === VerificationKind.EMAIL
      ? await delivery.sendEmailVerification({ recipient, token, expiresAt })
      : await delivery.sendPhoneVerification({ recipient, token, expiresAt });
  } catch (error) {
    console.error("Verification delivery failed", { kind, errorName: error instanceof Error ? error.name : "UnknownError" });
    return "failed";
  }
}

export async function requestContactVerification(
  userId: string,
  kind: VerificationKind,
  delivery: AuthDeliveryProvider,
): Promise<DeliveryStatus | "failed"> {
  return issueVerification(userId, kind, delivery);
}

export async function completeContactVerification(token: string, kind: VerificationKind): Promise<void> {
  const now = new Date();
  const verification = await prisma.verificationRecord.findFirst({
    where: { kind, targetHash: hashToken(token), status: VerificationStatus.PENDING, expiresAt: { gt: now } },
    select: { id: true, userId: true },
  });
  if (!verification) throw new AppError(400, "INVALID_VERIFICATION_TOKEN", "This verification link is invalid or expired.");

  await prisma.$transaction(async (transaction) => {
    const claimed = await transaction.verificationRecord.updateMany({
      where: { id: verification.id, status: VerificationStatus.PENDING, expiresAt: { gt: now } },
      data: { status: VerificationStatus.VERIFIED, reviewedAt: now },
    });
    if (claimed.count !== 1) {
      throw new AppError(400, "INVALID_VERIFICATION_TOKEN", "This verification link is invalid or expired.");
    }
    await transaction.user.updateMany({
      where: { id: verification.userId, status: AccountStatus.PENDING },
      data: { status: AccountStatus.ACTIVE },
    });
  });
}

export async function requestPasswordReset(identifier: string, delivery: AuthDeliveryProvider): Promise<void> {
  const normalized = identifier.includes("@") ? identifier.trim().toLowerCase() : identifier.trim();
  const user = await prisma.user.findFirst({
    where: normalized.includes("@") ? { email: normalized } : { phone: normalized },
    select: { id: true, email: true, phone: true, status: true },
  });
  if (!user || isDisabled(user.status)) return;

  const channel = user.email && normalized.includes("@") ? "email" : user.phone ? "phone" : null;
  const recipient = channel === "email" ? user.email : user.phone;
  if (!channel || !recipient) return;

  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MILLISECONDS);
  await prisma.$transaction(async (transaction) => {
    await transaction.passwordResetToken.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await transaction.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    });
  });

  try {
    if (channel === "email") await delivery.sendPasswordResetEmail({ recipient, token, expiresAt });
    else await delivery.sendPasswordResetPhone({ recipient, token, expiresAt });
  } catch (error) {
    console.error("Password recovery delivery failed", { channel, errorName: error instanceof Error ? error.name : "UnknownError" });
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const passwordHash = await argon2.hash(password, passwordOptions);
  const now = new Date();
  try {
    await prisma.$transaction(async (transaction) => {
      const resetToken = await transaction.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(token) },
        select: { id: true, userId: true, expiresAt: true, consumedAt: true },
      });
      if (!resetToken || resetToken.consumedAt || resetToken.expiresAt <= now) {
        throw new AppError(400, "INVALID_RESET_TOKEN", "This password reset link is invalid or expired.");
      }
      const claimed = await transaction.passwordResetToken.updateMany({
        where: { id: resetToken.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(400, "INVALID_RESET_TOKEN", "This password reset link is invalid or expired.");
      }
      await transaction.passwordCredential.update({ where: { userId: resetToken.userId }, data: { passwordHash, passwordUpdatedAt: now } });
      await transaction.authenticationSession.updateMany({
        where: { userId: resetToken.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await transaction.passwordResetToken.updateMany({
        where: { userId: resetToken.userId, id: { not: resetToken.id }, consumedAt: null },
        data: { consumedAt: now },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new AppError(400, "INVALID_RESET_TOKEN", "This password reset link is invalid or expired.");
    }
    throw error;
  }
}

export async function changePassword(userId: string, currentPassword: string, nextPassword: string): Promise<AuthTokens> {
  const credential = await prisma.passwordCredential.findUnique({ where: { userId } });
  const matches = credential ? await argon2.verify(credential.passwordHash, currentPassword).catch(() => false) : false;
  if (!credential || !matches) throw new AppError(400, "CURRENT_PASSWORD_INCORRECT", "The current password is incorrect.");

  const passwordHash = await argon2.hash(nextPassword, passwordOptions);
  const refreshToken = createOpaqueToken();
  const now = new Date();
  const session = await prisma.$transaction(async (transaction) => {
    await transaction.passwordCredential.update({ where: { userId }, data: { passwordHash, passwordUpdatedAt: now } });
    await transaction.authenticationSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await transaction.passwordResetToken.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });
    return transaction.authenticationSession.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MILLISECONDS),
      },
      select: { id: true },
    });
  });

  return { refreshToken, accessToken: await signAccessToken(userId, session.id) };
}
