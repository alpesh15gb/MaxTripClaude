import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { describe, expect, it } from "vitest";

// The server scripts carry node code between single quotes. An apostrophe inside it, even in a comment,
// ends the code early; bash -n doesn't notice, and the command only fails on the server.
describe.each(["deploy/vps/maxtravel-docker.sh", "deploy/vps/maxtravel-deploy.sh"])("%s", (file) => {
  const text = readFileSync(file, "utf8");
  const blocks = [...text.matchAll(/(?:\bnode -e |^CLEAR_JS=)'([^']*)'/gm)].map((m) => ({ line: text.slice(0, m.index).split("\n").length, code: m[1] }));

  it("has node code to check", () => expect(blocks.length).toBeGreaterThan(3));
  it.each(blocks)("node code at line $line is complete", ({ code }) => {
    expect(() => new Script(code)).not.toThrow();
  });
});
