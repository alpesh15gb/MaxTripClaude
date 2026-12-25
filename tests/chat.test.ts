import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chatAllowedOn, chatConfig } from "@/lib/chat";

const token = "abcDEF123456789012345678";

describe("chat settings", () => {
  it("needs both values", () => {
    expect(chatConfig({})).toBeNull();
    expect(chatConfig({ CHATWOOT_URL: "https://chat.maxtravel.in" })).toBeNull();
    expect(chatConfig({ CHATWOOT_WEBSITE_TOKEN: token })).toBeNull();
    expect(chatConfig({ CHATWOOT_URL: " https://chat.maxtravel.in/ ", CHATWOOT_WEBSITE_TOKEN: token })).toEqual({ url: "https://chat.maxtravel.in", token });
  });

  it("never loads the chat script over plain HTTP in production", () => {
    for (const url of ["http://chat.maxtravel.in", "http://localhost:3310", "javascript:alert(1)", "chat.maxtravel.in"]) {
      expect(chatConfig({ NODE_ENV: "production", CHATWOOT_URL: url, CHATWOOT_WEBSITE_TOKEN: token })).toBeNull();
    }
  });

  it("refuses a token that isn't one", () => {
    expect(chatConfig({ CHATWOOT_URL: "https://chat.maxtravel.in", CHATWOOT_WEBSITE_TOKEN: 'x"><script>' })).toBeNull();
  });
});

describe("pages with chat", () => {
  it.each(["/", "/flights", "/flights/hyderabad-to-delhi", "/hotels", "/hotels/abc", "/hotels/in/goa", "/cabs", "/insurance", "/tours", "/visa", "/contact", "/terms"])("%s has it", (p) => expect(chatAllowedOn(p)).toBe(true));
  it.each([
    "/checkout/abc", "/pay/razorpay/abc", "/pay/sandbox/abc", "/booking/abc", "/booking/abc/ticket", "/booking/abc/invoice", "/login", "/signup",
    "/forgot-password", "/reset-password", "/account", "/trips", "/admin", "/admin/login", "/admin/bookings/abc", "/corporate", "/corporate/login", "/flightsx",
  ])("%s doesn't", (p) => expect(chatAllowedOn(p)).toBe(false));
});

it("both server scripts pass the search engines' ownership codes on to the site", () => {
  const docker = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8");
  for (const k of ["GOOGLE_SITE_VERIFICATION", "BING_SITE_VERIFICATION"]) expect(docker).toContain(`"${k}"`);
  expect(readFileSync("deploy/vps/maxtravel-deploy.sh", "utf8")).toMatch(/\^\(TRIPJACK\|[A-Z0-9|]*GOOGLE\|BING[A-Z0-9|]*\)_/);
});

it("both server scripts pass the chat settings on to the site", () => {
  const docker = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8");
  for (const k of ["CHATWOOT_URL", "CHATWOOT_WEBSITE_TOKEN"]) expect(docker).toContain(`"${k}"`);
  expect(readFileSync("deploy/vps/maxtravel-deploy.sh", "utf8")).toMatch(/\^\(TRIPJACK\|[A-Z0-9|]*CHATWOOT[A-Z0-9|]*\)_/);
});
