// Server-to-server notification from PayGlocal (URL is registered on your merchant account via PayGlocal support).
// Same signed payload as the browser callback; we verify the JWS and confirm with the status API before booking.
import { NextResponse } from "next/server";
import { gateway } from "@/lib/payments";
import { handlePaymentResult } from "@/lib/booking/service";

export async function POST(req: Request) {
  try {
    const ct = req.headers.get("content-type") ?? "";
    let form: FormData;
    if (ct.includes("application/json")) {
      const body = (await req.json()) as Record<string, string>;
      form = new FormData();
      form.set("x-gl-token", body["x-gl-token"] ?? body.token ?? req.headers.get("x-gl-token") ?? "");
    } else {
      form = await req.formData();
    }
    const result = await gateway().verifyCallback(form);
    await handlePaymentResult(result);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("payment webhook failed", e);
    // 200 so the gateway does not hammer retries for payloads we can never accept
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
