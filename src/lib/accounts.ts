import "server-only";
import { Prisma, type User } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { tempPassword } from "@/lib/corporate/data";
import { emailEnabled } from "@/lib/email";
import { issuePasswordLink } from "@/lib/password-reset";
import { consentStamp } from "@/lib/legal/version";

// Accounts somebody else opens for a person. With email on, that person gets a link and nobody else ever
// holds a password. Without email a temporary password is shown once; it only opens the "choose your own"
// step and runs out after three days.

export const TEMP_PASSWORD_HOURS = 72;

/** The password part of a new or reset account: nothing when a link will be emailed, else a temporary password. */
export async function firstPassword(): Promise<{ password: string | null; data: Pick<User, "passwordHash" | "mustChangePassword" | "tempPasswordExpiresAt"> }> {
  if (emailEnabled()) return { password: null, data: { passwordHash: null, mustChangePassword: false, tempPasswordExpiresAt: null } };
  const password = tempPassword();
  return { password, data: { passwordHash: await hashPassword(password), mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() + TEMP_PASSWORD_HOURS * 3600_000) } };
}

/** After a correct password: where to go when it was a temporary one, or the reason it can't be used. */
export async function temporaryPassword(user: User): Promise<{ path: string } | { error: string } | null> {
  if (!user.mustChangePassword) return null;
  if (!user.tempPasswordExpiresAt || user.tempPasswordExpiresAt.getTime() < Date.now()) return { error: "This temporary password has expired. Please ask your company's travel admin for a new one." };
  return { path: await issuePasswordLink(user.id, "TEMP") };
}

/** Temporary passwords a company admin could have seen stop working when that person is no longer an admin. */
export const dropTemporaryPasswords = (tx: Prisma.TransactionClient, companyId: string) =>
  tx.user.updateMany({ where: { companyId, mustChangePassword: true }, data: { passwordHash: null, tempPasswordExpiresAt: null, credentialsVersion: { increment: 1 } } });

/** An account nobody has ever been able to use: opened with this address, but the link was never followed. */
export const unopened = (u: Pick<User, "emailPending" | "passwordHash">) => u.emailPending && !u.passwordHash;

export const isTaken = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Opens a personal account that waits for its owner to follow the emailed link. */
export async function pendingCustomer(email: string, name: string, phone: string) {
  try {
    return await db.user.create({ data: { email, name, phone, role: "CUSTOMER", emailPending: true, ...consentStamp() } });
  } catch (e) {
    if (isTaken(e)) return db.user.findUniqueOrThrow({ where: { email } });
    throw e;
  }
}
