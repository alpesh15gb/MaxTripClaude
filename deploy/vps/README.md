# Moving maxtravel.in to the new MaxTravel, safely

Your server runs the old MaxTravel booking app in Docker (project `max-travel-booking`, port 3108),
next to the CRM and many other apps. `maxtravel-docker.sh` is made for that server:

- The new app runs as its **own** Docker project, `maxtravel-v2`, with its **own** Postgres
  database, on a free port on `127.0.0.1`. Files live in `/opt/maxtravel-v2`.
- The old app, its database and its workers are **never stopped, rebuilt or changed**. The script
  only reads its settings and takes a `pg_dump` backup of its database at cutover.
- **The CRM is never touched**: no container, folder, port or nginx file with "crm" in its name.
  The script refuses to go on if a planned change would touch one.
- The only nginx file it edits is the one serving maxtravel.in (`conf.d/maxtravel-booking.conf`),
  and only the `proxy_pass` port in it. It runs `nginx -t` first and checks the site afterwards.
- Every step that changes something asks y/N first. Secrets are read on the server and never printed.
- After each step it checks that every other container and nginx file is exactly as before.

## Getting the code

The repository is private, so the server reads it with a key of its own. Set this up once:

```bash
sudo install -d -m 700 /root/.ssh
sudo ssh-keygen -q -t ed25519 -N "" -C maxtravel-server -f /root/.ssh/maxtravel_github
sudo cat /root/.ssh/maxtravel_github.pub
```

Add the line it prints on GitHub, under the repository's **Settings > Deploy keys > Add deploy key**. Leave
**Allow write access** off: the server only reads. The file without `.pub` is the private half and never leaves the server.

```bash
echo "github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl" | sudo tee -a /root/.ssh/known_hosts >/dev/null
sudo git clone -q -c core.sshCommand="ssh -i /root/.ssh/maxtravel_github -o IdentitiesOnly=yes" --depth 1 --branch BRANCH git@github.com:alpesh15gb/MaxTripClaude.git /opt/maxtravel-code
cd /opt/maxtravel-code/deploy/vps
```

For a later version, get the scripts again and build that branch:

```bash
cd /opt/maxtravel-code/deploy/vps
sudo git fetch -q --depth 1 origin BRANCH && sudo git checkout -q -f FETCH_HEAD
sudo bash maxtravel-docker.sh build --ref BRANCH
```

To take the server's access away, delete the key on that GitHub page. The running site doesn't use it.

## Run steps

On the VPS:

```bash
cd /opt/maxtravel-code/deploy/vps   # see "Getting the code"

sudo bash maxtravel-docker.sh check     # 1. look around; changes nothing
sudo bash maxtravel-docker.sh build     # 2. build and start the new app beside the old one; maxtravel.in unchanged
sudo bash maxtravel-docker.sh cutover   # 3. back up, then point maxtravel.in at the new app
```

If something looks wrong after the switch:

```bash
sudo bash maxtravel-docker.sh rollback  # maxtravel.in back on the old app in seconds
sudo bash maxtravel-docker.sh status    # what is live right now
```

If a later build turns out badly, go back to the version before it. Bookings made since stay. A version from before
passport details were encrypted gets them decrypted first; returning to the newer version encrypts them again:

```bash
sudo bash maxtravel-docker.sh previous  # run it again to return to the newer version
```

Optional, before step 3: `sudo bash maxtravel-docker.sh stage` shows the new app at a test address
(`maxtravel-v2.<server-ip>.sslip.io`) with a new nginx file of its own; `unstage` removes it.
It asks before getting a Let's Encrypt certificate with your existing certbot account. Without
HTTPS you can browse and search there but not sign in.

## Clearing the demo data before launch

Run this once, while payments are still in test mode and before any real customer books:

```bash
sudo bash maxtravel-docker.sh clear-demo            # lists what would go and what stays; changes nothing
sudo bash maxtravel-docker.sh clear-demo --delete   # lists it again, asks you to type DELETE, backs up, clears
```

- **Goes:** all bookings, payments, customers, companies, their staff logins, saved travellers, visitor journeys,
  markup rules made for one company, and saved search prices. This is everything, not only the sample data, so
  read the list for real people first.
- **Stays:** Settings and saved keys, your admin login, the hotel city list read from TripJack, promo codes (use counts go back to 0), general markup
  rules, the record of admin changes, and the invoice counter (numbers carry on from the last one used, so none
  is ever used twice).
- **Your choice:** website chats and tour and visa enquiries are listed, and stay unless you add `--with-chats` or
  `--with-enquiries`, because they may be from real visitors.
- With several admin logins, name the one to keep with `--admin-email you@example.com`; the others are deleted.
- It stops without deleting anything when a real payment is recorded, when the backup fails, or when something
  new was added after the list was shown. Everything is deleted in one step or not at all.
- The backup is `/var/backups/maxtravel-v2/before-clear-demo-<time>.dump`. It is kept until you delete it, and the
  command prints the three lines that put it back. The old app's database is never touched.

## Handing the admin login to someone else

Do this last, when the new admin is ready to sign in:

```bash
sudo bash maxtravel-docker.sh admin-handover --new-email them@example.com --new-name "Their Name"
```

It puts their address on the admin login (it can also be the address it already has) and shows a temporary password
once, good for 48 hours. The old password, phone code, signed-in devices and chat notifications stop working at once.
They sign in, choose their own password, sign in again, add the login to their authenticator app and enter the setup
code that is emailed to that address. Run it again for a new temporary password.

## The key for passport details

Passport numbers, their expiry dates and birth dates are encrypted in the database. The first `build` with this makes
the key, `/opt/maxtravel-v2/secrets/data-key`, and records stored earlier are encrypted within minutes of the start.

- **Copy the key once** to a password manager: `sudo cat /opt/maxtravel-v2/secrets/data-key`. Database backups don't
  contain it, on purpose. Lose it and those details can't be read again; everything else in a backup still can.
- **Restoring on another server:** put the key back in that file before `build`. `build` stops when the key doesn't fit.
- Backups made before this hold the details unencrypted. Nightly ones go after 14 days (`BACKUP_KEEP_DAYS`); the ones
  from `clear-demo` and copies elsewhere stay until you delete them.

## Good to know before you switch

- **Old bookings, customers and logins don't move over.** The two apps store data differently, so
  the new app starts with its own empty database. The old database stays as it is (and is backed up
  at cutover), so nothing is lost, but customers won't see their old bookings in the new app.
- **Admin login.** `build` creates `admin@maxtravel.in` (change with `--admin-email`) with a long
  random password shown once on your screen. Copy it then; it isn't saved. No demo data is loaded.
- **Settings reused from the old app** (names only are shown): the TripJack key (the old flight key, now
  used for flights, hotels, cabs and TripSafe), the TripJack wallet user id, the Razorpay key id, key
  secret and webhook secret, SMTP settings (turned into one `SMTP_URL`) and `MAIL_FROM`.
- **Settings the old app didn't have.** Put them in `/opt/maxtravel-v2/secrets/extra.env` as
  `NAME=value` lines (for example `TRIPJACK_PAY_USER_ID=...` or `RAZORPAY_KEY_ID=rzp_live_...` with
  `RAZORPAY_KEY_SECRET=...`), then run `build` again. They win over the old app's values. Keep the
  file root-only: `sudo chmod 600 /opt/maxtravel-v2/secrets/extra.env`.
  `APP_URL` is `https://maxtravel.in`. The new app gets a new sign-in secret.
- **Admin at your own address.** Bots try `/admin` on every site. To move the panel, put
  `ADMIN_PATH=/your-word` in `extra.env` (small letters, numbers and hyphens, and not a page the site already
  has) and run `build`. `/admin` then says "page not found". Don't write the address in this repository, which
  is public. It only cuts down the noise: the password and the phone code are what protect the panel.
  `admin-check` shows the address in use. To go back to `/admin`, delete the line and build again, or run
  `previous` straight after the build that moved it.
- **PhonePe.** The easiest place for its keys is admin Settings > API keys, which needs no build. They can also
  go in `extra.env`: `PAYMENT_MODE=phonepe`, `PHONEPE_ENV=production` (or `sandbox`), `PHONEPE_CLIENT_ID`,
  `PHONEPE_CLIENT_VERSION`, `PHONEPE_CLIENT_SECRET`, `PHONEPE_WEBHOOK_USERNAME` and `PHONEPE_WEBHOOK_PASSWORD`.
  Keep the Razorpay keys: refunds of payments taken with Razorpay still go through Razorpay.
- **Refunds.** Card and UPI refunds wait in admin until someone presses Send refund on the booking. To have them
  sent straight away instead, put `REFUNDS=auto` in `extra.env` and build.
- **Which TripJack server, and Razorpay test or live.** The new app uses the same environment as the
  old keys. `check` shows what it found, for example "TripJack test server" or "Razorpay in test mode".
  If the old settings don't say which TripJack server, it uses the test server and tells you; add
  `--tripjack-url https://api.tripjack.com` for production. `rzp_test_` keys never take real money. `cutover` asks again if anything
  would run on sample data or test payments.
- **Real trips need real payments.** When any TripJack server is a real one but payments are test payments
  (or the other way round), the app keeps checkout closed. `check` and `build` say so, and `cutover` stops.
- **Settings changed after a build** only count after the next `build`; `cutover` stops when they differ.
- **X-Real-IP.** The sign-in limits count visitors by this header, so the maxtravel.in block in nginx needs
  `proxy_set_header X-Real-IP $remote_addr;` next to its `proxy_pass`. `cutover` stops without it and `check` warns.
- **Mail over smtp://** needs a mail server that offers TLS. For a relay inside your own network that has
  none, set `SMTP_URL=smtp://host:port?requireTLS=false` in `extra.env`.
- **First admin sign-in** with a phone code also asks for a setup code. It is emailed to the admin address, and
  `sudo docker logs maxtravel-v2-app-1 2>&1 | grep admin-setup | tail -1` shows it on the server.
- **Hotels** use TripJack's Hotel API v3 on its own servers (test: `apitest-hms.tripjack.com` and
  `apitest-hotel-booker.tripjack.com`), with the hotel key. The first hotel search after a start reads
  TripJack's city list once, which can take up to a minute; until then the page says to try again shortly.
  For production hotel servers, set `TRIPJACK_HOTEL_BASE_URL` and `TRIPJACK_HOTEL_BOOKER_URL` in the old app.
- **Features.** The old app has things the new one doesn't (refund approvals, WhatsApp codes, CRM and
  Safar enquiry links, Max AI). Those stop for customers while maxtravel.in is on the new app.
- **Disk and memory.** `build` needs about 3 GB on the Docker disk and stops below 6 GB free. The build
  runs in a container capped at 2 GB of memory (`--build-memory`), so it can't push other apps out of
  memory even with swap full. Old images and build leftovers of this script are removed; nothing else is.
- **Updating later.** Run `build` again. It tries the new version on a spare port first and only swaps
  it in if every check passes; the site is down for a second or two during the swap.

## Website chat

The site has its own chat, run by the site itself: nothing else to install. An automatic assistant answers first and
hands over to staff, who reply in the admin panel under **Chats**. It is off until you switch it on.

1. **On each staff iPhone** (iOS 16.4 or newer): open the admin panel in Safari, tap Share, then **Add to Home Screen**.
   Open it from the new icon, sign in, go to **Chats**, tap **Turn on notifications** and send a test. On Android,
   open the admin panel in Chrome, go to **Chats** and tap **Install**. Notifications there work with or without that.
2. **Try it.** While it is off, only a signed-in admin sees the chat button on the website, in the same browser.
3. **Switch it on:** Settings > Chat > **Show this chat to customers**. It takes the place of the Chatwoot button.
   Staff hours, the wait before a customer is asked for a number, and the daily limit on AI answers are there too.
4. **AI answers (optional):** save a Claude API key in the same place. Without one, or when it fails or its credit runs
   out, customers get prepared answers and everything else goes to staff. The AI sees the chat, never bookings.

When no phone could be notified, or nobody answered in time, the alert email address gets a message. The chat never
shows on payment, sign-in, corporate or admin pages.

## Live chat (Chatwoot)

Replaced by the website chat above once that is on. Until then the site keeps using Chatwoot if it is set up.


`chatwoot.sh` installs Chatwoot on the same server, at `chat.maxtravel.in`, and adds the chat button to the site.

First add a DNS record for maxtravel.in: type `A`, name `chat`, value the server's IP address. Then:

```bash
cd /opt/maxtravel-code/deploy/vps   # see "Getting the code"

sudo bash chatwoot.sh check             # memory, disk, ports, DNS; changes nothing
sudo bash chatwoot.sh install           # asks for your email, installs, shows your password once
sudo bash maxtravel-docker.sh build     # the chat button appears on the site
sudo bash chatwoot.sh backup-schedule   # nightly backup
```

- **Memory.** Chatwoot uses about 2 GB. `check` stops when less than that is free. Each container has a limit, so
  Chatwoot can't take memory from the other sites.
- **Separate.** Its own Docker project (`chatwoot`), database, Redis and nginx file (`conf.d/chatwoot.conf`). Files are
  in `/opt/chatwoot`, backups in `/var/backups/chatwoot`.
- **Where the button shows.** Home, search, information and contact pages. Never on checkout, payment, booking, sign-in,
  account, corporate or admin pages, because the chat's script could read those pages (`src/lib/chat.ts`).
- **Staff.** Add them in Chatwoot under Settings > Agents. Invitations need the website's mail account (`SMTP_URL`).
- **Hours.** The inbox is set to 9 am to 9 pm IST every day; change it in Chatwoot under Settings > Inboxes.
- **Another web address, now or later:** add a DNS record (type `A`) for the new name, then
  `sudo bash chatwoot.sh install --host chat.example.com`, say yes to the chat details, and build the site again. Chats
  and logins stay. The old address keeps working, so the button works until that build.
- **Take the button away:** delete the two `CHATWOOT_` lines from `extra.env` and build again.

## What each step does

`build`
1. Writes the new app's settings to `/opt/maxtravel-v2/secrets` (root only), from the old app and
   `extra.env`.
2. Downloads the code, starts the new Postgres container (`maxtravel-v2-db-1`, no public port).
3. Installs and builds in a memory-capped container; full output goes to `/var/log/maxtravel-v2/`.
4. Creates the tables in the new database (refuses anything that would drop data) and the admin login.
5. Builds the app image, runs a trial copy, and checks the home page, flight search, hotels, cabs,
   tour packages and the three sign-in pages. Only then does it start `maxtravel-v2-app-1`.

`cutover`
1. Shows what changes, which TripJack server the new app uses and whether Razorpay is in test or live mode; asks.
2. Saves `maxtravel-booking.conf` and a `pg_dump` of the old database to `/var/backups/maxtravel-v2/<time>/`
   (checks the dump is readable and that there's room for it).
3. Checks the new app again, changes only the `proxy_pass` port, runs `nginx -t`, reloads, then loads
   https://maxtravel.in through nginx and confirms the new app answers. If not, it switches straight back.

`rollback` puts the saved `maxtravel-booking.conf` back (or, if someone edited the file since, changes
only the port back), runs `nginx -t`, reloads and checks. The new app keeps running until you run `stop`.

To restore the old database backup somewhere, if you ever need it:
`pg_restore -d <database> /var/backups/maxtravel-v2/<time>/old-db.dump`.

---

## TripJack certification logs

TripJack gives live access after it has checked test logs. After building and cutting over to a release
that has `scripts/tripjack-certify.ts`, run on the server (TripJack's test servers only, the script refuses others):

```
sudo bash tripjack-certify.sh all     # first run only writes the settings file: fill it in, run again
sudo bash tripjack-certify.sh rerun   # only the cases that failed, were skipped or were left in progress
sudo bash tripjack-certify.sh check   # after hotel case 1's hold deadline has passed
```

The settings file is `/opt/maxtravel-v2/secrets/tripjack-certify.json` (root only). Cases that need a passport,
GST details, a company PAN or a guest who isn't Indian are skipped until those are filled in
(`foreign.countryId` takes the country's two letter code, like `GB`). The logs land in
`/root/tripjack-logs` and `/root/tripjack-logs.zip`. They hold the PAN and passport numbers from the settings
file, so send the zip only to TripJack, and never commit it. Hotel case 9 also needs a screenshot of the
cancellation policy on the site. `failed/` holds the calls of any case that didn't go through; leave it out of what you send.

# Other servers (PM2 or systemd, no Docker)

`maxtravel-deploy.sh` builds the new MaxTravel next to the version already running on your
server, checks it, and only then points your web server at it. The old version keeps running
until you say so, and one command switches back.

## Run steps

On the VPS, as a user that can use `sudo`:

```bash
cd /opt/maxtravel-code/deploy/vps   # see "Getting the code"

sudo bash maxtravel-deploy.sh check              # 1. look around; changes nothing
sudo bash maxtravel-deploy.sh cutover --dry-run  # 2. see every step it would take
sudo bash maxtravel-deploy.sh cutover            # 3. do it; asks y/N before each step
```

Then open your site and try it (search, a sign-in, a sandbox booking).

```bash
sudo bash maxtravel-deploy.sh rollback   # something wrong? back to the old version in seconds
sudo bash maxtravel-deploy.sh finalize   # all good (hours or days later)? stop the old version
sudo bash maxtravel-deploy.sh status     # what is live right now
```

## What `check` finds on its own

- Your web server (Nginx or Caddy), the site name and the local port it sends visitors to.
- The old app on that port: its folder, its user, and whether PM2, systemd or Docker runs it.
- Its settings: `.env` files in its folder plus anything PM2 or systemd passes in. Only the
  **names** are shown, never the values.
- The database it uses (Postgres or SQLite), how many MaxTravel users it holds, and whether
  `pg_dump` is there for the backup.
- Node version, memory, free disk, and a free port for the new version (3100 or the next free one).

If something blocks the cutover, `check` says what and which option fixes it.

## What `cutover` does, in order

1. **Backup** to `/var/backups/maxtravel/<time>/`: a full database dump, the old folder (without
   `node_modules` and `.next`), its env files and the web server config. It stops here if the
   dump fails.
2. **New code** in `/opt/maxtravel/releases/<time>/` (cloned from GitHub). The old folder isn't touched.
3. **Settings**: the old version's settings are copied into the new folder's `.env`. Relative key
   file paths are pointed at the old folder. A missing `AUTH_SECRET` or `APP_URL` is filled in.
4. **Database**: it compares the database with the new version, shows the exact SQL, and stops
   if anything would drop a table or column or rewrite data. Otherwise it applies exactly that
   SQL (one transaction on Postgres). Demo data is never loaded into a database that has users.
5. **Build** while the old version keeps serving the site.
6. **Start** the new version on `127.0.0.1:<new port>` with the same manager as the old one (PM2 or systemd).
7. **Health check** of the home page, flight search, hotels, cabs, tour packages and the three sign-in
   pages. Any failure stops the new version; the site never left the old one.
8. **Switch**: changes only the port in the web server config found in step 1, runs `nginx -t`
   before reloading, then loads the site through the web server. If that fails, it puts the old
   config back on its own.

Every run writes a log to `/var/log/maxtravel-deploy/`. Secrets are never printed there.

## Options for common cases

| Situation | Add |
|---|---|
| Several sites on the server | `--domain yoursite.com` or `--old-port 3000` |
| The old app is a different app with its own tables | `--database-url postgresql://...` (MaxTravel gets its own database) |
| Fresh, empty database | `--create-admin you@example.com` (random password shown once on screen) |
| Deploy another branch or a zip | `--ref main` or `--source /path/maxtravel.zip` |
| No questions (after a dry run) | `--yes` |

`sudo bash maxtravel-deploy.sh --help` lists them all.

## Restoring the database (rarely needed)

Rollback doesn't touch data: the new version only adds tables or columns, which the old version
ignores. Only if the data itself must go back, use the dump in the backup folder. This loses
anything written after the backup:

```bash
pg_restore --clean --if-exists --no-owner -d "postgresql://USER:PASS@HOST:5432/DB" /var/backups/maxtravel/<time>/database.dump
```

## Good to know

- After `finalize` with PM2, run `pm2 startup` once (as the app's user) if PM2 doesn't already
  start at boot, so the new version comes back after a reboot.
- Release folders and backups are kept. Delete old ones yourself when you no longer need them.
- The script remembers one cutover at a time (in `/opt/maxtravel/state/`), so `rollback` and
  `finalize` always refer to the latest one.
