import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

// The last step of a build compares the server's other apps with how they were. One of them restarting
// meanwhile is worth a warning, and must not stop the script before its closing messages.
describe("the check that nothing else changed", () => {
  const text = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8").replaceAll("\r\n", "\n");
  const verify = text.match(/^verify_others\(\) \{\n[\s\S]*?^\}$/m)?.[0] ?? "";
  const run = (before: string, after: string) => {
    const dir = mkdtempSync(join(tmpdir(), "verify-"));
    try {
      writeFileSync(join(dir, "before.txt"), before);
      writeFileSync(join(dir, "now.txt"), after);
      const script = `set -Eeuo pipefail\nTMPD="$1"\nok() { echo "ok $*"; }\nwarn() { echo "warn $*"; }\nsnapshot_others() { cp "$TMPD/now.txt" "$1"; }\n${verify}\nverify_others "$TMPD/before.txt"\necho finished`;
      return spawnSync("bash", ["-c", script, "bash", dir], { encoding: "utf8" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const worker = (at: string, restarts: number) => `abc123 /other-worker-1 restarting 2026-12-30T${at}.123456789Z ${restarts} other\n`;

  it("warns and carries on when another app restarted", () => {
    const r = run(worker("09:40:00", 7), worker("09:55:00", 9));
    expect(r.stdout).toContain("before  other-worker-1 restarting, started 2026-12-30T09:40:00, 7 restarts");
    expect(r.stdout).toContain("after   other-worker-1 restarting, started 2026-12-30T09:55:00, 9 restarts");
    expect(r.stdout).toContain("finished");
    expect(r.status).toBe(0);
  });

  it("names a changed nginx file and carries on", () => {
    const r = run("nginx aaa /etc/nginx/a.conf\n", "nginx bbb /etc/nginx/a.conf\n");
    expect(r.stdout).toContain("after   /etc/nginx/a.conf");
    expect(r.status).toBe(0);
  });

  it("says so when nothing changed", () => {
    const same = worker("09:40:00", 7);
    const r = run(same, same);
    expect(r.stdout).toContain("ok nothing else changed: 1 other containers");
    expect(r.status).toBe(0);
  });
});
