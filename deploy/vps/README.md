# Moving your VPS to the new MaxTravel, safely

`maxtravel-deploy.sh` builds the new MaxTravel next to the version already running on your
server, checks it, and only then points your web server at it. The old version keeps running
until you say so, and one command switches back.

## Run steps

On the VPS, as a user that can use `sudo`:

```bash
curl -fsSLO https://raw.githubusercontent.com/alpesh15gb/maxtripclaude/claude/project-thread-jeoovb/deploy/vps/maxtravel-deploy.sh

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
7. **Health check** of the home page, flight search, hotels, cabs, insurance and the three sign-in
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
