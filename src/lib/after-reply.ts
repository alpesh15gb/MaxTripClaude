import "server-only";
import { after } from "next/server";

/**
 * Runs work once the answer has gone out, so how long it takes (or that it failed) tells the visitor
 * nothing. Outside a request it simply runs now.
 */
export async function afterReply(what: string, work: () => Promise<unknown>) {
  const safe = async () => {
    try {
      await work();
    } catch (e) {
      console.error(`[${what}] failed:`, (e as Error).message);
    }
  };
  try {
    after(safe);
  } catch {
    await safe();
  }
}
