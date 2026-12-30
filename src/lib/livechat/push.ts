import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { sealKey, openKey } from "@/lib/api-keys/runtime";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";

// Notifications on staff phones and browsers (Web Push). On an iPhone they need the admin panel on the Home Screen.
// The key pair is made here the first time and kept in the database, its private half encrypted.

const PUBLIC = "push.publicKey";
const PRIVATE = "push.privateKey";

export async function pushKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const read = async () => {
    const rows = await db.setting.findMany({ where: { key: { in: [PUBLIC, PRIVATE] } } });
    const publicKey = rows.find((r) => r.key === PUBLIC)?.value;
    const sealed = rows.find((r) => r.key === PRIVATE)?.value;
    if (!publicKey || !sealed) return null;
    try {
      return { publicKey, privateKey: openKey(sealed) };
    } catch {
      return null; // the server's secret changed
    }
  };
  const had = await read();
  if (had) return had;
  const k = generateVAPIDKeys();
  // Devices signed up with an older pair can't be reached with a new one.
  await db.$transaction([
    db.pushDevice.deleteMany({}),
    db.setting.upsert({ where: { key: PUBLIC }, create: { key: PUBLIC, value: k.publicKey }, update: { value: k.publicKey } }),
    db.setting.upsert({ where: { key: PRIVATE }, create: { key: PRIVATE, value: sealKey(k.privateKey) }, update: { value: sealKey(k.privateKey) } }),
  ]);
  return (await read()) ?? k;
}

// The browsers' own notification services. The server sends requests to this address, so no other host is accepted.
const HOSTS = /(?:^|\.)(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function endpointOk(v: unknown): v is string {
  try {
    const u = new URL(String(v));
    return typeof v === "string" && v.length <= 1000 && u.protocol === "https:" && !u.port && !u.username && HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

export interface PushNote {
  title: string;
  body: string;
  /** Opened when the notification is tapped. */
  url: string;
  /** A newer notification with the same tag replaces the older one. */
  tag: string;
}

/** Devices of admins who can still sign in. */
async function devices(userId?: string) {
  const rows = await db.pushDevice.findMany({ where: userId ? { userId } : {} });
  const users = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.userId) }, role: "ADMIN", active: true }, select: { id: true, credentialsVersion: true } })).map((u) => [u.id, u.credentialsVersion]));
  return rows.filter((r) => users.get(r.userId) === r.cv);
}
export const pushDeviceCount = async () => (await devices()).length;

/** Sends to every staff device (or one person's). Returns how many accepted it. Never throws. */
export async function pushToStaff(note: PushNote, userId?: string): Promise<number> {
  try {
    const list = await devices(userId);
    if (!list.length) return 0;
    const keys = await pushKeys();
    const app = (process.env.APP_URL ?? "").trim();
    const subject = app.startsWith("https://") ? app : `mailto:${BRAND.email}`;
    const sent = await Promise.all(
      list.map(async (d) => {
        try {
          await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(note), {
            vapidDetails: { subject, ...keys },
            TTL: 3600,
            urgency: "high",
            timeout: 10_000,
          });
          await db.pushDevice.updateMany({ where: { id: d.id }, data: { lastOkAt: new Date() } });
          return true;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // Gone: the app was removed or notifications were turned off on that phone.
          if (code === 404 || code === 410) await db.pushDevice.deleteMany({ where: { id: d.id } });
          else console.warn(`[push] ${d.label}: ${code ?? (e as Error).message}`);
          return false;
        }
      }),
    );
    return sent.filter(Boolean).length;
  } catch (e) {
    console.warn("[push]", (e as Error).message);
    return 0;
  }
}
