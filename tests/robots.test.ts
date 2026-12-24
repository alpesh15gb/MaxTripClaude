import { expect, it } from "vitest";
import robots from "@/app/robots";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

it("keeps the admin area out of search engines without naming it in robots.txt", () => {
  expect(JSON.stringify(robots())).not.toContain("admin");
  const tag = (path: string) => middleware(new NextRequest(`https://maxtravel.in${path}`)).headers.get("x-robots-tag");
  expect(tag("/admin/login")).toBe("noindex, nofollow");
  expect(tag("/flights")).toBeNull();
});
