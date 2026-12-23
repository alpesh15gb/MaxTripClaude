import { expect, it } from "vitest";
import robots from "@/app/robots";
import nextConfig from "../next.config";

it("keeps the admin area out of search engines without naming it in robots.txt", async () => {
  expect(JSON.stringify(robots())).not.toContain("admin");
  const admin = (await nextConfig.headers!()).find((h) => h.source === "/admin/:path*");
  expect(admin?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
});
