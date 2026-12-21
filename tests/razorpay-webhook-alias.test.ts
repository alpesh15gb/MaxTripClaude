import { describe, expect, it } from "vitest";
import * as main from "@/app/api/payments/webhook/route";
import * as alias from "@/app/api/webhooks/razorpay/route";

describe("Razorpay webhook addresses", () => {
  it("answers the old app's address with the same handler", () => {
    expect(alias.POST).toBe(main.POST);
  });
  it("answers 200 even for a payload it can't use, so Razorpay doesn't disable the webhook", async () => {
    const res = await alias.POST(new Request("http://x/api/webhooks/razorpay", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(200);
  });
});
