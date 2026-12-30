"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { adminHref } from "@/lib/admin/path";
import { testAi } from "@/lib/livechat/ai";
import { chatTopics } from "@/lib/livechat/answers";
import { endpointOk, pushToStaff } from "@/lib/livechat/push";
import { closeChat, handBack, staffSays } from "@/lib/livechat/service";
import { AI_RANGE, CHAT_KEYS, WAIT_RANGE } from "@/lib/livechat/settings";
import { allow } from "@/lib/rate-limit";
import { saveSettings } from "../audit";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import type { FormState } from "./settings";

type R = { ok: boolean; message?: string };
const attempt = async (work: (admin: Awaited<ReturnType<typeof assertAdmin>>) => Promise<string | void>): Promise<R> => {
  try {
    return { ok: true, message: (await work(await assertAdmin())) ?? undefined };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
};

export const replyToChat = async (id: string, text: string) => attempt((a) => staffSays(String(id), { id: a.id, name: a.name }, text));
export const giveChatBack = async (id: string) => attempt(() => handBack(String(id)));
export const endChat = async (id: string) => attempt(() => closeChat(String(id)));

const Device = z.object({ endpoint: z.string().refine(endpointOk), keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}={0,2}$/), auth: z.string().regex(/^[\w-]{16,40}={0,2}$/) }), label: z.string().trim().max(60) });

export const addPushDevice = async (raw: unknown) =>
  attempt(async (a) => {
    const r = Device.safeParse(raw);
    if (!r.success) throw new Error("This browser's notification service isn't supported.");
    const data = { userId: a.id, cv: a.credentialsVersion, p256dh: r.data.keys.p256dh, auth: r.data.keys.auth, label: r.data.label || "Browser" };
    await db.pushDevice.upsert({ where: { endpoint: r.data.endpoint }, create: { endpoint: r.data.endpoint, ...data }, update: data });
  });

export const removePushDevice = async (endpoint: string) =>
  attempt(async (a) => {
    await db.pushDevice.deleteMany({ where: { endpoint: String(endpoint), userId: a.id } });
  });

export const testPush = async () =>
  attempt(async (a) => {
    if (!allow(`push-test:${a.id}`, 5, 60_000)) throw new Error("Please wait a minute before the next test.");
    const n = await pushToStaff({ title: "Test notification", body: "Chat notifications work on this device.", url: adminHref("/admin/chats"), tag: "test" }, a.id);
    if (!n) throw new Error("The notification couldn't be sent. Turn notifications off and on again on this device.");
    return `Sent to ${n} device${n === 1 ? "" : "s"}. It should appear in a few seconds.`;
  });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time");
const count = ([min, max]: readonly [number, number]) => z.string().trim().refine((v) => /^\d{1,5}$/.test(v) && Number(v) >= min && Number(v) <= max, `Enter a number from ${min} to ${max}`);
const Settings = z.object({ from: time, to: time, wait: count(WAIT_RANGE), aiPerDay: count(AI_RANGE) });

export async function saveChatSettingsAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const r = Settings.safeParse(Object.fromEntries(["from", "to", "wait", "aiPerDay"].map((k) => [k, String(fd.get(k) ?? "")])));
    if (!r.success) return { ok: false, errors: Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])) };
    const on = fd.get("on") === "on";
    await db.$transaction((tx) =>
      saveSettings(tx, admin, "chat", "Website chat", { [CHAT_KEYS.on]: on ? "yes" : "no", [CHAT_KEYS.from]: r.data.from, [CHAT_KEYS.to]: r.data.to, [CHAT_KEYS.wait]: r.data.wait, [CHAT_KEYS.aiPerDay]: r.data.aiPerDay }),
    );
    refreshAdmin("/admin/settings");
    return { ok: true, message: on ? "Saved. Customers see this chat on the website now." : "Saved. Customers don't see this chat; you still do while signed in here." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function testChatAiAction(_p: FormState, _fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    if (!allow(`ai-test:${admin.id}`, 5, 60_000)) return { ok: false, message: "Please wait a minute before the next test." };
    return await testAi(await chatTopics());
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
