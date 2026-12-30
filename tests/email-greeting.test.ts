import { createServer, type AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { greetingName, sendMail } from "@/lib/email";

afterEach(() => vi.unstubAllEnvs());

it("greets the mail server with the site's domain", async () => {
  // A small mail server that, like Google's relay, hangs up on a greeting without a real domain.
  const greetings: string[] = [];
  const server = createServer((c) => {
    let inBody = false;
    c.write("220 test ESMTP\r\n");
    c.on("data", (d) => {
      for (const line of d.toString().split("\r\n").filter(Boolean)) {
        if (inBody) {
          if (line === ".") c.write("250 OK\r\n");
          if (line === ".") inBody = false;
        } else if (/^EHLO/i.test(line)) {
          greetings.push(line);
          if (line === "EHLO maxtravel.in") c.write("250 test\r\n");
          else c.end("421-4.7.0 Try again later, closing connection. (EHLO)\r\n421 4.7.0 gsmtp\r\n");
        } else if (line === "DATA") {
          inBody = true;
          c.write("354 go\r\n");
        } else c.write(line === "QUIT" ? "221 bye\r\n" : "250 OK\r\n");
      }
    });
    c.on("error", () => {});
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    vi.stubEnv("APP_URL", "https://maxtravel.in");
    vi.stubEnv("SMTP_URL", `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`);
    expect(await sendMail("a@b.co", "Hello", "<p>Hi</p>", "Hi")).toEqual({ sent: true });
    expect(greetings).toEqual(["EHLO maxtravel.in"]);
  } finally {
    server.close();
  }
});

it("leaves the greeting alone when the site has no domain", () => {
  for (const url of ["http://localhost:3000", "http://10.0.0.5:3000", "http://[::1]:3000", "nonsense"]) {
    vi.stubEnv("APP_URL", url);
    expect(greetingName()).toBeUndefined();
  }
});
