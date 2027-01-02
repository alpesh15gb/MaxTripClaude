// Runs TripJack's certification test cases and writes their logs. TripJack's TEST servers only.
// On the server use deploy/vps/tripjack-certify.sh, which runs this inside the app's container.
//
//   tsx --conditions=react-server scripts/tripjack-certify.ts <command>
//
//   all               every flight and hotel case, then cancels the test bookings
//   flights | hotels  one set
//   flight <n>        one flight case (1 to 12)
//   hotel <n>         one hotel case (1 to 13)
//   rerun             only what didn't go through or was left in progress, then cancels
//   check             after hotel case 1's deadline: records that TripJack cancelled the hold
//   cancel            cancels every test booking made so far (hotel case 14)
//
// Settings: TRIPJACK_CERTIFY_CONFIG (default ./tripjack-certify.json), see tripjack-certify.example.json.
// Logs: TRIPJACK_CERTIFY_OUT (default ./tripjack-logs). They hold the guests' details, including any
// PAN and passport number from the settings, so don't commit or share them beyond TripJack.
import { readFileSync } from "node:fs";
import { applyStoredKeys } from "@/lib/api-keys/runtime";
import { db } from "@/lib/db";
import { tripjackKey } from "@/lib/providers/tripjack/account";
import { assertTestServers, cancelAll, checkConfig, checkHold, rerun, results, runFlights, runHotels, summary, type CertifyConfig } from "@/lib/providers/tripjack/certify";

const USAGE = "Use: all | rerun | flights | hotels | flight <n> | hotel <n> | check | cancel";

async function main() {
  const [command = "", which] = process.argv.slice(2);
  if (!["all", "rerun", "flights", "hotels", "flight", "hotel", "check", "cancel"].includes(command) || ((command === "flight" || command === "hotel") && !which)) throw new Error(USAGE);

  const file = process.env.TRIPJACK_CERTIFY_CONFIG || "tripjack-certify.json";
  let config: CertifyConfig;
  try {
    config = JSON.parse(readFileSync(file, "utf8")) as CertifyConfig;
  } catch (e) {
    throw new Error(`Couldn't read the settings file ${file}: ${(e as Error).message.split("\n")[0].slice(0, 80)}`);
  }
  const problems = checkConfig(config);
  if (problems.length) throw new Error(`Fix the settings file:\n  ${problems.join("\n  ")}`);

  // The key and server addresses saved in admin Settings, as the website itself reads them.
  await applyStoredKeys().catch((e) => console.warn("Saved admin settings couldn't be read, using the server's own:", (e as Error).message.split("\n")[0]));
  assertTestServers();
  if (!tripjackKey()) throw new Error("TRIPJACK_API_KEY is not set");

  const opts = { out: process.env.TRIPJACK_CERTIFY_OUT || "tripjack-logs", config, log: (line: string) => console.log(line) };
  if (command === "flights" || command === "all") await runFlights(opts);
  if (command === "hotels" || command === "all") await runHotels(opts);
  if (command === "flight") await runFlights(opts, which);
  if (command === "hotel") await runHotels(opts, which);
  if (command === "rerun") await rerun(opts);
  if (command === "check") await checkHold(opts);
  if (command === "cancel" || command === "all" || command === "rerun") await cancelAll(opts);
  console.log(`\n${summary(results(opts.out))}`);
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect().catch(() => {});
    // Background timers of the hotel city list would otherwise keep the run open.
    process.exit();
  });
