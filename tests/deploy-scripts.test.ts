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

// The repository is private: the server reads it with its own key, and the script must still notice an old copy of itself.
describe("reading the private repository", () => {
  const text = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8").replaceAll("\r\n", "\n");
  const fn = (name: string) => text.match(new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?^\\}$`, "m"))?.[0] ?? "";
  const run = (body: string, key = true) => {
    const dir = mkdtempSync(join(tmpdir(), "repo-"));
    try {
      const script = `set -Eeuo pipefail
TMPD="$1/tmp"; GIT_KEY="$1/key"; CODE_DIR=/opt/maxtravel-code; SOURCE=""; REF=claude/x; REPO_URL=https://github.com/a/b.git
export GIT_CONFIG_GLOBAL="$1/gitconfig" GIT_CONFIG_NOSYSTEM=1
mkdir -p "$TMPD" "$1/repo/deploy/vps"; ${key ? 'touch "$GIT_KEY"' : ":"}
git config --global user.name t; git config --global user.email t@t.test
git config --global url."$1/repo".insteadOf git@github.com:a/b.git
ok() { echo "ok $*"; }; warn() { echo "warn $*"; }; die() { echo "die $*"; exit 1; }
${fn("github_access")}
${fn("script_is_current")}
publish() { git -C "$ROOT/repo" init -q -b claude/x; cp "$1" "$ROOT/repo/deploy/vps/maxtravel-docker.sh"; git -C "$ROOT/repo" add .; git -C "$ROOT/repo" commit -qm x; }
ROOT="$1"
${body}`;
      const file = join(dir, "script.sh");
      writeFileSync(file, script);
      return spawnSync("bash", [file, dir], { encoding: "utf8" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("uses the server's key, and only GitHub's published host key", () => {
    const r = run('github_access; echo "$REPO_URL"; echo "$GIT_SSH_COMMAND"; cat "$TMPD/github-host"');
    expect(r.stdout).toContain("git@github.com:a/b.git");
    expect(r.stdout).toMatch(/IdentitiesOnly=yes.*StrictHostKeyChecking=yes/);
    expect(r.stdout).toContain("github.com ssh-ed25519 AAAA");
    expect(run('github_access; echo "$REPO_URL $GIT_TERMINAL_PROMPT"', false).stdout.trim()).toBe("https://github.com/a/b.git 0");
  });
  it("goes on with the newest copy, and refuses an older one", () => {
    expect(run('publish "$0"; script_is_current; echo went on')).toMatchObject({ status: 0, stdout: "went on\n" });
    const old = run('publish "$0"; echo "# newer" >>"$ROOT/repo/deploy/vps/maxtravel-docker.sh"; git -C "$ROOT/repo" commit -qam y; script_is_current; echo went on');
    expect(old.status).toBe(1);
    expect(old.stdout).toContain("die this copy of the script is older");
    expect(old.stdout).not.toContain("went on");
  });
  it("only warns when GitHub can't be read", () => {
    expect(run("script_is_current; echo went on").stdout).toBe("warn couldn't check whether this script is the newest version\nwent on\n");
  });
});
