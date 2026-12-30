#!/usr/bin/env bash
# maxtravel-docker.sh: run the new MaxTravel beside the old Docker app, then switch maxtravel.in safely.
#
#   sudo bash maxtravel-docker.sh check      read-only look at the server (default)
#   sudo bash maxtravel-docker.sh build      build and start the new app beside the old one (site not changed)
#   sudo bash maxtravel-docker.sh stage      optional: show the new app at a test address
#   sudo bash maxtravel-docker.sh cutover    back up, then point maxtravel.in at the new app
#   sudo bash maxtravel-docker.sh rollback   point maxtravel.in back at the old app
#   sudo bash maxtravel-docker.sh previous   go back to the version before the last build (run it again to return)
#   sudo bash maxtravel-docker.sh status     where things stand
#   sudo bash maxtravel-docker.sh unstage    remove the test address
#   sudo bash maxtravel-docker.sh stop       stop the new app (only while maxtravel.in is on the old one)
#   sudo bash maxtravel-docker.sh backup     back up the new app's database now (kept 14 days)
#   sudo bash maxtravel-docker.sh backup-schedule   back it up every night at 02:30 IST (asks first)
#   sudo bash maxtravel-docker.sh admin-password    set a new admin password (shown once on this screen)
#   sudo bash maxtravel-docker.sh admin-check       why an admin sign-in fails (read-only; can test a password)
#   sudo bash maxtravel-docker.sh clear-demo        list the demo data to clear before launch (read-only; --delete clears it)
#   sudo bash maxtravel-docker.sh admin-handover    give the admin login to someone else (--new-email EMAIL)
#
# Rules this script keeps:
#   * The old app (its Docker project, containers, database and volumes) is never stopped, rebuilt or changed.
#     The only thing it does with it is read its settings and take a database backup with pg_dump.
#   * Nothing belonging to the CRM (any container, folder, port or nginx file whose name has "crm") is touched.
#   * The only nginx file it edits is the one serving maxtravel.in, and only the proxy_pass port in it.
#   * Every changing step asks first. Secrets are read on the server and never printed.
set -Eeuo pipefail
umask 077
trap 'printf "\nStopped unexpectedly at line %s (exit %s). Steps after that point did not run; see the messages above.\n" "$LINENO" "$?" >&2' ERR

REPO_URL="https://github.com/alpesh15gb/maxtripclaude.git"
REF="claude/payment-review-2"
# The repository is private. This server reads it with its own read-only key (see README, "Getting the code").
GIT_KEY="/root/.ssh/maxtravel_github"
CODE_DIR="/opt/maxtravel-code"
DOMAIN="maxtravel.in"
OLD_PORT="3108"
PROJECT="maxtravel-v2"
BASE_DIR="/opt/maxtravel-v2"
BACKUP_ROOT="/var/backups/maxtravel-v2"
LOG_DIR="/var/log/maxtravel-v2"
STAGE_CONF="/etc/nginx/conf.d/maxtravel-v2-stage.conf"
STAGE_ACME="/var/www/maxtravel-v2-acme"
PROTECT="crm"
ADMIN_EMAIL=""
STAGE_HOST=""
NEW_PORT=""
SOURCE=""
TRIPJACK_URL=""
PAYGLOCAL_URL=""
YES=0
RESET_PHONE_CODE=0
CHOOSE_PASSWORD=0
DELETE=0
WITH_CHATS=0
WITH_ENQUIRIES=0
NEW_EMAIL=""
NEW_NAME=""
SKIP_DB_BACKUP=0
BUILD_MEM="2g"
MIN_FREE_GB=6
OWNER_LABEL="in.maxtravel.deploy=maxtravel-v2"

MODE="check"
if [[ $# -gt 0 && "$1" != -* ]]; then MODE="$1"; shift; fi

usage() {
  sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options:
  --domain NAME          site to switch (default maxtravel.in)
  --old-port N           port the old app listens on (default 3108)
  --admin-email EMAIL    admin login to create in the new app's empty database (default admin@<domain>)
  --stage-host NAME      test address for "stage" (default maxtravel-v2.<server-ip>.sslip.io)
  --tripjack-url URL     TripJack server for the new app, if the old settings don't say (e.g. https://api.tripjack.com)
  --payglocal-url URL    PayGlocal server for the new app, if the old settings don't say
  --ref BRANCH           code branch to deploy (default claude/payment-review-2)
  --repo URL             code repository (default the MaxTravel GitHub repo)
  --source DIR|.tar.gz   deploy from a folder or archive instead of GitHub
  --new-port N           port for the new app on 127.0.0.1 (default: first free from 3150)
  --skip-db-backup       cutover without dumping the old database (not recommended)
  --build-memory SIZE    memory cap for the build container (default 2g)
  --reset-phone-code     with admin-password: also clear the admin's phone code, so it is set up again at sign-in
  --choose-password      with admin-password: type your own password (hidden) instead of getting a random one
  --delete               with clear-demo: back up, then really clear the demo data (you type DELETE; --yes doesn't skip that)
  --with-chats           with clear-demo: the website chats go too
  --with-enquiries       with clear-demo: the tour and visa enquiries go too
  --new-email EMAIL      with admin-handover: the new admin's own email address
  --new-name NAME        with admin-handover: the new admin's name
  --yes                  answer yes to every question (for unattended runs)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) DOMAIN="$2"; CLI_DOMAIN="$2"; shift ;;
    --old-port) OLD_PORT="$2"; CLI_OLD_PORT="$2"; shift ;;
    --admin-email) ADMIN_EMAIL="$2"; CLI_ADMIN_EMAIL="$2"; shift ;;
    --reset-phone-code) RESET_PHONE_CODE=1 ;;
    --choose-password) CHOOSE_PASSWORD=1 ;;
    --delete) DELETE=1 ;;
    --with-chats) WITH_CHATS=1 ;;
    --with-enquiries) WITH_ENQUIRIES=1 ;;
    --new-email) NEW_EMAIL="$2"; shift ;;
    --new-name) NEW_NAME="$2"; shift ;;
    --stage-host) STAGE_HOST="$2"; CLI_STAGE_HOST="$2"; shift ;;
    --tripjack-url) TRIPJACK_URL="$2"; CLI_TRIPJACK_URL="$2"; shift ;;
    --payglocal-url) PAYGLOCAL_URL="$2"; CLI_PAYGLOCAL_URL="$2"; shift ;;
    --ref) REF="$2"; shift ;;
    --repo) REPO_URL="$2"; shift ;;
    --source) SOURCE="$2"; shift ;;
    --new-port) NEW_PORT="$2"; CLI_NEW_PORT="$2"; shift ;;
    --skip-db-backup) SKIP_DB_BACKUP=1 ;;
    --build-memory) BUILD_MEM="$2"; shift ;;
    --base-dir) BASE_DIR="$2"; shift ;;
    --backup-dir) BACKUP_ROOT="$2"; shift ;;
    --yes|-y) YES=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 2 ;;
  esac
  shift
done
[[ -n "$ADMIN_EMAIL" ]] || ADMIN_EMAIL="admin@$DOMAIN"

STATE_DIR="$BASE_DIR/state"
STATE_FILE="$STATE_DIR/state.env"
SECRETS="$BASE_DIR/secrets"
COMPOSE="$BASE_DIR/compose.json"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
BASE_IMAGE="maxtravel-v2-base:1"

if [[ -t 1 ]]; then B=$'\e[1m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'; else B=""; G=""; Y=""; R=""; N=""; fi
say()   { printf '%s\n' "$*"; }
head1() { printf '\n%s== %s ==%s\n' "$B" "$*" "$N"; }
ok()    { printf '  %sok%s    %s\n' "$G" "$N" "$*"; }
warn()  { printf '  %swarn%s  %s\n' "$Y" "$N" "$*"; }
bad()   { printf '  %sstop%s  %s\n' "$R" "$N" "$*"; }
die()   { printf '\n%sStopped:%s %s\n' "$R" "$N" "$*" >&2; exit 1; }
need_root() { [[ $EUID -eq 0 ]] || die "run this with sudo (it reads Docker and nginx settings)."; }

confirm() {
  local q="$1" a
  if [[ $YES -eq 1 ]]; then say "  > $q yes (--yes)"; return 0; fi
  [[ -r /dev/tty ]] || die "no terminal to ask: \"$q\". Run it in a terminal, or add --yes."
  # Drop anything typed or pasted ahead (such as the next command), so only an answer typed now counts.
  while read -r -t 0.2 _ </dev/tty 2>/dev/null; do :; done
  printf '  %s>%s %s [y/N] ' "$B" "$N" "$q" >/dev/tty
  read -r a </dev/tty || a=""
  [[ "$a" =~ ^[Yy] ]]
}

start_log() {
  need_root
  # Always in a folder only root can write: in /tmp another account could plant a link under this name.
  mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
  LOG_FILE="$LOG_DIR/maxtravel-v2-$MODE-$STAMP.log"
  exec > >(tee -a "$LOG_FILE") 2>&1
  say "MaxTravel Docker deploy: $MODE   ($(date -u '+%Y-%m-%d %H:%M UTC'), log: $LOG_FILE)"
}

TMPD="$(mktemp -d)"
cleanup() { rm -rf "$TMPD"; }
trap cleanup EXIT

save_state() {
  mkdir -p "$STATE_DIR"; chmod 700 "$STATE_DIR"
  local tmp="$STATE_FILE.tmp" k
  : >"$tmp"
  for k in NEW_PORT IMAGE PREV_IMAGE BUILD_ID BUILT_AT LIVE TARGET_CONF CONF_BACKUP CONF_AFTER_SHA OLD_PORT DOMAIN \
           OLD_CID OLD_NAME OLD_PROJECT CUTOVER_AT CUTOVER_BACKUP_DIR STAGE_HOST STAGED SUPPLIER_DESC PAYMENT_DESC ADMIN_EMAIL NET_SUBNET \
           TRIPJACK_URL PAYGLOCAL_URL; do
    printf '%s=%q\n' "$k" "${!k-}" >>"$tmp"
  done
  mv "$tmp" "$STATE_FILE"
}
load_state() {
  [[ -f "$STATE_FILE" ]] || return 0
  # shellcheck disable=SC1090
  source "$STATE_FILE"
  # Options given on this run win over what was remembered, except where that would break a running setup.
  if [[ -n "${CLI_DOMAIN:-}" && "$CLI_DOMAIN" != "$DOMAIN" ]]; then
    [[ "${LIVE:-}" != new ]] || die "$DOMAIN is switched to the new app; roll back before using another --domain."
    DOMAIN="$CLI_DOMAIN"; TARGET_CONF=""
  fi
  if [[ -n "${CLI_OLD_PORT:-}" && "$CLI_OLD_PORT" != "$OLD_PORT" ]]; then
    [[ "${LIVE:-}" != new ]] || die "$DOMAIN is switched to the new app; roll back before using another --old-port."
    OLD_PORT="$CLI_OLD_PORT"; TARGET_CONF=""
  fi
  if [[ -n "${CLI_NEW_PORT:-}" && -n "${NEW_PORT:-}" && "$CLI_NEW_PORT" != "$NEW_PORT" ]]; then
    die "the new app already runs on port $NEW_PORT, so --new-port $CLI_NEW_PORT can't be used."
  fi
  [[ -n "${CLI_STAGE_HOST:-}" ]] && STAGE_HOST="$CLI_STAGE_HOST"
  [[ -n "${CLI_ADMIN_EMAIL:-}" ]] && ADMIN_EMAIL="$CLI_ADMIN_EMAIL"
  [[ -n "${CLI_TRIPJACK_URL:-}" ]] && TRIPJACK_URL="$CLI_TRIPJACK_URL"
  [[ -n "${CLI_PAYGLOCAL_URL:-}" ]] && PAYGLOCAL_URL="$CLI_PAYGLOCAL_URL"
  return 0
}

# ---------------------------------------------------------------------------------------------------------
# Python helper: env mapping, nginx parsing, compose file. Values are never printed, only names and modes.
write_helper() {
  cat >"$TMPD/mt.py" <<'PYEOF'
import io, json, os, re, subprocess, sys, tarfile, urllib.parse

def envdict(lst):
    d = {}
    for kv in lst or []:
        k, _, v = kv.partition("=")
        d[k] = v
    return d

# The same rule as src/lib/payments/real-money.ts: which addresses are test servers.
TEST_HOST = re.compile(r"(^|[.-])(api)?(test|uat|sandbox|staging)([.-]|$)|^localhost$|^127\.|\.(test|invalid|localhost)$")
TRIPJACK_HOSTS = (("flights", "TRIPJACK_BASE_URL"), ("hotel search", "TRIPJACK_HOTEL_BASE_URL"),
                  ("hotel booking", "TRIPJACK_HOTEL_BOOKER_URL"), ("cabs", "TRIPJACK_CABS_BASE_URL"))

def host_of(url):
    try: return (urllib.parse.urlparse(url).hostname or url).lower()
    except ValueError: return url.lower()

def is_test_host(url): return bool(TEST_HOST.search(host_of(url)))

def container_file(cid, path):
    """A file as the old container itself sees it. Nothing is opened on the host, where a link inside the
    container could point at one of the host's own files."""
    r = subprocess.run(["docker", "exec", cid, "head", "-c", "65536", path], capture_output=True)
    if r.returncode == 0 and r.stdout: return r.stdout.decode("utf-8", "replace")
    r = subprocess.run(["docker", "cp", "%s:%s" % (cid, path), "-"], capture_output=True)
    if r.returncode != 0: return None
    try:
        with tarfile.open(fileobj=io.BytesIO(r.stdout)) as t:
            m = t.next()
            if m is None or not m.isreg() or m.size > 65536: return None
            return t.extractfile(m).read().decode("utf-8", "replace")
    except tarfile.TarError:
        return None

def label_for(host, kind):
    host = host or ""
    if kind == "tj":
        if "test" in host: return "TripJack test server"
        if host == "api.tripjack.com": return "TripJack production server"
        return "TripJack server " + host
    if "uat" in host or "sandbox" in host or "test" in host: return "PayGlocal UAT (test) server"
    if host == "api.payglocal.in": return "PayGlocal production server"
    return "PayGlocal server " + host

EXTRA_KEYS = ("TRIPJACK_API_KEY", "TRIPJACK_BASE_URL", "TRIPJACK_PAY_USER_ID", "TRIPJACK_HOTEL_BASE_URL",
              "TRIPJACK_HOTEL_BOOKER_URL", "TRIPJACK_CABS_BASE_URL", "TRIPJACK_CABS_AGENT_EMAIL", "TRIPJACK_CABS_AGENT_PHONE",
              "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "SMTP_URL", "MAIL_FROM")
# Read from extra.env only. PAYMENT_MODE there picks the provider when more than one has keys.
PHONEPE_KEYS = ("PHONEPE_ENV", "PHONEPE_CLIENT_ID", "PHONEPE_CLIENT_VERSION", "PHONEPE_CLIENT_SECRET", "PHONEPE_WEBHOOK_USERNAME", "PHONEPE_WEBHOOK_PASSWORD")
# Optional switches that only come from extra.env (the old app never had them).
TUNING_KEYS = ("SEARCH_BACKGROUND", "SEARCH_BACKGROUND_PER_DAY", "SEARCH_PERSIST", "SEARCH_NEIGHBOUR_DAYS", "SEARCH_WARM_TOP",
               "SEARCH_WARM_ROUTES", "SEARCH_WARM_DAYS", "SEARCH_CALENDAR_FILL", "FLIGHT_INSURANCE", "ENQUIRY_NOTIFY_EMAIL",
               "ALERT_EMAIL", "ALERT_WEBHOOK_URL", "WALLET_ALERT_BELOW", "TRIPJACK_BALANCE_PATH", "JOBS", "JOBS_EVERY_SECONDS", "REFUNDS",
               "SELLER_LEGAL_NAME", "SELLER_GSTIN", "SELLER_PAN", "SELLER_CIN", "GRIEVANCE_OFFICER", "GRIEVANCE_EMAIL",
               "SEARCH_LIMIT_PER_MIN", "ADMIN_2FA", "ADMIN_PATH", "GA_MEASUREMENT_ID", "GOOGLE_SITE_VERIFICATION", "BING_SITE_VERIFICATION", "GOOGLE_BUSINESS_URL",
               "CHATWOOT_URL", "CHATWOOT_WEBSITE_TOKEN",
               "SMS_PROVIDER", "MSG91_AUTH_KEY", "MSG91_SENDER_ID", "MSG91_OTP_TEMPLATE_ID", "MSG91_BOOKING_TEMPLATE_ID",
               "WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BOOKING_TEMPLATE", "WHATSAPP_TEMPLATE_LANG", "OTP_LOGIN", "LEGAL_PAGES_APPROVED", "AIRLINE_LOGO_URL", "KEYS_ENCRYPTION_KEY")
EXTRA_KEYS = EXTRA_KEYS + TUNING_KEYS + PHONEPE_KEYS + ("PAYMENT_MODE",)

def envmap(inspect_path, outdir, app_url, write, tj_override, pg_override, extra_path=""):
    info = json.load(open(inspect_path))[0]
    old = envdict(info["Config"].get("Env"))
    # Values that weren't in the old app go in extra.env (KEY=value lines, root only).
    # They win over the old app's settings, and every build reads them again.
    extra = {}
    if extra_path and os.path.isfile(extra_path):
        for line in open(extra_path):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line: continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'": v = v[1:-1]
            if k in EXTRA_KEYS and v: extra[k] = v
    for k, v in extra.items(): old[k] = v
    workdir = info["Config"].get("WorkingDir") or "/"
    env, out = {}, []
    has = lambda k: bool(old.get(k, "").strip())
    def setv(ours, theirs):
        if has(theirs):
            env[ours] = old[theirs].strip() if not ours.endswith("_PEM") else old[theirs]
            out.append("SET %s (from %s)" % (ours, "extra.env" if theirs in extra else theirs))
            return True
        return False

    # --- TripJack
    if "TRIPJACK_API_KEY" in extra: setv("TRIPJACK_API_KEY", "TRIPJACK_API_KEY")
    else: setv("TRIPJACK_API_KEY", "TRIPJACK_FLIGHT_API_KEY") or setv("TRIPJACK_API_KEY", "TRIPJACK_API_KEY")
    # TripJack now gives one key for flights, hotels, cabs and TripSafe, so the
    # old app's separate hotel and cabs keys are not copied.
    for k in ("TRIPJACK_PAY_USER_ID", "TRIPJACK_CABS_PAY_USER_ID", "TRIPSAFE_PAY_USER_ID", "TRIPJACK_CABS_AGENT_ID"):
        if setv("TRIPJACK_PAY_USER_ID", k): break
    for k in ("TRIPJACK_HOTEL_BASE_URL", "TRIPJACK_HOTEL_BOOKER_URL", "TRIPJACK_HOTEL_REGION_IDS"):
        setv(k, k)
    tj_base, tj_src = None, None
    if tj_override:
        tj_base, tj_src = tj_override, "--tripjack-url"
    else:
        for k in ("TRIPJACK_BASE_URL", "TRIPJACK_FLIGHT_BASE_URL", "TRIPJACK_API_URL", "TRIPJACK_FLIGHT_API_URL", "TRIPJACK_API_BASE_URL", "TRIPJACK_URL"):
            if has(k): tj_base, tj_src = old[k].strip(), k; break
        if not tj_base:
            for k in ("TRIPJACK_ENV", "TRIPJACK_ENVIRONMENT", "TRIPJACK_MODE"):
                v = old.get(k, "").strip().lower()
                if v in ("prod", "production", "live"): tj_base, tj_src = "https://api.tripjack.com", k; break
                if v in ("test", "uat", "sandbox", "staging"): tj_base, tj_src = "https://apitest.tripjack.com", k; break
    if tj_base:
        env["TRIPJACK_BASE_URL"] = tj_base.rstrip("/")
        out.append("SET TRIPJACK_BASE_URL (from %s)" % tj_src)
    for k in ("TRIPJACK_CABS_BASE_URL", "TRIPJACK_CABS_AGENT_EMAIL", "TRIPJACK_CABS_AGENT_PHONE"):
        setv(k, k)
    if env.get("TRIPJACK_API_KEY"):
        env["SUPPLIER_MODE"] = "tripjack"
        # Each product has its own server, so each one is named and any real one makes the trips real.
        used = [(n, env.get(k, "").strip()) for n, k in TRIPJACK_HOSTS]
        real = any(u and not is_test_host(u) for _, u in used)
        desc = "TripJack, " + ", ".join("%s: %s" % (n, (host_of(u) + (" (test)" if is_test_host(u) else " (REAL)")) if u else "TripJack's test server") for n, u in used)
        out.append("TRIPS " + ("real" if real else "test"))
        if not tj_base:
            out.append("WARN the old settings don't say which TripJack server its key is for, so the new app will use TripJack's test server. If the key is a production key, add --tripjack-url https://api.tripjack.com")
        out.append("SUPPLIER tripjack|" + desc)
        if not env.get("TRIPJACK_PAY_USER_ID"):
            out.append("WARN no TripJack wallet user id in the old app, so cab bookings and TripSafe policies won't be issued automatically. Add TRIPJACK_PAY_USER_ID=<id> to /opt/maxtravel-v2/secrets/extra.env and build again")
    else:
        env["SUPPLIER_MODE"] = "mock"
        out.append("TRIPS sample")
        out.append("SUPPLIER mock|sample flights and hotels (no TripJack key found in the old app)")

    # --- Razorpay (the payment provider)
    setv("RAZORPAY_KEY_ID", "RAZORPAY_KEY_ID")
    setv("RAZORPAY_KEY_SECRET", "RAZORPAY_KEY_SECRET")
    setv("RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_WEBHOOK_SECRET")
    rz_ready = bool(env.get("RAZORPAY_KEY_ID") and env.get("RAZORPAY_KEY_SECRET"))

    # --- PhonePe (used when extra.env says PAYMENT_MODE=phonepe, or when there are no Razorpay keys)
    for k in PHONEPE_KEYS:
        if k in extra: setv(k, k)
    pp_env = env.get("PHONEPE_ENV", "").lower()
    pp_ready = pp_env in ("sandbox", "production") and all(env.get(k) for k in ("PHONEPE_CLIENT_ID", "PHONEPE_CLIENT_VERSION", "PHONEPE_CLIENT_SECRET"))
    pp_wanted = extra.get("PAYMENT_MODE", "").strip().lower() == "phonepe"
    if pp_wanted and not pp_ready:
        out.append("WARN extra.env says PAYMENT_MODE=phonepe, but PHONEPE_ENV (sandbox or production), PHONEPE_CLIENT_ID, PHONEPE_CLIENT_VERSION or PHONEPE_CLIENT_SECRET is missing there. PhonePe keys saved in admin Settings still work")

    # --- PayGlocal (only used if there are no Razorpay keys)
    provider = old.get("PAYMENT_PROVIDER", "").strip().lower()
    setv("PAYGLOCAL_MERCHANT_ID", "PAYGLOCAL_MERCHANT_ID")
    setv("PAYGLOCAL_PRIVATE_KID", "PAYGLOCAL_PRIVATE_KEY_ID") or setv("PAYGLOCAL_PRIVATE_KID", "PAYGLOCAL_PRIVATE_KID")
    setv("PAYGLOCAL_PUBLIC_KID", "PAYGLOCAL_PUBLIC_KEY_ID") or setv("PAYGLOCAL_PUBLIC_KID", "PAYGLOCAL_PUBLIC_KID")
    pg_base, pg_src = None, None
    if pg_override:
        pg_base, pg_src = pg_override, "--payglocal-url"
    else:
        for k in ("PAYGLOCAL_BASE_URL", "PAYGLOCAL_API_URL", "PAYGLOCAL_URL"):
            if has(k): pg_base, pg_src = old[k].strip(), k; break
        if not pg_base and has("PAYGLOCAL_ENV"):
            v = old["PAYGLOCAL_ENV"].strip().lower()
            pg_src = "PAYGLOCAL_ENV"
            pg_base = "https://api.payglocal.in" if v in ("prod", "production", "live") else "https://api.uat.payglocal.in"
    if pg_base:
        env["PAYGLOCAL_BASE_URL"] = pg_base.rstrip("/")
        out.append("SET PAYGLOCAL_BASE_URL (from %s)" % pg_src)
    pem_ok = {}
    for ours_env, fname, theirs_path, theirs_inline in (
            ("PAYGLOCAL_PRIVATE_KEY_PATH", "merchant_private.pem", "PAYGLOCAL_PRIVATE_KEY_PATH", "PAYGLOCAL_PRIVATE_KEY"),
            ("PAYGLOCAL_PUBLIC_KEY_PATH", "payglocal_public.pem", "PAYGLOCAL_PUBLIC_KEY_PATH", "PAYGLOCAL_PUBLIC_KEY")):
        content, src = None, None
        if has(theirs_inline):
            content, src = old[theirs_inline].replace("\\n", "\n"), theirs_inline + " (inline)"
        elif has(theirs_path):
            p = old[theirs_path].strip()
            if not p.startswith("/"): p = os.path.normpath(os.path.join(workdir, p))
            content, src = container_file(info["Id"], p), theirs_path + " (read inside the old container)"
        if content and "-----BEGIN" in content:
            if write:
                d = os.path.join(outdir, "pem"); os.makedirs(d, exist_ok=True)
                fp = os.path.join(d, fname)
                with open(fp, "w") as f: f.write(content if content.endswith("\n") else content + "\n")
            env[ours_env] = "/run/maxtravel-secrets/" + fname
            pem_ok[ours_env] = True
            out.append("SET %s (from %s)" % (ours_env, src))
        elif has(theirs_path) or has(theirs_inline):
            out.append("WARN could not read the PayGlocal key named by %s" % (theirs_path if has(theirs_path) else theirs_inline))
    pg_ready = all(env.get(k) for k in ("PAYGLOCAL_MERCHANT_ID", "PAYGLOCAL_PRIVATE_KID", "PAYGLOCAL_PUBLIC_KID")) and len(pem_ok) == 2
    if pp_ready and (pp_wanted or not rz_ready):
        env["PAYMENT_MODE"] = "phonepe"
        out.append("MONEY " + ("real" if pp_env == "production" else "test"))
        out.append("PAYMENT phonepe|PhonePe " + ("live checkout" if pp_env == "production" else "in test mode (sandbox, no real money)"))
        if not (env.get("PHONEPE_WEBHOOK_USERNAME") and env.get("PHONEPE_WEBHOOK_PASSWORD")):
            out.append("WARN no PHONEPE_WEBHOOK_USERNAME and PHONEPE_WEBHOOK_PASSWORD in extra.env. Payments still work, but PhonePe can't report payments and refunds by itself")
    elif rz_ready:
        env["PAYMENT_MODE"] = "razorpay"
        if not env["RAZORPAY_KEY_ID"].startswith("rzp_live_"):
            out.append("MONEY test")
            out.append("PAYMENT razorpay|Razorpay in test mode (not rzp_live_ keys, no real money)")
        else:
            out.append("MONEY real")
            out.append("PAYMENT razorpay|Razorpay live checkout")
        if not env.get("RAZORPAY_WEBHOOK_SECRET"):
            out.append("WARN no RAZORPAY_WEBHOOK_SECRET in the old app. Payments still work, but add a webhook in the Razorpay Dashboard so a payment is confirmed even if the shopper closes the page")
    elif pg_ready and provider in ("", "payglocal"):
        env["PAYMENT_MODE"] = "payglocal"
        env.setdefault("PAYGLOCAL_BASE_URL", "https://api.uat.payglocal.in")
        host = host_of(env["PAYGLOCAL_BASE_URL"])
        out.append("MONEY " + ("test" if is_test_host(env["PAYGLOCAL_BASE_URL"]) else "real"))
        if not pg_base:
            out.append("WARN the old settings don't say which PayGlocal server its keys are for, so the new app will use PayGlocal's UAT (test) server. For production add --payglocal-url https://api.payglocal.in")
        out.append("PAYMENT payglocal|PayGlocal checkout on the " + label_for(host, "pg"))
    else:
        env["PAYMENT_MODE"] = "mock"
        out.append("MONEY test")
        missing = [k for k in ("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET") if not env.get(k)]
        out.append("PAYMENT mock|test payments only, no real money (no Razorpay keys in the old app, missing: %s; add them to /opt/maxtravel-v2/secrets/extra.env and build again)" % ", ".join(missing))

    # --- Email
    if has("SMTP_URL"):
        setv("SMTP_URL", "SMTP_URL")
    elif has("SMTP_HOST"):
        port = old.get("SMTP_PORT", "").strip()
        secure = old.get("SMTP_SECURE", "").strip().lower() in ("1", "true", "yes", "on") or port == "465"
        auth = ""
        if has("SMTP_USER"):
            auth = urllib.parse.quote(old["SMTP_USER"].strip(), safe="")
            pw = old.get("SMTP_PASSWORD") or old.get("SMTP_PASS") or ""
            if pw: auth += ":" + urllib.parse.quote(pw, safe="")
            auth += "@"
        smtp_host = old["SMTP_HOST"].strip()
        env["SMTP_URL"] = "%s://%s%s%s" % ("smtps" if secure else "smtp", auth, smtp_host, (":" + port) if port else "")
        # Without this a mail server connection could be kept unencrypted by someone on the way.
        if not secure and smtp_host not in ("localhost", "127.0.0.1", "::1"): env["SMTP_URL"] += "?requireTLS=true"
        out.append("SET SMTP_URL (built from SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD)")
    else:
        out.append("WARN no SMTP settings in the old app, so the new app won't send emails")
    setv("MAIL_FROM", "MAIL_FROM") or setv("MAIL_FROM", "SMTP_FROM")
    for k in TUNING_KEYS:
        if k in extra: setv(k, k)

    env["APP_URL"] = app_url
    out.append("SET APP_URL (%s)" % app_url)
    out.append("SKIP DATABASE_URL, auth secrets and the other old settings: the new app gets its own database and a new sign-in secret")
    if write:
        fp = os.path.join(outdir, "app-env.json")
        with open(fp, "w") as f: json.dump(env, f)
        os.chmod(fp, 0o600)
    print("\n".join(out))

def drift(app_inspect, env_json):
    """Names of settings that differ between the running new app and what a build would write now."""
    run = envdict(json.load(open(app_inspect))[0]["Config"].get("Env"))
    want = json.load(open(env_json))
    print(" ".join(sorted(k for k in set(want) | (set(run) & (set(EXTRA_KEYS) | {"SUPPLIER_MODE", "PAYMENT_MODE"})) if run.get(k, "") != str(want.get(k, "")))))

def old_dbname(inspect_path):
    info = json.load(open(inspect_path))[0]
    old = envdict(info["Config"].get("Env"))
    u = old.get("DATABASE_URL") or old.get("MIGRATION_DATABASE_URL") or ""
    try:
        name = urllib.parse.urlparse(u).path.lstrip("/")
    except ValueError:
        name = ""
    print(name if re.fullmatch(r"[A-Za-z0-9_\-]+", name or "") else "")

def compose(env_json, secrets, image, port, out, db_mem, app_mem, subnet=""):
    env = json.load(open(env_json))
    dbpw = open(os.path.join(secrets, "db-password")).read().strip()
    env["AUTH_SECRET"] = open(os.path.join(secrets, "auth-secret")).read().strip()
    data_key = os.path.join(secrets, "data-key")
    if os.path.exists(data_key): env["DATA_ENCRYPTION_KEY"] = open(data_key).read().strip()
    env["DATABASE_URL"] = "postgresql://maxtravel:%s@db:5432/maxtravel?schema=public" % dbpw
    esc = lambda v: str(v).replace("$", "$$")
    labels = {"in.maxtravel.deploy": "maxtravel-v2"}
    doc = {
        "name": "maxtravel-v2",
        "services": {
            "db": {
                "image": "postgres:17-alpine",
                "restart": "unless-stopped",
                "environment": {"POSTGRES_USER": "maxtravel", "POSTGRES_PASSWORD": esc(dbpw), "POSTGRES_DB": "maxtravel"},
                "volumes": ["pgdata:/var/lib/postgresql/data"],
                "healthcheck": {"test": ["CMD-SHELL", "pg_isready -U maxtravel -d maxtravel"], "interval": "5s", "timeout": "5s", "retries": 30},
                "mem_limit": db_mem, "memswap_limit": db_mem, "shm_size": "128m",
                "labels": labels,
            },
            "app": {
                "image": image,
                "restart": "unless-stopped",
                "init": True,
                "depends_on": {"db": {"condition": "service_healthy"}},
                "environment": {k: esc(v) for k, v in env.items()},
                "ports": ["127.0.0.1:%s:3000" % port],
                "volumes": ["%s:/run/maxtravel-secrets:ro" % os.path.join(secrets, "pem")],
                "mem_limit": app_mem, "memswap_limit": app_mem,
                "labels": labels,
            },
        },
        "volumes": {"pgdata": {"labels": labels}},
    }
    if subnet:
        # A fixed, free subnet: servers with many Docker projects can run out of Docker's default address pools.
        doc["networks"] = {"default": {"ipam": {"config": [{"subnet": subnet}]}, "labels": labels}}
    with open(out + ".tmp", "w") as f: json.dump(doc, f, indent=1)
    os.chmod(out + ".tmp", 0o600)
    os.replace(out + ".tmp", out)

def pgschema(src, dst):
    s = open(src).read()
    s = re.sub(r"datasource\s+db\s*\{[^}]*\}", 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}', s, count=1)
    def gen(m):
        body = m.group(1)
        if "binaryTargets" not in body:
            body = body.rstrip() + '\n  binaryTargets = ["native", "debian-openssl-3.0.x"]\n'
        return "generator client {" + body + "}"
    s = re.sub(r"generator\s+client\s*\{([^}]*)\}", gen, s, count=1)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, "w").write(s)

# ---- nginx -T parsing
def tokenize(text):
    toks = []
    for line in text.split("\n"):
        line = re.sub(r"(^|\s)#.*$", "", line)
        toks += re.findall(r'"[^"]*"|\'[^\']*\'|[{};]|[^\s{};]+', line)
    return toks

def parse(toks, i=0):
    items, cur = [], []
    while i < len(toks):
        t = toks[i]
        if t == ";":
            if cur: items.append((cur[0], cur[1:], None))
            cur = []
        elif t == "{":
            kids, i = parse(toks, i + 1)
            items.append((cur[0] if cur else "", cur[1:], kids)); cur = []
        elif t == "}":
            return items, i
        else:
            cur.append(t.strip("\"'"))
        i += 1
    return items, i

def walk(items):
    for it in items:
        yield it
        if it[2]: yield from walk(it[2])

def port_of(target, upstreams):
    m = re.match(r"https?://([^/;]+)", target)
    if not m: return []
    hp = m.group(1)
    if hp in upstreams: return upstreams[hp]
    m2 = re.match(r"^(\[[^\]]+\]|[^:]+)(?::(\d+))?$", hp)
    if not m2: return []
    return [(m2.group(1), m2.group(2) or ("443" if target.startswith("https") else "80"))]

def proxied(items, inherited):
    """(proxy_pass target, header settings in force there) for every location. nginx only inherits
    proxy_set_header lines from the outer level when the inner level has none of its own."""
    own = [a for n, a, k in items if n == "proxy_set_header" and len(a) >= 2]
    now = own or inherited
    for n, a, k in items:
        if n == "proxy_pass" and a: yield a[0], now
        elif k is not None: yield from proxied(k, now)

def sets_real_ip(hdrs): return any(h[0].lower() == "x-real-ip" and h[1] == "$remote_addr" for h in hdrs)

def nginxscan(domain, old_port, protect, new_port=""):
    text = sys.stdin.read()
    files, cur, buf = {}, None, []
    for line in text.split("\n"):
        m = re.match(r"^# configuration file (.+):$", line)
        if m:
            if cur: files[cur] = "\n".join(buf)
            cur, buf = m.group(1), []
        elif cur:
            buf.append(line)
    if cur: files[cur] = "\n".join(buf)
    trees = {f: parse(tokenize(t))[0] for f, t in files.items()}
    upstreams = {}
    for f, tree in trees.items():
        for name, args, kids in walk(tree):
            if name == "upstream" and kids and args:
                upstreams[args[0]] = [port_of("http://" + a[0], {})[0] for n, a, k in kids if n == "server" and a]
    loop = ("127.0.0.1", "localhost", "[::1]", "0.0.0.0")
    res = {"files": sorted(files), "targets": [], "names_in_target": [], "others_to_old_port": [], "protected_files": [],
           "ports_referenced": [], "all_server_names": {}, "real_ip": "yes"}
    http_headers = [a for t in trees.values() for n, a, k in (t + [x for i in t if i[0] == "http" and i[2] for x in i[2]]) if n == "proxy_set_header" and len(a) >= 2]
    ports = set()
    for f, tree in trees.items():
        names_here = []
        for name, args, kids in walk(tree):
            if name == "server" and kids is not None:
                names = [a for n, a2, k in kids if n == "server_name" for a in a2]
                names_here += names
                proxies = []
                for n, a, k in walk(kids):
                    if n == "proxy_pass" and a:
                        for h, p in port_of(a[0], upstreams): proxies.append((h, p)); ports.add(p)
                if domain in names or ("www." + domain) in names:
                    for target, hdrs in proxied(kids, http_headers):
                        if any(h in loop and p in (old_port, new_port) for h, p in port_of(target, upstreams)) and not sets_real_ip(hdrs):
                            res["real_ip"] = "no"
                to_old = any(h in loop and p == old_port for h, p in proxies)
                if to_old:
                    if domain in names or ("www." + domain) in names:
                        res["targets"].append(f)
                    else:
                        res["others_to_old_port"].append({"file": f, "names": names})
            if name == "upstream" and kids:
                for n, a, k in kids:
                    if n == "server" and a:
                        hp = port_of("http://" + a[0], {})
                        if hp: ports.add(hp[0][1])
        res["all_server_names"][f] = sorted(set(names_here))
        if re.search(protect, os.path.basename(f), re.I) or any(re.search(protect, n, re.I) for n in names_here):
            res["protected_files"].append(f)
    res["targets"] = sorted(set(res["targets"]))
    for f in res["targets"]:
        res["names_in_target"] += res["all_server_names"].get(f, [])
    res["names_in_target"] = sorted(set(res["names_in_target"]))
    res["ports_referenced"] = sorted(ports)
    print(json.dumps(res))

def pick_subnet():
    import ipaddress
    used = []
    ids = subprocess.run(["docker", "network", "ls", "-q"], capture_output=True, text=True).stdout.split()
    if ids:
        nets = json.loads(subprocess.run(["docker", "network", "inspect"] + ids, capture_output=True, text=True).stdout or "[]")
        for n in nets:
            for c in ((n.get("IPAM") or {}).get("Config") or []):
                try: used.append(ipaddress.ip_network(c.get("Subnet", ""), strict=False))
                except ValueError: pass
    for line in subprocess.run(["ip", "-4", "route"], capture_output=True, text=True).stdout.splitlines():
        tok = line.split()[0] if line.split() else ""
        if tok == "default": continue
        try: used.append(ipaddress.ip_network(tok, strict=False))
        except ValueError: pass
    for line in subprocess.run(["ip", "-4", "-o", "addr"], capture_output=True, text=True).stdout.splitlines():
        parts = line.split()
        if "inet" in parts:
            try: used.append(ipaddress.ip_network(parts[parts.index("inet") + 1], strict=False))
            except ValueError: pass
    for second in (213, 214, 215, 216):
        for third in range(256):
            cand = ipaddress.ip_network("10.%d.%d.0/24" % (second, third))
            if not any(cand.overlaps(u) for u in used if u.version == 4):
                print(cand); return
    print("")

def jget(path, *keys):
    d = json.load(open(path))
    for k in keys: d = d[k]
    if isinstance(d, list): print("\n".join(str(x) for x in d))
    elif isinstance(d, dict): print(json.dumps(d))
    else: print(d)

if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "envmap": envmap(a[1], a[2], a[3], a[4] == "write", a[5], a[6], a[7] if len(a) > 7 else "")
    elif a[0] == "dbname": old_dbname(a[1])
    elif a[0] == "compose": compose(*a[1:])
    elif a[0] == "pgschema": pgschema(a[1], a[2])
    elif a[0] == "drift": drift(a[1], a[2])
    elif a[0] == "nginxscan": nginxscan(*a[1:])
    elif a[0] == "jget": jget(a[1], *a[2:])
    elif a[0] == "subnet": pick_subnet()
PYEOF
}
py() { python3 -I "$TMPD/mt.py" "$@"; }

# ---------------------------------------------------------------------------------------------------------
# Discovery (read-only)
dc() { docker compose -p "$PROJECT" -f "$COMPOSE" "$@"; }
is_ours_name() { [[ "$1" == "$PROJECT"-* || "$1" == "$PROJECT"_* ]]; }

port_busy() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"; }

pick_port() {
  local p=3150 refs pub
  refs=" $(py jget "$TMPD/nginx.json" ports_referenced | tr '\n' ' ') "
  pub=" $(docker ps -a --format '{{.Ports}}' | grep -oE ':[0-9]+->' | grep -oE '[0-9]+' | tr '\n' ' ') "
  while :; do
    if ! port_busy "$p" && [[ "$refs" != *" $p "* && "$pub" != *" $p "* && " $PROTECTED_PORTS " != *" $p "* ]]; then echo "$p"; return; fi
    p=$((p + 1)); [[ $p -lt 3300 ]] || die "no free port between 3150 and 3300"
  done
}

public_ip() {
  ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}'
}

discover() {
  BLOCKERS=()
  command -v docker >/dev/null || die "Docker isn't installed here."
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 (docker compose) isn't available."
  command -v nginx >/dev/null || die "nginx isn't installed here."
  command -v python3 >/dev/null || die "python3 is needed (it ships with Ubuntu)."
  for c in curl git openssl ss sha256sum; do command -v "$c" >/dev/null || die "$c is needed."; done
  write_helper
  load_state

  # Old app: the container publishing OLD_PORT.
  OLD_CID="$(docker ps --format '{{.ID}}\t{{.Ports}}' | awk -F'\t' -v p=":$OLD_PORT->" 'index($2,p){print $1; exit}')"
  if [[ -z "$OLD_CID" ]]; then
    BLOCKERS+=("no running container publishes port $OLD_PORT (the old app). Check with: docker ps")
    OLD_NAME=""; OLD_PROJECT=""
  else
    docker inspect "$OLD_CID" >"$TMPD/old.json"; chmod 600 "$TMPD/old.json"
    OLD_NAME="$(docker inspect -f '{{.Name}}' "$OLD_CID" | sed 's#^/##')"
    OLD_PROJECT="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$OLD_CID" 2>/dev/null || true)"
    OLD_WORKDIR="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$OLD_CID" 2>/dev/null || true)"
    if is_ours_name "$OLD_NAME" || [[ "$OLD_PROJECT" == "$PROJECT" ]]; then
      BLOCKERS+=("port $OLD_PORT is served by this script's own app, not the old one (already switched?)")
    fi
    if [[ "$OLD_NAME" =~ $PROTECT || "$OLD_PROJECT" =~ $PROTECT ]]; then
      BLOCKERS+=("the app on port $OLD_PORT looks like the CRM ($OLD_NAME), which this script must not touch")
    fi
  fi
  # Old database: a postgres container in the same compose project.
  OLD_DB_CID=""; OLD_DB_NAME=""
  if [[ -n "${OLD_PROJECT:-}" ]]; then
    OLD_DB_CID="$(docker ps --filter "label=com.docker.compose.project=$OLD_PROJECT" --format '{{.ID}}\t{{.Image}}\t{{.Names}}' \
      | awk -F'\t' 'tolower($2) ~ /postgres/ {print $1; exit}')"
    [[ -n "$OLD_DB_CID" ]] && OLD_DB_NAME="$(docker inspect -f '{{.Name}}' "$OLD_DB_CID" | sed 's#^/##')"
  fi

  # Protected (CRM) containers and ports.
  PROTECTED_CONTAINERS="$(docker ps -a --format '{{.Names}}' | grep -iE "$PROTECT" | tr '\n' ' ' || true)"
  PROTECTED_PORTS="$(docker ps -a --format '{{.Names}}\t{{.Ports}}' | awk -F'\t' -v re="$PROTECT" 'tolower($1) ~ re {print $2}' \
    | grep -oE ':[0-9]+->' | grep -oE '[0-9]+' | sort -u | tr '\n' ' ' || true)"

  # nginx: which file serves DOMAIN with proxy_pass to OLD_PORT.
  nginx -T 2>/dev/null >"$TMPD/nginx-T.txt" || { nginx -t || true; die "nginx -T failed, so I can't read the web server setup."; }
  py nginxscan "$DOMAIN" "$OLD_PORT" "$PROTECT" "${NEW_PORT:-}" <"$TMPD/nginx-T.txt" >"$TMPD/nginx.json"
  mapfile -t TARGETS < <(py jget "$TMPD/nginx.json" targets)
  mapfile -t PROTECTED_FILES < <(py jget "$TMPD/nginx.json" protected_files)
  NGINX_FILES_LIST="$(py jget "$TMPD/nginx.json" files)"
  if [[ "${LIVE:-}" == new && -n "${TARGET_CONF:-}" ]]; then
    : # after cutover the file points at NEW_PORT; keep the recorded target
  elif [[ ${#TARGETS[@]} -eq 1 && -n "${TARGETS[0]}" ]]; then
    TARGET_CONF="${TARGETS[0]}"
  elif [[ ${#TARGETS[@]} -gt 1 ]]; then
    BLOCKERS+=("more than one nginx file sends $DOMAIN to port $OLD_PORT: ${TARGETS[*]}")
    TARGET_CONF=""
  else
    BLOCKERS+=("no nginx file sends $DOMAIN to port $OLD_PORT")
    TARGET_CONF=""
  fi
  if [[ -n "${TARGET_CONF:-}" ]]; then
    local pf; for pf in "${PROTECTED_FILES[@]}"; do
      [[ -n "$pf" && "$pf" == "$TARGET_CONF" ]] && BLOCKERS+=("$TARGET_CONF also serves a CRM site, and the CRM must not be touched")
    done
    local tn; tn="$(py jget "$TMPD/nginx.json" names_in_target | tr '\n' ' ')"
    [[ "$tn" =~ $PROTECT ]] && BLOCKERS+=("$TARGET_CONF has a CRM name in it ($tn)")
  fi

  [[ -n "$NEW_PORT" ]] || NEW_PORT="$(pick_port)"
  if [[ " $PROTECTED_PORTS " == *" $NEW_PORT "* || "$NEW_PORT" == "$OLD_PORT" ]]; then BLOCKERS+=("port $NEW_PORT can't be used"); fi
  [[ -n "$STAGE_HOST" ]] || STAGE_HOST="maxtravel-v2.$(public_ip | tr . -).sslip.io"

  # This script's own project must not collide with something that already exists.
  local foreign
  foreign="$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Names}}\t{{.Label "in.maxtravel.deploy"}}' \
    | awk -F'\t' '$2 != "maxtravel-v2" {print $1}' | tr '\n' ' ')"
  [[ -z "${foreign// /}" ]] || BLOCKERS+=("a Docker project called $PROJECT already exists and isn't this script's ($foreign)")
}

# The app's sign-in limits count visitors by the X-Real-IP header. If nginx doesn't set it, a visitor can
# send any value and never reach a limit. Returns 1 (and says what to add) when it is missing.
check_real_ip() {
  [[ "$(py jget "$TMPD/nginx.json" real_ip)" == yes ]] && return 0
  warn "the $DOMAIN block in ${TARGET_CONF:-nginx} doesn't set X-Real-IP, so visitors could get around the sign-in limits."
  say "        Add this line next to its proxy_pass, then run: nginx -t && systemctl reload nginx"
  say "            proxy_set_header X-Real-IP \$remote_addr;"
  return 1
}

# What checkout does in a running copy of the new app (it also knows the keys saved in admin Settings):
# open = real trips and real payments, test = no real money and no real trips, closed = the two don't match,
# so the app refuses checkout. Empty when the copy is too old to say.
checkout_state() {  # checkout_state PORT
  curl --noproxy '*' -s --max-time 30 "http://127.0.0.1:$1/api/health" \
    | python3 -I -c 'import json,sys
try: print(json.load(sys.stdin).get("checkout",""))
except Exception: print("")' || true
}

# Real trips paid with test money, or the other way round. The app refuses checkout then.
mode_warning() {
  if [[ "$TRIPS_KIND" == real && "$MONEY_KIND" == test ]]; then
    warn "TripJack would make real bookings but payments would be test payments. The app keeps checkout closed until the two match (live Razorpay keys here or in admin Settings)."
  elif [[ "$TRIPS_KIND" == sample && "$MONEY_KIND" == real ]]; then
    warn "payments would be real but flights and hotels only samples. The app keeps checkout closed until there is a TripJack key."
  elif [[ "$TRIPS_KIND" == test && "$MONEY_KIND" == real ]]; then
    warn "payments would be real but TripJack is on its test servers. The app keeps checkout closed until TripJack's live server addresses are set (here or in admin Settings)."
  elif [[ "$TRIPS_KIND" != real || "$MONEY_KIND" != real ]]; then
    warn "part of the new app would run on sample data, TripJack's test server or test payments (above). Customers would see that after cutover."
  fi
}

env_preview() {
  [[ -f "$TMPD/old.json" ]] || return 0
  py envmap "$TMPD/old.json" "$TMPD" "https://$DOMAIN" preview "$TRIPJACK_URL" "$PAYGLOCAL_URL" "$SECRETS/extra.env" >"$TMPD/envmap.txt"
  SUPPLIER_DESC="$(grep '^SUPPLIER ' "$TMPD/envmap.txt" | cut -d'|' -f2-)"
  PAYMENT_DESC="$(grep '^PAYMENT ' "$TMPD/envmap.txt" | cut -d'|' -f2-)"
  TRIPS_KIND="$(sed -n 's/^TRIPS //p' "$TMPD/envmap.txt" | tail -1)"
  MONEY_KIND="$(sed -n 's/^MONEY //p' "$TMPD/envmap.txt" | tail -1)"
}

print_env_preview() {
  grep '^SET ' "$TMPD/envmap.txt" | sed 's/^SET /  set   /'
  grep '^SKIP ' "$TMPD/envmap.txt" | sed 's/^SKIP /  skip  /'
  grep '^WARN ' "$TMPD/envmap.txt" | sed 's/^WARN //' | while IFS= read -r l; do warn "$l"; done
  say ""
  say "  ${B}The new app would run with:${N}"
  say "    TripJack (flights, hotels, cabs, TripSafe): $SUPPLIER_DESC"
  say "    Payments: $PAYMENT_DESC"
}

# Fingerprint of everything that isn't ours, to prove afterwards nothing else changed.
snapshot_others() {
  local out="$1" id
  : >"$out"
  for id in $(docker ps -aq --no-trunc); do
    docker inspect -f '{{.Id}} {{.Name}} {{.State.Status}} {{.State.StartedAt}} {{.RestartCount}} {{index .Config.Labels "com.docker.compose.project"}}' "$id" 2>/dev/null
  done | awk -v p="$PROJECT" '$6 != p && $2 !~ "^/"p"-"' | sort >>"$out"
  local f
  while IFS= read -r f; do
    [[ -n "$f" && -f "$f" ]] || continue
    [[ "$f" == "$STAGE_CONF" ]] && continue
    printf 'nginx %s %s\n' "$(sha256sum "$f" | cut -c1-64)" "$f"
  done <<<"$(nginx -T 2>/dev/null | sed -n 's/^# configuration file \(.*\):$/\1/p')" >>"$out"
}

verify_others() {
  local before="$1" after="$TMPD/after.txt" allowed="${2:-}"
  snapshot_others "$after"
  if [[ -n "$allowed" ]]; then
    grep -v " $allowed\$" "$before" >"$before.f" || true; grep -v " $allowed\$" "$after" >"$after.f" || true
  else cp "$before" "$before.f"; cp "$after" "$after.f"; fi
  local nc nf
  nc="$(grep -vc '^nginx ' "$before.f" || true)"; nf="$(grep -c '^nginx ' "$before.f" || true)"
  if diff -q "$before.f" "$after.f" >/dev/null; then
    ok "nothing else changed: $nc other containers (CRM included) and $nf other nginx files checked"
  else
    warn "something outside this script changed while it ran (another app restarting, for example):"
    # diff exits 1 when it finds differences, which would stop the script here (set -e with pipefail).
    { diff "$before.f" "$after.f" || true; } | awk '
      /^[<>] nginx / {print "        " ($1 == "<" ? "before" : "after ") "  " $4; next}
      /^[<>]/ {print "        " ($1 == "<" ? "before" : "after ") "  " substr($3, 2) " " $4 ", started " substr($5, 1, 19) ", " $6 " restarts"}' | sed -n 1,20p
  fi
}

# ---------------------------------------------------------------------------------------------------------
health_paths() {
  local d; d="$(date -u -d '+14 days' +%Y-%m-%d)"
  printf '%s\n' "/" "/api/health" "/flights?from=DEL&to=BOM&date=$d" "/hotels" "/cabs" "/tours" "/login" "${1:-/admin}/login" "/corporate/login"
}

# ---------------- The admin panel's address ----------------
# ADMIN_PATH in extra.env moves the panel from /admin to an address of your own. Prints that address, or /admin.
admin_wanted() {
  local v; v="$(extra_get ADMIN_PATH | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
  while [[ "$v" == /* ]]; do v="${v#/}"; done
  while [[ "$v" == */ ]]; do v="${v%/}"; done
  printf '/%s' "${v:-admin}"
}
# Asked before a build, so a value the app would ignore is noticed while nothing has changed yet.
admin_path_ok() {
  local v; v="$(admin_wanted)"; v="${v#/}"
  [[ "$v" =~ ^[a-z0-9][a-z0-9-]{1,63}$ ]] || return 1
  # The same list as src/lib/admin/path.ts: addresses the site already uses.
  case "$v" in
    about|account|airline-logo|api|booking|brand|cabs|chat-config|checkout|contact|corporate|destination-photo|fees|flights|forgot-password|hotels|insurance|login|pay|pricing|privacy|refund-policy|reset-password|shipping-policy|signup|terms|tours|trips|visa) return 1 ;;
  esac
}
# Where the version answering on this port has its panel. Asked rather than assumed: an earlier version doesn't
# know ADMIN_PATH and stays at /admin, and a changed extra.env only counts after the next build.
admin_base_on() {
  local port="$1" p ours
  # The running app's own setting first: extra.env may have changed since it was built.
  ours="$(docker exec "${PROJECT}-app-1" printenv ADMIN_PATH 2>/dev/null | tr -d '/[:space:]' || true)"
  for p in "${ours:+/$ours}" "$(admin_wanted)" /admin; do
    [[ -n "$p" ]] || continue
    if [[ "$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 60 "http://127.0.0.1:$port$p/login" || true)" == 200 ]]; then printf '%s' "$p"; return 0; fi
  done
  printf '/admin'
}
wait_http() {
  local url="$1"
  for _ in $(seq 1 90); do
    curl --noproxy '*' -s -o /dev/null --max-time 5 "$url" && return 0
    sleep 2
  done
  return 1
}
health_check() {
  local port="$1" p code fails=0
  while IFS= read -r p; do
    # Asked the way nginx asks: over https, which the app builds its own addresses from.
    code="$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 90 -H 'X-Forwarded-Proto: https' "http://127.0.0.1:$port$p" || echo 000)"
    if [[ "$code" == 200 ]]; then ok "$p -> 200"; else bad "$p -> $code"; fails=$((fails + 1)); fi
  done < <(health_paths "$(admin_base_on "$port")")
  [[ $fails -eq 0 ]]
}
site_fetch() {  # site_fetch OUTFILE [PATH] -> prints http code for https://DOMAIN/PATH through nginx on this server
  curl --noproxy '*' -sk -o "$1" -w '%{http_code}' --max-time 60 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN${2:-/login}" || echo 000
}
# Is the site served by the new build? Compare a file only this build has, fetched through nginx and directly.
served_by_new() {
  local m="/_next/static/$BUILD_ID/_buildManifest.js" a b
  a="$(curl --noproxy '*' -s --max-time 30 "http://127.0.0.1:$NEW_PORT$m" | sha256sum | cut -c1-64)"
  [[ "$(site_fetch "$TMPD/marker" "$m")" == 200 ]] || return 1
  b="$(sha256sum <"$TMPD/marker" | cut -c1-64)"
  [[ "$a" == "$b" ]]
}

# ---------------------------------------------------------------------------------------------------------
report_check() {
  head1 "Server"
  say "  $(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-linux}"), Docker $(docker version -f '{{.Server.Version}}' 2>/dev/null), $(docker compose version --short 2>/dev/null | sed 's/^/Compose /')"
  local free_gb mem_av swap
  free_gb="$(df -BG --output=avail "$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || echo /var/lib/docker)" 2>/dev/null | tail -1 | tr -dc 0-9)"
  mem_av="$(free -m | awk '/^Mem:/{print $7}')"; swap="$(free -m | awk '/^Swap:/{ if ($2>0) printf "%d%%", $3*100/$2; else print "none"}')"
  if [[ "${free_gb:-0}" -ge 10 ]]; then ok "disk: ${free_gb} GB free"; elif [[ "${free_gb:-0}" -ge $MIN_FREE_GB ]]; then warn "disk: only ${free_gb} GB free (the build needs about 3 GB)"; else bad "disk: only ${free_gb} GB free; the build needs at least $MIN_FREE_GB GB"; BLOCKERS+=("not enough free disk"); fi
  if [[ "${mem_av:-0}" -ge 2000 ]]; then ok "memory: ${mem_av} MB available, swap used $swap"; else warn "memory: ${mem_av} MB available, swap used $swap. The build is capped at $BUILD_MEM so it can't push other apps out of memory, but it may fail if memory runs short."; fi

  head1 "Old app (left running, never changed)"
  if [[ -n "${OLD_CID:-}" ]]; then
    ok "port $OLD_PORT: container $OLD_NAME (project ${OLD_PROJECT:-none}${OLD_WORKDIR:+, $OLD_WORKDIR})"
    if [[ -n "$OLD_DB_CID" ]]; then ok "its database: $OLD_DB_NAME (backed up with pg_dump at cutover)"; else warn "no Postgres container found in its project; cutover can't back up its database"; fi
  fi
  head1 "Web server"
  if [[ -n "${TARGET_CONF:-}" ]]; then
    ok "$DOMAIN -> 127.0.0.1:$([[ "${LIVE:-}" == new ]] && echo "$NEW_PORT (new app)" || echo "$OLD_PORT (old app)") in $TARGET_CONF"
    say "        names in that file: $(py jget "$TMPD/nginx.json" names_in_target | tr '\n' ' ')"
    say "        cutover changes only the proxy_pass port there; every other nginx file is left alone"
    check_real_ip || true
  fi
  local others; others="$(py jget "$TMPD/nginx.json" others_to_old_port)"
  [[ "$others" == "[]" || -z "$others" ]] || warn "other sites also point at port $OLD_PORT and will stay on the old app: $others"
  head1 "Protected (never touched)"
  say "  CRM containers: ${PROTECTED_CONTAINERS:-none found}"
  say "  CRM ports: ${PROTECTED_PORTS:-none}"
  say "  CRM nginx files: $(printf '%s ' "${PROTECTED_FILES[@]}")"
  say "  Every other container, network, volume and nginx file is also left as it is."

  head1 "Settings the new app would reuse (names only)"
  if [[ -f "$TMPD/old.json" ]]; then print_env_preview; mode_warning; fi
  say ""
  say "  Old bookings, customers and logins stay in the old app's database. The new app starts with its own"
  say "  empty database (the two apps store data differently), plus an admin login: $ADMIN_EMAIL"

  head1 "Plan"
  say "  New app: Docker project $PROJECT (app + its own Postgres), on 127.0.0.1:$NEW_PORT, files in $BASE_DIR"
  say "  Optional test address: http(s)://$STAGE_HOST"
  if [[ -n "${IMAGE:-}" ]]; then say "  Built: $IMAGE ($BUILT_AT), live: ${LIVE:-old}"; fi

  head1 "Result"
  if [[ ${#BLOCKERS[@]} -gt 0 ]]; then
    local b; for b in "${BLOCKERS[@]}"; do bad "$b"; done
    say ""; say "Nothing was changed."
    return 1
  fi
  ok "ready. Nothing was changed. Next: sudo bash $0 build"
}

# ---------------------------------------------------------------------------------------------------------
# Package code runs in the builder and owns the release folder, so it may leave links there that point
# anywhere on this server. Root must not read or write a file in that folder after the first builder run:
# results come out through the container's own output, and files go in as read-only mounts (BUILDER_ARGS).
BUILDER_ARGS=()
builder() {  # builder RELEASE_DIR COMMAND... : run in a memory-capped node container on our network
  local rel="$1"; shift
  local extra=()
  if [[ -n "${MT_BUILD_PROXY:-}" ]]; then
    extra+=(--add-host host.docker.internal:host-gateway -e "HTTP_PROXY=$MT_BUILD_PROXY" -e "HTTPS_PROXY=$MT_BUILD_PROXY"
            -e "http_proxy=$MT_BUILD_PROXY" -e "https_proxy=$MT_BUILD_PROXY" -e "NO_PROXY=db,localhost,127.0.0.1" -e "no_proxy=db,localhost,127.0.0.1")
  fi
  if [[ -n "${MT_BUILD_CA:-}" ]]; then extra+=(-v "$MT_BUILD_CA:/etc/mt-extra-ca.crt:ro" -e NODE_EXTRA_CA_CERTS=/etc/mt-extra-ca.crt); fi
  # The database address goes in by name only: other accounts can read a program's arguments.
  DATABASE_URL="$DBURL" docker run --rm --label "$OWNER_LABEL" --network "${PROJECT}_default" \
    --memory "$BUILD_MEM" --memory-swap "$BUILD_MEM" --user 1000:1000 \
    -v "$rel:/app" -v "$BASE_DIR/cache/npm:/home/node/.npm" -w /app \
    -e HOME=/home/node -e NEXT_TELEMETRY_DISABLED=1 -e NODE_OPTIONS=--max-old-space-size=1536 \
    -e DATABASE_URL -e "APP_URL=https://$DOMAIN" "${extra[@]}" "${BUILDER_ARGS[@]}" \
    "$BASE_IMAGE" "$@"
}

# Reads GitHub with this server's own key when there is one. GitHub's address is checked against its published
# key, and git never stops to ask for a name and password.
github_access() {
  export GIT_TERMINAL_PROMPT=0
  [[ -f "$GIT_KEY" && "$REPO_URL" == https://github.com/* ]] || return 0
  REPO_URL="git@github.com:${REPO_URL#https://github.com/}"
  echo "github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl" >"$TMPD/github-host"
  export GIT_SSH_COMMAND="ssh -i $GIT_KEY -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$TMPD/github-host -o HostKeyAlgorithms=ssh-ed25519"
}

# A copy of this script downloaded for an earlier build can't read settings the newer code needs
# (it once turned Razorpay into sandbox payments), so build refuses to run from an old copy.
script_is_current() {
  [[ -z "$SOURCE" ]] || return 0
  github_access
  case "$REPO_URL" in *github.com[:/]*) ;; *) return 0 ;; esac
  local file=deploy/vps/maxtravel-docker.sh latest="$TMPD/latest-code"
  rm -rf "$latest"
  if ! git clone -q --depth 1 --no-checkout --branch "$REF" "$REPO_URL" "$latest" 2>/dev/null \
    || ! git -C "$latest" show "HEAD:$file" >"$TMPD/latest-script.sh" 2>/dev/null; then
    rm -rf "$latest"
    warn "couldn't check whether this script is the newest version"
    return 0
  fi
  rm -rf "$latest"
  cmp -s "$TMPD/latest-script.sh" "${BASH_SOURCE[0]}" && return 0
  grep -q '^script_is_current()' "$TMPD/latest-script.sh" || return 0
  local get="sudo git -C $CODE_DIR fetch -q --depth 1 origin $REF && sudo git -C $CODE_DIR checkout -q -f FETCH_HEAD"
  if [[ "${1:-}" == warn ]]; then
    warn "this copy of the script is older than the code it would deploy. Get it again before build: $get"
    return 0
  fi
  die "this copy of the script is older than the code it would deploy. Nothing was changed. Get it again, then run the same command from $CODE_DIR/deploy/vps:
    $get"
}

cmd_build() {
  need_root
  discover
  script_is_current
  env_preview
  admin_path_ok || die "ADMIN_PATH in $SECRETS/extra.env can't be used. Use one word of small letters, numbers and hyphens that isn't a page of the site already, for example ADMIN_PATH=/my-desk. Nothing was changed."
  local blockers_ok=1 b
  for b in "${BLOCKERS[@]}"; do
    case "$b" in "no nginx file"*|"more than one nginx"*) warn "$b (needed for cutover, not for build)" ;; *) bad "$b"; blockers_ok=0 ;; esac
  done
  [[ $blockers_ok -eq 1 ]] || die "fix the points above first. Nothing was changed."
  [[ -f "$TMPD/old.json" ]] || die "the old app wasn't found, so there are no settings to reuse."

  local free_gb mem_av
  free_gb="$(df -BG --output=avail "$(docker info -f '{{.DockerRootDir}}')" | tail -1 | tr -dc 0-9)"
  [[ "$free_gb" -ge $MIN_FREE_GB ]] || die "only ${free_gb} GB free on the Docker disk; the build needs at least $MIN_FREE_GB GB. Nothing was changed."
  mem_av="$(free -m | awk '/^Mem:/{print $7}')"
  [[ "$mem_av" -ge 1200 ]] || warn "only ${mem_av} MB of memory available; the build may fail (it's capped at $BUILD_MEM, so other apps stay safe)"

  local before="$TMPD/before.txt"; snapshot_others "$before"

  head1 "1. Plan"
  say "  New Docker project $PROJECT with its own Postgres database, on 127.0.0.1:$NEW_PORT."
  say "  The old app ($OLD_NAME) keeps serving $DOMAIN. Nothing in nginx changes in this step."
  say "  Old bookings and customers won't appear in the new app: it starts with its own empty database."
  print_env_preview
  mode_warning
  check_real_ip || true
  confirm "Build and start the new app beside the old one with these settings?" || die "stopped. Nothing was changed."

  head1 "2. Settings and secrets"
  mkdir -p "$BASE_DIR"/{releases,cache/npm,state} "$SECRETS" "$BACKUP_ROOT" "$LOG_DIR"
  local blog="$LOG_DIR/build-$STAMP.txt"
  say "  (full Docker and build output goes to $blog)"
  chmod 700 "$BASE_DIR" "$SECRETS" "$STATE_DIR"
  chown 1000:1000 "$BASE_DIR/cache/npm"
  [[ -s "$SECRETS/db-password" ]] || openssl rand -hex 24 >"$SECRETS/db-password"
  [[ -s "$SECRETS/auth-secret" ]] || openssl rand -base64 48 | tr -d '\n' >"$SECRETS/auth-secret"
  # Locks passport details and birth dates in the database. Never replaced once made: without it they can't be read.
  [[ -s "$SECRETS/data-key" ]] || { openssl rand -base64 48 | tr -d '\n' >"$SECRETS/data-key"; }
  rm -rf "$SECRETS/pem.new"; mkdir -p "$SECRETS/pem.new"
  py envmap "$TMPD/old.json" "$SECRETS/pem.new" "https://$DOMAIN" write "$TRIPJACK_URL" "$PAYGLOCAL_URL" "$SECRETS/extra.env" >/dev/null
  mv "$SECRETS/pem.new/app-env.json" "$SECRETS/app-env.json.new"
  mkdir -p "$SECRETS/pem.new/pem"
  rm -rf "$SECRETS/pem.prev"; [[ -d "$SECRETS/pem" ]] && mv "$SECRETS/pem" "$SECRETS/pem.prev"
  mv "$SECRETS/pem.new/pem" "$SECRETS/pem"; rm -rf "$SECRETS/pem.new"
  chown -R 1000:1000 "$SECRETS/pem"; chmod 500 "$SECRETS/pem"; find "$SECRETS/pem" -type f -exec chmod 400 {} +
  mv "$SECRETS/app-env.json.new" "$SECRETS/app-env.json"
  ok "settings written to $SECRETS (root only; values not shown)"
  DBURL="postgresql://maxtravel:$(cat "$SECRETS/db-password")@db:5432/maxtravel?schema=public"

  head1 "3. Code"
  local rel="$BASE_DIR/releases/$STAMP"; ABORT_REL="$rel"
  if [[ -n "$SOURCE" ]]; then
    mkdir -p "$rel"
    if [[ -d "$SOURCE" ]]; then (cd "$SOURCE" && tar --exclude=node_modules --exclude=.next --exclude=.git -cf - .) | tar -xf - -C "$rel"
    else tar -xzf "$SOURCE" -C "$rel"; fi
    ok "code copied from $SOURCE"
  else
    git clone -q --depth 1 --branch "$REF" "$REPO_URL" "$rel" || die "couldn't download the code from $REPO_URL ($REF). The live site was not changed. The repository is private: this server needs its key at $GIT_KEY, added on GitHub as a deploy key."
    ok "code: $REF at $(git -C "$rel" log -1 --format='%h %s' | cut -c1-70)"
    rm -rf "$rel/.git"
  fi
  [[ -f "$rel/package.json" && -f "$rel/prisma/schema.prisma" ]] || die "that code doesn't look like MaxTravel (no package.json or prisma/schema.prisma)."
  # Asked now: after the first builder run, root doesn't look inside the release folder any more.
  local locks=0; [[ -f "$rel/scripts/traveller-data.mjs" ]] && locks=1
  if [[ $locks == 0 && -n "${IMAGE:-}" ]] && locks_details "$IMAGE"; then
    abort_build "this older code can't read the encrypted passport details. To go back a version use: sudo bash $0 previous"
  fi
  py pgschema "$rel/prisma/schema.prisma" "$rel/prisma/postgres/schema.prisma"
  # The Dockerfile stays outside the release folder, where package code could rewrite it.
  local dockerfile="$TMPD/Dockerfile"
  cat >"$dockerfile" <<'EOF'
FROM maxtravel-v2-base:1
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=Asia/Kolkata
COPY --chown=node:node . .
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
EOF
  printf '%s\n' .git .next/cache .env .env.* '*.log' Dockerfile .dockerignore >"$dockerfile.dockerignore"
  cp "$dockerfile.dockerignore" "$rel/.dockerignore"  # for Docker versions that only look there
  rm -f "$rel/Dockerfile"
  chown -R 1000:1000 "$rel"

  head1 "4. Base image and database"
  # Made again when it is two weeks old, so the new app gets Node's and Debian's security updates.
  local base_made; base_made="$(date -d "$(docker image inspect -f '{{.Created}}' "$BASE_IMAGE" 2>/dev/null || echo 1970-01-01)" +%s 2>/dev/null || echo 0)"
  if (( $(date +%s) - base_made > 14 * 86400 )); then
    local bargs=()
    [[ -n "${MT_BUILD_PROXY:-}" ]] && bargs+=(--add-host host.docker.internal:host-gateway --build-arg "http_proxy=$MT_BUILD_PROXY" --build-arg "https_proxy=$MT_BUILD_PROXY")
    printf '%s\n' "FROM node:22-bookworm-slim" \
      "RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*" \
      | docker build -q --pull --no-cache --label "$OWNER_LABEL" "${bargs[@]}" -t "$BASE_IMAGE" - >/dev/null \
      && ok "base image $BASE_IMAGE built with the latest updates" \
      || { [[ "$base_made" != 0 ]] && warn "couldn't refresh the base image, so the one from $(date -d "@$base_made" +%Y-%m-%d) is used; run build again later"; } \
      || die "couldn't build the base image (node 22 + openssl)."
  else ok "base image $BASE_IMAGE is recent"; fi
  [[ -f "$COMPOSE" ]] && cp -p "$COMPOSE" "$COMPOSE.prev"
  local image="maxtravel-v2-app:$STAMP"
  if [[ -z "${NET_SUBNET:-}" ]]; then
    if docker network inspect "${PROJECT}_default" >/dev/null 2>&1; then
      NET_SUBNET=""  # made by an earlier run without a fixed subnet; keep using it as it is
    else
      NET_SUBNET="$(py subnet)"
      [[ -n "$NET_SUBNET" ]] || die "couldn't find a free private address range for the new app's Docker network."
    fi
  fi
  py compose "$SECRETS/app-env.json" "$SECRETS" "$image" "$NEW_PORT" "$COMPOSE" 512m 1g "$NET_SUBNET"
  save_state
  dc config -q >>"$blog" 2>&1 || { tail -15 "$blog" | sed 's/^/    /'; die "Docker Compose rejected the new app's compose file (message above). Nothing else changed."; }
  if ! dc up -d --wait db >>"$blog" 2>&1; then
    tail -20 "$blog" | sed 's/^/    /'
    dc ps -a db 2>&1 | sed 's/^/    /'
    docker logs --tail 20 "${PROJECT}-db-1" 2>&1 | sed 's/^/    /' || true
    die "the new database didn't start (Docker's message above). The old app is untouched."
  fi
  ok "database container ${PROJECT}-db-1 is up (own network ${NET_SUBNET:-${PROJECT}_default}, own volume ${PROJECT}_pgdata, no public port)"

  head1 "5. Install and build (capped at $BUILD_MEM memory)"
  builder "$rel" sh -c 'npm ci --include=dev --no-audit --no-fund --loglevel=error && npx prisma generate --schema prisma/postgres/schema.prisma' >>"$blog" 2>&1 \
    || { tail -25 "$blog" | sed 's/^/    /'; abort_build "installing packages failed (see above). The old app is untouched."; }
  ok "packages installed"
  builder "$rel" npx next build >>"$blog" 2>&1 || { tail -40 "$blog" | sed 's/^/    /'; abort_build "the build failed (see above). The old app is untouched."; }
  BUILD_ID="$(builder "$rel" head -c 100 .next/BUILD_ID || true)"
  [[ "$BUILD_ID" =~ ^[A-Za-z0-9_-]+$ ]] || abort_build "the build left no usable build number. The old app is untouched."
  ok "build done ($BUILD_ID)"

  head1 "6. Database tables"
  local S=prisma/postgres/schema.prisma sqlf="$TMPD/schema-change.sql"
  builder "$rel" npx prisma migrate diff --from-schema-datasource "$S" --to-schema-datamodel "$S" --script >"$sqlf" 2>>"$blog" \
    || { abort_build "couldn't compare the database with the new tables (see above)."; }
  if ! grep -qE '^(CREATE|ALTER|DROP)' "$sqlf"; then ok "tables already up to date"
  else
    local drops; drops="$(grep -nE 'DROP (TABLE|COLUMN|SCHEMA)|ALTER COLUMN .* (TYPE|SET DATA TYPE)|TRUNCATE|DELETE FROM' "$sqlf" || true)"
    if [[ -n "$drops" ]]; then
      say "$drops" | sed 's/^/    /'
      abort_build "these changes would drop data in the new app's own database, so I stopped. Old app untouched."
    fi
    say "  $(grep -cE '^(CREATE|ALTER)' "$sqlf") statements to create or extend tables in the new app's own database"
    { echo "BEGIN;"; cat "$sqlf"; echo "COMMIT;"; } >"$sqlf.tx"; mv "$sqlf.tx" "$sqlf"; chmod 644 "$sqlf"
    BUILDER_ARGS=(-v "$sqlf:/run/schema-change.sql:ro")
    builder "$rel" npx prisma db execute --schema "$S" --file /run/schema-change.sql >>"$blog" 2>&1 \
      || { abort_build "creating the tables failed (it was rolled back as a whole)."; }
    BUILDER_ARGS=()
    local left; left="$(builder "$rel" npx prisma migrate diff --from-schema-datasource "$S" --to-schema-datamodel "$S" --script 2>/dev/null | grep -cE '^(CREATE|ALTER|DROP)' || true)"
    [[ "$left" == 0 ]] || { abort_build "the database still differs from the new tables ($left statements)."; }
    ok "tables created"
  fi
  rm -f "$sqlf"
  local users; users="$(builder "$rel" node -e 'const {PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.count().then(n=>{console.log(n);return d.$disconnect()}).catch(()=>console.log("?"))')"
  if [[ "$users" == 0 ]]; then
    local pw; pw="$(openssl rand -base64 33 | tr -d '\n/+=' | cut -c1-28)"
    printf '%s' "$pw" >"$TMPD/pw"; chmod 644 "$TMPD/pw"
    DATABASE_URL="$DBURL" docker run --rm --label "$OWNER_LABEL" --network "${PROJECT}_default" --user 1000:1000 -v "$rel:/app" -v "$TMPD/pw:/run/pw:ro" -w /app \
      -e DATABASE_URL -e "ADMIN_EMAIL=$ADMIN_EMAIL" "$BASE_IMAGE" node -e '
        const {PrismaClient}=require("@prisma/client");const b=require("bcryptjs");const fs=require("fs");const d=new PrismaClient();
        b.hash(fs.readFileSync("/run/pw","utf8"),12).then(h=>d.user.create({data:{email:process.env.ADMIN_EMAIL,name:"Admin",role:"ADMIN",passwordHash:h}})).then(()=>d.$disconnect())' \
      || { rm -f "$TMPD/pw"; abort_build "creating the admin login failed."; }
    rm -f "$TMPD/pw"
    if { printf '\n  %sAdmin login for the new app: %s\n  Password: %s%s\n  It is shown only now and not saved anywhere. Copy it before you continue.\n\n' "$B" "$ADMIN_EMAIL" "$pw" "$N" >/dev/tty; } 2>/dev/null; then
      ok "admin $ADMIN_EMAIL created; password shown on screen only"
      [[ $YES -eq 1 ]] || { printf '  Press Enter once you have copied it. ' >/dev/tty; read -r _ </dev/tty || true; }
    else
      printf '%s\n' "$pw" >"$SECRETS/admin-password.txt"; chmod 600 "$SECRETS/admin-password.txt"
      ok "admin $ADMIN_EMAIL created; no terminal, so the password is in $SECRETS/admin-password.txt (root only). Delete it after use."
    fi
    pw=""
  elif [[ "$users" =~ ^[0-9]+$ ]]; then ok "the new app's database already has $users users (kept)"
  else abort_build "couldn't read the new database."; fi

  head1 "7. App image"
  builder "$rel" npm prune --omit=dev --no-audit --no-fund --loglevel=error >/dev/null || warn "couldn't trim build-only packages; the image is just larger"
  [[ -d "$rel/node_modules/.prisma/client" ]] || { abort_build "the database client went missing after trimming packages."; }
  ABORT_IMAGE="$image"
  local kit=0; docker buildx version >/dev/null 2>&1 && kit=1
  DOCKER_BUILDKIT=$kit docker build -q --label "$OWNER_LABEL" -f "$dockerfile" -t "$image" "$rel" >/dev/null || { abort_build "building the app image failed."; }
  ok "image $image ($(docker image inspect -f '{{.Size}}' "$image" | awk '{printf "%.0f MB", $1/1048576}'))"

  if [[ $locks == 1 ]]; then
    dc run --rm --no-deps -T app node scripts/traveller-data.mjs check >"$TMPD/details.txt" 2>&1 </dev/null || {
      tail -3 "$TMPD/details.txt" | sed 's/^/    /'
      abort_build "the encrypted passport details can't be read with $SECRETS/data-key. Put the saved copy of that key back and build again."; }
    ok "passport details: $(tail -1 "$TMPD/details.txt")"
  fi

  head1 "8. Trial run and health check"
  local cport=3300; while port_busy "$cport"; do cport=$((cport + 1)); done
  docker rm -f "${PROJECT}-candidate" >/dev/null 2>&1 || true
  # Without background jobs: this trial must not change bookings, or encrypt records the running version still reads.
  dc run -d --no-deps -e JOBS=off --name "${PROJECT}-candidate" -p "127.0.0.1:$cport:3000" app >>"$blog" 2>&1 || { tail -5 "$blog"; abort_build "the trial run didn't start."; }
  if ! wait_http "http://127.0.0.1:$cport/" || ! health_check "$cport"; then
    docker logs --tail 30 "${PROJECT}-candidate" 2>&1 | sed 's/^/    /'
    docker rm -f "${PROJECT}-candidate" >/dev/null
    abort_build "the new version failed the checks above, so it wasn't started. $([[ "${LIVE:-}" == new ]] && echo "$DOMAIN stays on the version it was on." || echo "The old app still serves $DOMAIN.")"
  fi
  local checkout; checkout="$(checkout_state "$cport")"
  if [[ "$checkout" == closed ]]; then
    bad "checkout is closed in the new version: $(docker logs "${PROJECT}-candidate" 2>&1 | grep -F 'Checkout is closed.' | tail -1 | sed 's/^.*Checkout is closed\. //' || true)"
    if [[ "${LIVE:-}" == new ]] && ! confirm "Put it on $DOMAIN anyway? Customers could search but not book until this is fixed."; then
      docker rm -f "${PROJECT}-candidate" >/dev/null
      abort_build "$DOMAIN stays on the version it was on."
    fi
  else ok "checkout: ${checkout:-unknown}"; fi
  docker rm -f "${PROJECT}-candidate" >/dev/null

  head1 "9. Start"
  dc up -d --no-deps app >>"$blog" 2>&1
  if ! wait_http "http://127.0.0.1:$NEW_PORT/" || ! health_check "$NEW_PORT" >/dev/null; then
    if [[ -n "${IMAGE:-}" ]]; then
      if [[ $locks == 1 ]] && ! locks_details "$IMAGE"; then
        unlock_details || warn "couldn't decrypt the passport details for the earlier version; bookings changed in the last minute may not open until the next build"
      fi
      restore_compose; dc up -d --no-deps app >/dev/null 2>&1; warn "went back to the previous image $IMAGE"; else dc stop app >/dev/null 2>&1; fi
    abort_build "the app didn't come up on port $NEW_PORT."
  fi
  ok "new app running: http://127.0.0.1:$NEW_PORT (container ${PROJECT}-app-1)"

  # Keep only what's needed: the current and previous image, no build leftovers.
  PREV_IMAGE="${IMAGE:-}"; IMAGE="$image"; BUILT_AT="$STAMP"; [[ -n "${LIVE:-}" ]] || LIVE=old
  rm -f "$COMPOSE.prev"
  rm -rf "$rel/node_modules" "$rel/.next"
  local old_img
  for old_img in $(docker images --format '{{.Repository}}:{{.Tag}}' maxtravel-v2-app); do
    [[ "$old_img" == "$IMAGE" || "$old_img" == "$PREV_IMAGE" ]] || docker image rm "$old_img" >/dev/null 2>&1 || true
  done
  ls -1dt "$BASE_DIR"/releases/* 2>/dev/null | tail -n +4 | xargs -r rm -rf
  save_state
  verify_others "$before"
  if [[ $locks == 1 && ! -f "$STATE_DIR/data-key-noted" ]]; then
    say ""
    warn "passport details are now encrypted with a key of their own: $SECRETS/data-key"
    say "  Copy it to your password manager, not next to the backups. Without it, those details can't be read again."
    say "  Show it with: sudo cat $SECRETS/data-key"
    : >"$STATE_DIR/data-key-noted"
  fi
  say ""
  local panel; panel="$(admin_base_on "$NEW_PORT")"
  if [[ "$panel" != "$(admin_wanted)" ]]; then
    warn "the admin panel is still at $panel: this version of the code doesn't know the ADMIN_PATH setting"
  elif [[ "$panel" != /admin ]]; then
    ok "admin sign-in: https://$DOMAIN$panel/login (the old /admin address says page not found)"
    if [[ "$LIVE" == new && "$(site_fetch "$TMPD/panel" "$panel/login")" != 200 ]]; then
      warn "that address doesn't answer through nginx yet. To have /admin back, run: sudo bash $0 previous"
    fi
  fi
  if [[ "$LIVE" == new ]]; then
    say "${B}$DOMAIN now runs this new version.${N} The previous one ($PREV_IMAGE) is kept."
  else
    say "${B}Built and running beside the old app. $DOMAIN is unchanged.${N}"
    say "  Optional test address: sudo bash $0 stage"
    say "  Switch $DOMAIN:        sudo bash $0 cutover"
  fi
}

# Versions from before encryption show locked passport details as gibberish and would send them to the airline.
locks_details() { docker run --rm --network none "$1" test -f scripts/traveller-data.mjs >/dev/null 2>&1; }

unlock_details() {  # stop the app and decrypt the details, with the version the compose file names
  dc stop app >/dev/null 2>&1 || return 1
  dc run --rm --no-deps -T app node scripts/traveller-data.mjs open >"$TMPD/details.txt" 2>&1 </dev/null || { tail -3 "$TMPD/details.txt" | sed 's/^/    /'; return 1; }
  ok "passport details: $(tail -1 "$TMPD/details.txt")"
}

abort_build() {  # undo a failed build: previous compose file, no half-built image or release folder
  restore_compose
  [[ -n "${ABORT_IMAGE:-}" ]] && docker image rm "$ABORT_IMAGE" >/dev/null 2>&1
  [[ -n "${ABORT_REL:-}" && "$ABORT_REL" == "$BASE_DIR/releases/"* ]] && rm -rf "$ABORT_REL"
  die "$1"
}

restore_compose() {
  if [[ -f "$COMPOSE.prev" ]]; then mv "$COMPOSE.prev" "$COMPOSE"
  elif [[ -z "${IMAGE:-}" && -f "$COMPOSE" ]]; then dc stop app >/dev/null 2>&1 || true; fi
}

need_built() {
  [[ -n "${IMAGE:-}" && -f "$COMPOSE" ]] || die "the new app isn't built yet. Run: sudo bash $0 build"
  [[ "$(docker inspect -f '{{.State.Running}}' "${PROJECT}-app-1" 2>/dev/null)" == true ]] \
    || die "the new app isn't running. Start it with: sudo docker compose -p $PROJECT -f $COMPOSE up -d   (or run build again)"
}

# ---------------------------------------------------------------------------------------------------------
cmd_stage() {
  need_root; discover; need_built
  local before="$TMPD/before.txt"; snapshot_others "$before"
  if [[ -f "$STAGE_CONF" ]] && ! grep -q 'managed by maxtravel-docker.sh' "$STAGE_CONF"; then
    die "$STAGE_CONF exists and isn't this script's. Nothing was changed."
  fi
  local f names
  for f in $NGINX_FILES_LIST; do
    [[ "$f" == "$STAGE_CONF" ]] && continue
    names="$(py jget "$TMPD/nginx.json" all_server_names | python3 -I -c 'import json,sys; d=json.load(sys.stdin); print(" ".join(d.get(sys.argv[1],[])))' "$f")"
    [[ " $names " == *" $STAGE_HOST "* ]] && die "$STAGE_HOST is already used in $f. Pick another with --stage-host."
  done
  [[ "$STAGE_HOST" =~ $PROTECT ]] && die "the test address can't contain \"$PROTECT\"."
  head1 "Test address $STAGE_HOST"
  say "  Adds one new nginx file, $STAGE_CONF, sending $STAGE_HOST to the new app."
  say "  $TARGET_CONF ($DOMAIN) and every other site are left as they are."
  case "$(checkout_state "$NEW_PORT")" in
    open) warn "this copy takes real payments and makes real bookings, also at the test address." ;;
    closed) warn "checkout is closed in this copy: its TripJack and payment settings don't match (one real, one test)." ;;
    test) say "  Payments and bookings there are test ones." ;;
    *) warn "this copy is too old to say whether its payments are real. Run build again first if you aren't sure." ;;
  esac
  confirm "Add the test address?" || die "stopped. Nothing was changed."
  mkdir -p "$STAGE_ACME"; chmod 755 "$STAGE_ACME"
  local prev="$TMPD/stage.prev"; [[ -f "$STAGE_CONF" ]] && cp -p "$STAGE_CONF" "$prev"
  write_stage_conf http
  if ! nginx -t 2>"$TMPD/nt"; then cat "$TMPD/nt"; undo_stage "$prev"; die "nginx rejected the test address, so I removed it again."; fi
  systemctl reload nginx 2>/dev/null || nginx -s reload
  sleep 1
  local code; code="$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 60 --resolve "$STAGE_HOST:80:127.0.0.1" "http://$STAGE_HOST/")"
  [[ "$code" == 200 ]] && ok "http://$STAGE_HOST/ -> 200" || warn "http://$STAGE_HOST/ -> $code through nginx here"

  local certdir="/etc/letsencrypt/live/maxtravel-v2-stage"
  if [[ ! -f "$certdir/fullchain.pem" ]] && command -v certbot >/dev/null; then
    local resolved; resolved="$(getent ahostsv4 "$STAGE_HOST" | awk '{print $1; exit}')"
    if [[ -n "$resolved" && "$resolved" == "$(public_ip)" ]] || [[ -n "$resolved" && -n "$(ip -4 addr | grep -F " $resolved/")" ]]; then
      if confirm "Get a free Let's Encrypt certificate for $STAGE_HOST with your existing certbot account (adds HTTPS)?"; then
        certbot certonly --webroot -w "$STAGE_ACME" -d "$STAGE_HOST" --cert-name maxtravel-v2-stage --non-interactive --keep-until-expiring \
          || warn "certbot couldn't get a certificate (message above); the test address stays on plain HTTP"
      fi
    else
      warn "$STAGE_HOST doesn't point at this server yet, so no HTTPS certificate"
    fi
  fi
  if [[ -f "$certdir/fullchain.pem" ]]; then
    cp -p "$STAGE_CONF" "$TMPD/stage.http"
    write_stage_conf https
    if nginx -t 2>"$TMPD/nt"; then
      systemctl reload nginx 2>/dev/null || nginx -s reload; sleep 1
      code="$(curl --noproxy '*' -sk -o /dev/null -w '%{http_code}' --max-time 60 --resolve "$STAGE_HOST:443:127.0.0.1" "https://$STAGE_HOST/")"
      [[ "$code" == 200 ]] && ok "https://$STAGE_HOST/ -> 200" || warn "https://$STAGE_HOST/ -> $code"
    else
      cat "$TMPD/nt"; cp -p "$TMPD/stage.http" "$STAGE_CONF"; systemctl reload nginx 2>/dev/null || nginx -s reload
      warn "nginx rejected the HTTPS version, so the test address stays on HTTP"
    fi
  fi
  STAGED=1; save_state
  verify_others "$before"
  say ""
  local scheme=http; [[ -f "$certdir/fullchain.pem" ]] && scheme=https
  say "${B}Test address: $scheme://$STAGE_HOST${N}"
  [[ $scheme == http ]] && say "  Signing in needs HTTPS, so on plain HTTP you can browse and search but not log in."
  say "  Payments started there return to https://$DOMAIN, so test checkout after cutover or on the payment provider's test keys."
  say "  Remove it any time with: sudo bash $0 unstage"
}

write_stage_conf() {
  local up="http://127.0.0.1:$NEW_PORT"
  local loc="    location / {
        proxy_pass $up;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \"upgrade\";
        proxy_read_timeout 120s;
    }"
  {
    echo "# managed by maxtravel-docker.sh: test address for the new MaxTravel. Remove with: maxtravel-docker.sh unstage"
    echo "server {"
    echo "    listen 80;"
    echo "    server_name $STAGE_HOST;"
    echo "    location /.well-known/acme-challenge/ { root $STAGE_ACME; }"
    if [[ "$1" == https ]]; then echo "    location / { return 301 https://\$host\$request_uri; }"; else echo "$loc"; fi
    echo "}"
    if [[ "$1" == https ]]; then
      echo "server {"
      echo "    listen 443 ssl;"
      echo "    server_name $STAGE_HOST;"
      echo "    ssl_certificate /etc/letsencrypt/live/maxtravel-v2-stage/fullchain.pem;"
      echo "    ssl_certificate_key /etc/letsencrypt/live/maxtravel-v2-stage/privkey.pem;"
      echo "$loc"
      echo "}"
    fi
  } >"$STAGE_CONF"
  chmod 644 "$STAGE_CONF"
}

undo_stage() {
  if [[ -n "${1:-}" && -f "$1" ]]; then cp -p "$1" "$STAGE_CONF"; else rm -f "$STAGE_CONF"; fi
}

cmd_unstage() {
  need_root; discover
  [[ -f "$STAGE_CONF" ]] || { ok "no test address set up"; return 0; }
  grep -q 'managed by maxtravel-docker.sh' "$STAGE_CONF" || die "$STAGE_CONF isn't this script's, so I left it."
  confirm "Remove the test address ($STAGE_CONF)?" || die "stopped."
  cp -p "$STAGE_CONF" "$TMPD/stage.bak"; rm -f "$STAGE_CONF"
  if ! nginx -t 2>/dev/null; then cp -p "$TMPD/stage.bak" "$STAGE_CONF"; die "nginx check failed without it, so I put it back."; fi
  systemctl reload nginx 2>/dev/null || nginx -s reload
  STAGED=0; save_state
  ok "test address removed (its certificate, if any, stays; delete with: certbot delete --cert-name maxtravel-v2-stage)"
}

# ---------------------------------------------------------------------------------------------------------
switch_lines() {  # switch_lines FILE FROM TO : change only proxy_pass to loopback:FROM
  sed -E -i "s#(proxy_pass[[:space:]]+https?://(127\.0\.0\.1|localhost|\[::1\]):)$2([/;[:space:]])#\1$3\3#g" "$1"
}
count_lines() { grep -cE "proxy_pass[[:space:]]+https?://(127\.0\.0\.1|localhost|\[::1\]):$2([/;[:space:]])" "$1" || true; }
reload_nginx() { systemctl reload nginx 2>/dev/null || nginx -s reload; sleep 2; }

cmd_cutover() {
  need_root; discover; need_built
  [[ "${LIVE:-old}" != new ]] || die "$DOMAIN already points at the new app. Use rollback to go back."
  if [[ ${#BLOCKERS[@]} -gt 0 ]]; then local b; for b in "${BLOCKERS[@]}"; do bad "$b"; done; die "fix the points above first. Nothing was changed."; fi
  local real; real="$(readlink -f "$TARGET_CONF")"
  local pf; for pf in "${PROTECTED_FILES[@]}"; do [[ -n "$pf" && "$(readlink -f "$pf")" == "$real" ]] && die "$TARGET_CONF is a CRM file. Nothing was changed."; done
  [[ "$real" =~ $PROTECT ]] && die "$real looks like a CRM file. Nothing was changed."
  local n; n="$(count_lines "$real" "$OLD_PORT")"
  [[ "$n" -ge 1 ]] || die "$real has no proxy_pass to port $OLD_PORT that I can change."
  env_preview
  # The settings shown below must be the ones the running copy was built with.
  mkdir -p "$TMPD/now"
  py envmap "$TMPD/old.json" "$TMPD/now" "https://$DOMAIN" write "$TRIPJACK_URL" "$PAYGLOCAL_URL" "$SECRETS/extra.env" >/dev/null
  docker inspect "${PROJECT}-app-1" >"$TMPD/app.json"
  local changed; changed="$(py drift "$TMPD/app.json" "$TMPD/now/app-env.json")"
  [[ -z "$changed" ]] || die "these settings changed since the new app was built: $changed. Run build again, then cutover. Nothing was changed."
  local checkout; checkout="$(checkout_state "$NEW_PORT")"
  case "$checkout" in
    open|test) ;;
    closed) die "the new app keeps checkout closed, because its TripJack and payment settings don't match (one real, one test). Fix the keys, run build again, then cutover. Nothing was changed." ;;
    *) die "this copy of the new app can't say whether its payments are real. Run build again, then cutover. Nothing was changed." ;;
  esac
  check_real_ip || die "add that line first. Nothing was changed."
  local before="$TMPD/before.txt"; snapshot_others "$before"

  head1 "1. What changes"
  say "  $DOMAIN will be served by the new app on 127.0.0.1:$NEW_PORT instead of the old app on $OLD_PORT."
  say "  Only $real changes: $n proxy_pass line(s), port $OLD_PORT -> $NEW_PORT. Names in it: $(py jget "$TMPD/nginx.json" names_in_target | tr '\n' ' ')"
  say "  The old app ($OLD_NAME) and its database keep running, so rollback is instant."
  say "  The CRM and every other site and container are not touched."
  say "  Customers will see the new app: old bookings, customers and logins are not in it."
  say ""
  say "    TripJack (flights, hotels, cabs, TripSafe): $SUPPLIER_DESC"
  say "    Payments: $PAYMENT_DESC"
  if [[ "$checkout" != open ]]; then
    warn "customers would see sample flights, test bookings or test payments (above)."
    confirm "Go live anyway with sample data or test payments?" || die "stopped. Nothing was changed."
  fi
  confirm "Switch $DOMAIN to the new app (backups first)?" || die "stopped. Nothing was changed."

  head1 "2. Backups"
  CUTOVER_BACKUP_DIR="$BACKUP_ROOT/$STAMP"; mkdir -p "$CUTOVER_BACKUP_DIR"; chmod 700 "$CUTOVER_BACKUP_DIR"
  cp -p "$real" "$CUTOVER_BACKUP_DIR/$(basename "$real")"; CONF_BACKUP="$CUTOVER_BACKUP_DIR/$(basename "$real")"
  ok "nginx file saved: $CONF_BACKUP"
  if [[ $SKIP_DB_BACKUP -eq 1 ]]; then warn "old database not backed up (--skip-db-backup)"
  elif [[ -z "$OLD_DB_CID" ]]; then die "I couldn't find the old app's database container to back up. Rerun with --skip-db-backup if you're sure. Nothing was switched."
  else
    local dbname size free
    dbname="$(py dbname "$TMPD/old.json")"
    local dexec=(docker exec -e "MT_DB=$dbname" "$OLD_DB_CID" sh -c)
    local pre='U="${POSTGRES_USER:-postgres}"; D="${MT_DB:-${POSTGRES_DB:-$U}}"; export PGPASSWORD="$POSTGRES_PASSWORD";'
    size="$("${dexec[@]}" "$pre"' psql -U "$U" -d "$D" -tAc "select pg_database_size(current_database())"' 2>/dev/null | tr -dc 0-9)"
    free="$(df -B1 --output=avail "$BACKUP_ROOT" | tail -1 | tr -dc 0-9)"
    [[ -n "$size" ]] || die "couldn't read the old database's size. Nothing was switched."
    [[ $((size * 2)) -lt $free ]] || die "the old database ($((size / 1048576)) MB) needs more free space than the backup folder has. Nothing was switched."
    "${dexec[@]}" "$pre"' pg_dump -U "$U" -d "$D" -Fc' >"$CUTOVER_BACKUP_DIR/old-db.dump" \
      || die "the old database backup failed. Nothing was switched."
    local items; items="$(docker exec -i "${PROJECT}-db-1" pg_restore -l <"$CUTOVER_BACKUP_DIR/old-db.dump" 2>/dev/null | grep -vc '^;' || true)"
    [[ "$items" -gt 0 ]] || die "the old database backup looks empty or broken. Nothing was switched."
    ok "old database ($OLD_DB_NAME, $((size / 1048576)) MB) saved: $CUTOVER_BACKUP_DIR/old-db.dump ($items items, checked)"
  fi

  head1 "3. Health check of the new app"
  health_check "$NEW_PORT" || die "the new app failed the checks above. Nothing was switched."
  [[ "$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 30 "http://127.0.0.1:$NEW_PORT/_next/static/$BUILD_ID/_buildManifest.js")" == 200 ]] \
    || die "the new app doesn't serve its own build files (build $BUILD_ID). Nothing was switched."

  head1 "4. Switch"
  local saved="$STATE_DIR/conf-before-$STAMP"; cp -p "$real" "$saved"
  switch_lines "$real" "$OLD_PORT" "$NEW_PORT"
  diff -u "$saved" "$real" | sed -n '3,$p' | grep -E '^[-+]' | sed 's/^/    /' || true
  if [[ "$(count_lines "$real" "$NEW_PORT")" -lt "$n" ]] || [[ "$(count_lines "$real" "$OLD_PORT")" != 0 ]]; then
    cp -p "$saved" "$real"; die "the edit didn't come out as expected, so I put the file back. Nothing was switched."
  fi
  if ! nginx -t 2>"$TMPD/nt"; then cat "$TMPD/nt"; cp -p "$saved" "$real"; die "nginx rejected the change, so I put the file back. Nothing was switched."; fi
  reload_nginx
  local code; code="$(site_fetch "$TMPD/site.html")"
  if [[ "$code" != 200 ]] || ! served_by_new; then
    bad "https://$DOMAIN/login -> $code $([[ "$code" == 200 ]] && echo "(but not from the new app)")"
    cp -p "$saved" "$real"; nginx -t 2>/dev/null && reload_nginx
    die "the site check through nginx failed, so I switched $DOMAIN straight back to the old app."
  fi
  ok "https://$DOMAIN/login -> 200 from the new app"
  CONF_AFTER_SHA="$(sha256sum "$real" | cut -c1-64)"; LIVE=new; CUTOVER_AT="$STAMP"; TARGET_CONF="$real"
  save_state
  verify_others "$before" "$real"
  say ""
  say "${B}$DOMAIN now runs on the new app.${N} The old app is still running on port $OLD_PORT."
  say "  Switch back any time: sudo bash $0 rollback"
  say "  Backups: $CUTOVER_BACKUP_DIR"
}

cmd_rollback() {
  need_root; write_helper; load_state
  [[ "${LIVE:-}" == new && -n "${TARGET_CONF:-}" ]] || die "$DOMAIN isn't switched to the new app, so there's nothing to roll back."
  local real="$TARGET_CONF"
  local before="$TMPD/before.txt"; snapshot_others "$before"
  head1 "Rollback"
  local oc; oc="$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 30 "http://127.0.0.1:$OLD_PORT/" || echo 000)"
  if [[ "$oc" == 000 ]]; then
    die "the old app isn't answering on port $OLD_PORT, so switching back would take $DOMAIN down. This script doesn't start or change the old app; check it with: docker ps -a --filter name=${OLD_NAME:-max-travel-booking}"
  fi
  ok "old app answers on port $OLD_PORT ($oc)"
  confirm "Point $DOMAIN back at the old app on port $OLD_PORT?" || die "stopped. Nothing was changed."
  local saved="$TMPD/conf-now"; cp -p "$real" "$saved"
  if [[ "$(sha256sum "$real" | cut -c1-64)" == "${CONF_AFTER_SHA:-x}" && -f "${CONF_BACKUP:-}" ]]; then
    cp "$CONF_BACKUP" "$real"; ok "restored the saved copy of $real"
  else
    switch_lines "$real" "$NEW_PORT" "$OLD_PORT"
    warn "$real was edited since the switch, so I changed only the port back ($NEW_PORT -> $OLD_PORT) and kept the other edits"
  fi
  if ! nginx -t 2>"$TMPD/nt"; then cat "$TMPD/nt"; cp -p "$saved" "$real"; die "nginx rejected the restored file, so I left it on the new app."; fi
  reload_nginx
  local code; code="$(site_fetch "$TMPD/site.html")"
  if served_by_new; then
    cp -p "$saved" "$real"; nginx -t 2>/dev/null && reload_nginx
    die "after the change $DOMAIN was still served by the new app, so I put the file back as it was. Check $real by hand."
  fi
  if [[ "$code" =~ ^(200|30[1278])$ ]]; then ok "https://$DOMAIN/login -> $code from the old app"; else warn "https://$DOMAIN/login -> $code (the old app's own answer)"; fi
  LIVE=old; save_state
  verify_others "$before" "$real"
  say ""
  say "${B}$DOMAIN is back on the old app.${N} The new app keeps running on 127.0.0.1:$NEW_PORT; switch again with cutover,"
  say "  or stop it with: sudo bash $0 stop"
}

# After a build that turns out badly: start the version before it, which build keeps. Bookings made since stay.
# Only one thing in the database changes: a version from before encryption gets the passport details decrypted,
# and they are encrypted again within minutes of returning to the newer one. rollback is different: it goes back to the old app.
cmd_previous() {
  need_root; load_state
  need_built
  local now="$IMAGE" want="${PREV_IMAGE:-}" id
  [[ "$want" == maxtravel-v2-app:* && "$want" != "$now" ]] || die "there is no earlier version to go back to. Nothing was changed."
  docker image inspect "$want" >/dev/null 2>&1 || die "the earlier version ($want) is no longer on this server. Nothing was changed."
  [[ "$(grep -cF "\"$now\"" "$COMPOSE")" == 1 ]] || die "$COMPOSE doesn't name the running version ($now) once, so I can't switch it safely. Nothing was changed."
  id="$(docker run --rm --network none "$want" head -c 100 .next/BUILD_ID 2>/dev/null || true)"
  [[ "$id" =~ ^[A-Za-z0-9_-]+$ ]] || die "couldn't read the earlier version's build number. Nothing was changed."
  head1 "Go back one version"
  say "  Running now: $now"
  say "  Going to:    $want"
  local unlock=0
  if locks_details "$now" && ! locks_details "$want"; then
    unlock=1
    say "  Bookings and settings stay. The earlier version can't read encrypted passport details, so they are"
    say "  decrypted first and stay readable in the database until you return to the newer version."
  else say "  The database, settings and bookings stay as they are. The site is away for a few seconds."; fi
  confirm "Start the earlier version?" || die "stopped. Nothing was changed."
  if [[ $unlock == 1 ]] && ! unlock_details; then
    dc up -d --no-deps app >/dev/null 2>&1 || true
    die "couldn't decrypt the passport details, so $now is running again. Nothing was changed."
  fi
  cp -p "$COMPOSE" "$COMPOSE.prev"
  sed -i "s#\"$now\"#\"$want\"#" "$COMPOSE"
  if ! dc up -d --no-deps app >/dev/null 2>&1 || ! wait_http "http://127.0.0.1:$NEW_PORT/" || ! health_check "$NEW_PORT"; then
    mv "$COMPOSE.prev" "$COMPOSE"
    dc up -d --no-deps app >/dev/null 2>&1 && wait_http "http://127.0.0.1:$NEW_PORT/" \
      || die "the earlier version failed the checks above, and $now didn't come back up either. See: sudo docker logs --tail 50 ${PROJECT}-app-1"
    die "the earlier version failed the checks above, so $now is running again."
  fi
  rm -f "$COMPOSE.prev"
  PREV_IMAGE="$now"; IMAGE="$want"; BUILD_ID="$id"; BUILT_AT="${want#*:}"
  save_state
  say ""
  say "${B}The app is back on $want.${N} Run the same command again to return to $now."
}

cmd_stop() {
  need_root; write_helper; load_state
  [[ -f "$COMPOSE" ]] || { ok "the new app isn't set up"; return 0; }
  [[ "${LIVE:-old}" != new ]] || die "$DOMAIN is served by the new app; roll back first."
  confirm "Stop the new app (its database and data are kept)?" || die "stopped."
  dc stop >/dev/null && ok "new app and its database stopped (start again with: sudo docker compose -p $PROJECT -f $COMPOSE up -d)"
}

# ---------------- Nightly backups of the new app's database ----------------
# Settings (all optional) in $SECRETS/extra.env:
#   BACKUP_KEEP_DAYS=14                      how many days of nightly backups to keep on this server
#   BACKUP_REMOTE=user@host:/path/           also copy each backup off the server with rsync over ssh
#                                            (root's ssh key must already be allowed on that server)
#   ALERT_WEBHOOK_URL=https://...            told when a backup fails (same webhook the app uses)
extra_get() { [[ -r "$SECRETS/extra.env" ]] && sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$SECRETS/extra.env" | tail -1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true; }

cmd_backup() {
  need_root
  local cid="${PROJECT}-db-1" dir="$BACKUP_ROOT/nightly" keep remote hook file items size
  docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null | grep -q true || backup_fail "the new app's database ($cid) isn't running"
  keep="$(extra_get BACKUP_KEEP_DAYS)"; [[ "$keep" =~ ^[0-9]+$ && "$keep" -gt 0 ]] || keep=14
  mkdir -p "$dir"; chmod 700 "$BACKUP_ROOT" "$dir"
  file="$dir/maxtravel-$(date -u +%Y%m%d-%H%M%S).dump"
  docker exec "$cid" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$file.part" || { rm -f "$file.part"; backup_fail "pg_dump failed"; }
  items="$(docker exec -i "$cid" pg_restore -l <"$file.part" 2>/dev/null | grep -vc '^;' || true)"
  [[ "${items:-0}" -gt 0 ]] || { rm -f "$file.part"; backup_fail "the backup file looked empty or broken"; }
  mv "$file.part" "$file"; chmod 600 "$file"
  size="$(du -h "$file" | cut -f1)"
  BACKUP_FILE="$file"
  ok "database saved: $file ($size, $items items, checked)"
  find "$dir" -maxdepth 1 -name 'maxtravel-*.dump' -mtime +"$keep" -print -delete | sed 's/^/  removed old backup: /'
  remote="$(extra_get BACKUP_REMOTE)"
  if [[ -n "$remote" ]]; then
    if command -v rsync >/dev/null && rsync -a -e "ssh -o BatchMode=yes -o ConnectTimeout=20" "$file" "$remote"; then ok "copied off the server to $remote"
    else backup_fail "the backup was saved here, but copying it to $remote failed"; fi
  fi
  date -u '+%Y-%m-%dT%H:%M:%SZ' >"$dir/last-ok"
}

backup_fail() {
  local msg="MaxTravel database backup problem on $(hostname): $1"
  bad "$msg"
  local hook; hook="$(extra_get ALERT_WEBHOOK_URL)"
  if [[ "$hook" == https://* ]]; then
    curl -s --max-time 15 -H 'Content-Type: application/json' -d "$(python3 -c 'import json,sys; t=sys.argv[1]; print(json.dumps({"text": t, "content": t}))' "$msg")" "$hook" >/dev/null || true
  fi
  exit 1
}

cmd_backup_schedule() {
  need_root
  local bin="$BASE_DIR/bin/maxtravel-docker.sh" cron="/etc/cron.d/maxtravel-v2-backup"
  head1 "Nightly database backup"
  say "  This copies this script to $bin and adds $cron, which backs up the new app's database"
  say "  every night at 02:30 IST into $BACKUP_ROOT/nightly (kept $(extra_get BACKUP_KEEP_DAYS | grep -E '^[0-9]+$' || echo 14) days)."
  confirm "Set up the nightly backup?" || die "nothing changed."
  mkdir -p "$BASE_DIR/bin"; install -m 700 "${BASH_SOURCE[0]}" "$bin"
  printf '%s\n' "# MaxTravel: nightly database backup (added by maxtravel-docker.sh backup-schedule)" \
    "SHELL=/bin/bash" "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    "0 21 * * * root $bin backup --base-dir $BASE_DIR --backup-dir $BACKUP_ROOT >>$LOG_DIR/backup.log 2>&1" >"$cron"
  chmod 644 "$cron"
  ok "scheduled: $cron (21:00 UTC is 02:30 IST)"
  say "  Running one backup now to check it works:"
  cmd_backup
}

cmd_status() {
  need_root; write_helper; load_state
  head1 "Status"
  if [[ -z "${IMAGE:-}" ]]; then say "  The new app hasn't been built yet."; return 0; fi
  say "  New app:  $IMAGE (built $BUILT_AT) on 127.0.0.1:$NEW_PORT, $(docker inspect -f '{{.State.Status}}' "${PROJECT}-app-1" 2>/dev/null || echo missing)"
  say "  Database: ${PROJECT}-db-1, $(docker inspect -f '{{.State.Status}}' "${PROJECT}-db-1" 2>/dev/null || echo missing)"
  say "  $DOMAIN:  $([[ "${LIVE:-old}" == new ]] && echo "new app (since $CUTOVER_AT; backups in $CUTOVER_BACKUP_DIR)" || echo "old app")"
  [[ -n "${OLD_NAME:-}" ]] && say "  Old app:  $OLD_NAME, $(docker inspect -f '{{.State.Status}}' "$OLD_NAME" 2>/dev/null || echo "not found")"
  [[ "${STAGED:-0}" == 1 && -f "$STAGE_CONF" ]] && say "  Test address: $STAGE_HOST"
  local code; code="$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 30 "http://127.0.0.1:$NEW_PORT/" || echo 000)"
  say "  New app answers: $code"
  if [[ -f "$BACKUP_ROOT/nightly/last-ok" ]]; then say "  Last database backup: $(cat "$BACKUP_ROOT/nightly/last-ok")"
  else say "  Database backups: none yet (set them up with: sudo bash $0 backup-schedule)"; fi
}

# ---------------- Clearing the demo data before launch ----------------
# clear-demo            shows what would go and what stays; changes nothing
# clear-demo --delete   shows the same, asks you to type DELETE, backs the database up, then clears it
#
# Works only on the new app's own database, through the new app's container. Everything is deleted in one
# transaction: either all of it goes or nothing does. It stops when real money has been taken, or when
# anything was added after the list you looked at.
CLEAR_JS='
const {PrismaClient,Prisma}=require("@prisma/client");const crypto=require("crypto");const bcrypt=require("bcryptjs");
const base=new PrismaClient();
const DO=process.env.MT_DO==="1",WANT=(process.env.MT_EMAIL||"").toLowerCase().split(",").map(s=>s.trim()).filter(Boolean);
// Every table is in one of these lists; a table in neither is reported, never deleted.
const CLEAR=["ChangeRequest","GatewayRefund","Payment","PromoRedemption","WalletTxn","Booking","FunnelEvent","FunnelSession","SavedTraveller","PasswordReset","OtpCode","AlertLog","SearchSnapshot","FareDay","TravelPolicy","PushDevice","User","Company"];
const KEEP=["Setting","PromoCode","MarkupRule","Counter","Enquiry","AdminAudit","AuthThrottle","SearchRoute","ChatConversation","ChatMessage"];
// Chats and enquiries may be from real visitors, so they only go when asked for by name.
const CHATS=process.env.MT_CHATS==="1",ENQ=process.env.MT_ENQ==="1";
const GO=[...(CHATS?["ChatMessage","ChatConversation"]:[]),...(ENQ?["Enquiry"]:[]),...CLEAR];
const NAMES={Booking:"bookings",Payment:"payments",GatewayRefund:"refunds sent to PhonePe",User:"logins (customers, company staff and other admins)",Company:"companies",TravelPolicy:"company travel policies",WalletTxn:"company wallet entries",
  ChangeRequest:"booking change requests",PromoRedemption:"promo code uses",FunnelSession:"visitor journeys (abandoned bookings report)",FunnelEvent:"steps in those journeys",SavedTraveller:"saved travellers",
  PasswordReset:"password links",PushDevice:"phones set up for chat notifications by a deleted admin",ChatConversation:"website chats",ChatMessage:"messages in those chats",Enquiry:"tour and visa enquiries",OtpCode:"SMS codes",AlertLog:"past desk alerts",SearchSnapshot:"saved search results (new searches make them again)",FareDay:"saved calendar fares (new searches make them again)"};
const has=n=>Prisma.dmmf.datamodel.models.some(m=>m.name===n);
const t=(d,n)=>d[n[0].toLowerCase()+n.slice(1)];
// Names and emails were typed by visitors: no control characters reach the terminal.
const clean=(s,n=40)=>String(s==null?"-":s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g," ").slice(0,n);
const day=d=>d.toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric"});
const seeded=e=>/(\.test|@example\.com)$/i.test(e||"")||/^demo@maxtravel\.in$/i.test(e||"");
const say=s=>console.log(s);const stop=s=>{const e=new Error(s);e.plain=true;throw e};
const GATEWAY={notIn:["MOCK","WALLET","CREDIT"]};

async function look(d){
  const admins=await d.user.findMany({where:{role:"ADMIN"},orderBy:{createdAt:"asc"}});
  let keep=[],problem="";
  const missing=WANT.filter(w=>!admins.some(a=>a.email.toLowerCase()===w));
  if(missing.length)problem="there is no admin login "+clean(missing.join(", "),200)+". The ones that exist are listed above.";
  else if(WANT.length)keep=admins.filter(a=>WANT.includes(a.email.toLowerCase()));
  else if(admins.length===1)keep=admins;
  else problem=admins.length?"there are several admin logins. Say which to keep with --admin-email EMAIL (a comma between two). The others are deleted.":"there is no admin login to keep, so you could not sign in afterwards.";
  if(!problem&&!keep.some(a=>a.active&&a.passwordHash))problem="the admin login to keep is switched off or has no password. Set one first with admin-password.";
  const real=has("Payment")?await d.payment.findMany({where:{provider:GATEWAY,test:false},include:{booking:{select:{ref:true}}},take:20}):[];
  if(real.length)problem="real (not test) payments are recorded here, on "+real.map(p=>p.booking.ref).join(", ")+". Those are financial records, so this command will not clear this database.";
  // A fingerprint of everything a person could have added, to notice anything new since the list was shown.
  const h=crypto.createHash("sha256");
  for(const n of ["User","Company","Booking","Payment","WalletTxn","ChangeRequest","SavedTraveller",...GO.filter(n=>!CLEAR.includes(n))].filter(has)){
    h.update(n);for(const r of await t(d,n).findMany({select:{id:true},orderBy:{id:"asc"}}))h.update(r.id+";");}
  h.update("keep:"+keep.map(a=>a.id).join(";"));
  return {admins,keep,problem,print:h.digest("hex")};
}

// Which rows of a table go: all of them, except what belongs to the admin login that is kept, and the hotel
// city list. That list is no customer data, and reading it again from TripJack can keep hotel search closed for an hour.
const goes=(n,keepIds)=>n==="User"?{id:{notIn:keepIds}}:["PasswordReset","PushDevice"].includes(n)?{userId:{notIn:keepIds}}:n==="SearchSnapshot"?{NOT:{key:{startsWith:"TJ-HOTEL-REGIONS|"}}}:{};

async function show(d,s){
  const keepIds=s.keep.map(a=>a.id);
  say("  Admin logins:");
  for(const a of s.admins)say("    "+(keepIds.includes(a.id)?"KEEP    ":s.keep.length?"DELETE  ":"?       ")+clean(a.email,60)+" ("+clean(a.name)+", "+(a.active?"active":"switched off")+")");
  for(const a of s.keep)for(const p of ["Admin@123","Demo@123","Corp@123"])if(a.passwordHash&&await bcrypt.compare(p,a.passwordHash))say("    WARNING: "+clean(a.email,60)+" still has a demo password that is public on GitHub. Change it: admin-password");
  say("");say("  Would be deleted:");
  for(const n of GO){if(!has(n))continue;const c=await t(d,n).count({where:goes(n,keepIds)});if(c)say("    "+String(c).padStart(6)+"  "+NAMES[n]);}
  const users=await d.user.findMany({where:{id:{notIn:keepIds}},orderBy:{createdAt:"desc"},select:{email:true,name:true,role:true,createdAt:true}});
  const mine=users.filter(u=>!seeded(u.email));
  say("");say("  CHECK THESE FOR REAL PEOPLE. Sample accounts: "+(users.length-mine.length)+". Other logins: "+mine.length+(mine.length?"":" (none)"));
  for(const u of mine.slice(0,200))say("    "+day(u.createdAt)+"  "+clean(u.email,60)+"  "+clean(u.name)+"  "+u.role);
  if(mine.length>200)say("    ... and "+(mine.length-200)+" more");
  const books=await d.booking.findMany({orderBy:{createdAt:"desc"},select:{ref:true,product:true,status:true,supplier:true,contactName:true,contactEmail:true,title:true,total:true,createdAt:true,payments:{select:{provider:true,test:true,status:true}}}});
  const own=books.filter(b=>!seeded(b.contactEmail));
  say("  Sample bookings: "+(books.length-own.length)+". Other bookings: "+own.length+(own.length?"":" (none)"));
  for(const b of own.slice(0,200)){
    const p=b.payments.map(x=>x.provider+" "+x.status+(x.provider==="MOCK"||x.test===true?" (test)":["WALLET","CREDIT"].includes(x.provider)?"":x.test===null?" (test or real not recorded)":" (REAL)")).join(", ")||"no payment";
    say("    "+day(b.createdAt)+"  "+clean(b.ref,12)+"  "+b.product+" "+b.status+"  "+clean(b.contactName||"no name")+"  "+clean(b.contactEmail,60)+"  Rs "+Math.round(b.total)+"  "+clean(b.supplier,12)+"  "+p);
  }
  if(own.length>200)say("    ... and "+(own.length-200)+" more");
  const unsure=own.flatMap(b=>b.payments).filter(p=>!GATEWAY.notIn.includes(p.provider)&&p.test===null&&["SUCCESS","REFUNDED","CAPTURED_MISMATCH"].includes(p.status)).length;
  if(unsure)say("    WARNING: for "+unsure+" gateway payment(s) it was not recorded whether they were test or real. Look them up in the gateway dashboard first.");
  // Shown in full, because only a person can tell a test message from a real one.
  if(has("ChatConversation")){
    const c=await d.chatConversation.findMany({orderBy:{lastMessageAt:"desc"},take:200});
    say("  Website chats: "+await d.chatConversation.count()+(c.length?CHATS?", DELETED too":", kept (add --with-chats to delete them)":" (none)"));
    for(const x of c)say("    "+day(x.lastMessageAt)+"  "+clean(x.name||"no name")+"  "+clean(x.email||x.phone||"no contact",60)+"  "+clean(x.lastText,70));
  }
  if(has("Enquiry")){
    const q=await d.enquiry.findMany({orderBy:{createdAt:"desc"},take:200});
    say("  Tour and visa enquiries: "+await d.enquiry.count()+(q.length?ENQ?", DELETED too":", kept (add --with-enquiries to delete them)":" (none)"));
    for(const x of q)say("    "+day(x.createdAt)+"  "+clean(x.ref,12)+"  "+clean(x.name)+"  "+clean(x.email,60)+"  "+clean(x.phone,16)+"  "+clean(x.summary,70));
  }
  say("");say("  Stays: all Settings and saved keys, the admin login marked KEEP, "+await d.promoCode.count()+" promo codes (their use counts go back to 0), "+await d.markupRule.count({where:{companyId:null}})+" general markup rules,");
  say("  the record of admin changes and the invoice number counter.");
  const cr=await d.markupRule.count({where:{companyId:{not:null}}});if(cr)say("  Also deleted: "+cr+" markup rule(s) made for one of the companies above.");
  const odd=Prisma.dmmf.datamodel.models.map(m=>m.name).filter(n=>!CLEAR.includes(n)&&!KEEP.includes(n));
  if(odd.length)say("  WARNING: this script does not know these tables, so they are left alone: "+odd.join(", "));
}

async function wipe(){
  await base.$transaction(async d=>{
    // Nobody can add or change anything here until this is finished; it gives up if it has to wait too long.
    await d.$executeRawUnsafe("SET LOCAL lock_timeout = \u002715s\u0027");
    await d.$executeRawUnsafe("LOCK TABLE "+[...new Set([...GO,"Setting","PromoCode","MarkupRule","Enquiry","ChatConversation"])].filter(has).map(n=>"\""+n+"\"").join(", ")+" IN SHARE ROW EXCLUSIVE MODE");
    const s=await look(d);
    if(s.problem)stop(s.problem);
    if(s.print!==process.env.MT_PRINT)stop("something was added or removed on the site after the list above was made. Run it again and check the new list.");
    const keepIds=s.keep.map(a=>a.id);
    const settings=await d.setting.count({where:{NOT:{key:{startsWith:"corp.signup."}}}});
    const gone={};
    await d.user.updateMany({data:{approverId:null,companyId:null}});
    if(has("Enquiry"))await d.enquiry.updateMany({where:{userId:{notIn:keepIds}},data:{userId:null}});
    if(has("ChatConversation"))await d.chatConversation.updateMany({where:{userId:{notIn:keepIds}},data:{userId:null}});
    await d.markupRule.deleteMany({where:{companyId:{not:null}}});
    for(const n of GO)if(has(n))gone[n]=(await t(d,n).deleteMany({where:goes(n,keepIds)})).count;
    await d.setting.deleteMany({where:{key:{startsWith:"corp.signup."}}});
    await d.promoCode.updateMany({data:{usedCount:0}});
    if(has("AdminAudit"))await d.adminAudit.create({data:{actorId:"server",actorEmail:"server script",action:"clear-demo",detail:"Cleared "+gone.Booking+" bookings, "+gone.User+" logins, "+gone.Company+" companies"+(gone.ChatConversation?", "+gone.ChatConversation+" chats":"")+(gone.Enquiry?", "+gone.Enquiry+" enquiries":"")+". Kept "+s.keep.map(a=>a.email).join(", ")}});
    // Read back before anything is final: a surprise here undoes all of it.
    const left=await d.user.findMany({select:{id:true}});
    if(left.length!==keepIds.length||!left.every(u=>keepIds.includes(u.id))||await d.booking.count()||await d.payment.count()||await d.company.count()||await d.setting.count()!==settings)stop("the result did not look right.");
    say("  Deleted: "+gone.Booking+" bookings, "+gone.Payment+" payments, "+gone.User+" logins, "+gone.Company+" companies, "+gone.FunnelSession+" visitor journeys"+(CHATS?", "+(gone.ChatConversation||0)+" chats":"")+(ENQ?", "+(gone.Enquiry||0)+" enquiries":"")+".");
  },{maxWait:20000,timeout:120000});
}

(async()=>{
  if(DO)await wipe();
  else{const s=await look(base);await show(base,s);say(s.problem?"MT_PROBLEM "+s.problem:"MT_PRINT "+s.print);}
})().then(()=>base.$disconnect(),async e=>{
  console.error("  "+(e.plain?e.message:"database error: "+String(e.message).trim().split("\n").pop()));
  await base.$disconnect();process.exit(1)});
'

cmd_clear_demo() {
  need_root; load_state
  local cid="${PROJECT}-app-1" email="${CLI_ADMIN_EMAIL:-}" out print a saved also=""
  local what=(-e "MT_EMAIL=$email" -e "MT_CHATS=$WITH_CHATS" -e "MT_ENQ=$WITH_ENQUIRIES")
  [[ $WITH_CHATS -eq 0 ]] || also+=" --with-chats"
  [[ $WITH_ENQUIRIES -eq 0 ]] || also+=" --with-enquiries"
  docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null | grep -q true || die "the new app ($cid) isn't running. Nothing was changed."
  head1 "Demo data in the new app's database"
  # The list holds names and emails, so it goes to this screen only, never to a log file.
  out="$(printf '%s' "$CLEAR_JS" | docker exec -i "${what[@]}" "$cid" node -)" || die "couldn't read the new app's database. Nothing was changed."
  printf '%s\n' "$out" | grep -v '^MT_' || true
  say ""
  if [[ "$out" == *$'\n'"MT_PROBLEM "* ]]; then
    bad "$(printf '%s\n' "$out" | sed -n 's/^MT_PROBLEM //p')"
    say "  Nothing was changed."
    [[ $DELETE -eq 0 ]] || exit 1
    return 0
  fi
  print="$(printf '%s\n' "$out" | sed -n 's/^MT_PRINT //p')"
  [[ "$print" =~ ^[0-9a-f]{64}$ ]] || die "the list came back incomplete. Nothing was changed."
  if [[ $DELETE -eq 0 ]]; then
    ok "this was only a look; nothing was changed"
    say "  If every login and booking above is a test, clear them with: sudo bash $0 clear-demo --delete$also${email:+ --admin-email $email}"
    return 0
  fi
  [[ -r /dev/tty && -w /dev/tty ]] || die "run this in a terminal: it asks you to type DELETE. Nothing was changed."
  say "  A backup is made first. If any person above is a real customer, press Enter to stop."
  while read -r -t 0.2 _ </dev/tty 2>/dev/null; do :; done
  printf '  %s>%s Type DELETE to clear everything listed as deleted: ' "$B" "$N" >/dev/tty
  read -r a </dev/tty || a=""
  [[ "$a" == DELETE ]] || die "you didn't type DELETE. Nothing was changed."

  head1 "Backup"
  cmd_backup
  # Kept apart from the nightly backups, which are removed after some days.
  saved="$BACKUP_ROOT/before-clear-demo-$STAMP.dump"
  cp -p "$BACKUP_FILE" "$saved" && cmp -s "$BACKUP_FILE" "$saved" || die "couldn't keep a copy of the backup. Nothing was deleted."
  ok "kept until you delete it: $saved"

  head1 "Clearing"
  printf '%s' "$CLEAR_JS" | docker exec -i -e MT_DO=1 -e "MT_PRINT=$print" "${what[@]}" "$cid" node - \
    || die "nothing was deleted: the whole change was undone."
  ok "demo data cleared; settings and your admin login are still there"
  local url; url="$(admin_login_url)"; say "  Check that you can still sign in to admin${url:+: $url}"
  say "  To undo it (this also loses anything added since), run these three lines:"
  say "    sudo docker stop $cid"
  say "    sudo cat $saved | sudo docker exec -i ${PROJECT}-db-1 sh -c 'pg_restore --clean --if-exists --single-transaction -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"'"
  say "    sudo docker start $cid"
}

# ---------------- New admin password ----------------
# The address where the new app's admin sign-in can be reached right now, or nothing.
admin_login_url() {
  local p; p="$(admin_base_on "$NEW_PORT")"
  if [[ "${LIVE:-old}" == new ]]; then printf 'https://%s%s/login' "$DOMAIN" "$p"
  elif [[ "${STAGED:-0}" == 1 && -n "${STAGE_HOST:-}" ]]; then
    local s=http; [[ -f /etc/letsencrypt/live/maxtravel-v2-stage/fullchain.pem ]] && s=https
    printf '%s://%s%s/login' "$s" "$STAGE_HOST" "$p"
  fi
}

# Says which app answers where, because maxtravel.in keeps showing the old app (with its own,
# separate logins) until cutover, and the password set here is only for the new app.
admin_where() {
  local url; url="$(admin_login_url)"
  if [[ "${LIVE:-old}" == new ]]; then
    say "  $DOMAIN shows the new app, so sign in at $url"
  else
    say "  ${Y}$DOMAIN still shows the OLD app.${N} Its sign-in checks the old app's own logins, so the new app's admin password won't work there."
    if [[ -n "$url" ]]; then
      say "  Sign in to the new app at its test address: ${B}$url${N}"
      [[ "$url" == http:* ]] && say "  That address is on plain HTTP, and signing in needs HTTPS. Run: sudo bash $0 stage   (it tries to get a certificate)"
    else
      say "  The new app has no web address yet. Either show it at a test address:  sudo bash $0 stage"
      say "  or point $DOMAIN at it (backs up first):                             sudo bash $0 cutover"
    fi
  fi
  return 0
}

# Lists the new app's admin logins and picks one: prints ONE/NONE/ZERO/MANY.
admin_pick() {
  local cid="$1" email="$2"
  docker exec -e "MT_EMAIL=$email" "$cid" node -e '
    const {PrismaClient}=require("@prisma/client");const d=new PrismaClient();
    d.user.findMany({where:{role:"ADMIN"},select:{email:true}}).then(a=>{
      const want=(process.env.MT_EMAIL||"").trim().toLowerCase();
      if(want){console.log(a.some(u=>u.email===want)?"ONE "+want:"NONE "+want)}
      else if(a.length===1){console.log("ONE "+a[0].email)}
      else if(a.length===0){console.log("ZERO")}
      else{console.log("MANY "+a.map(u=>u.email).join(" "))}
      return d.$disconnect()})' 2>/dev/null
}

# Reads a password from the terminal without showing it.
read_hidden() {
  local prompt="$1" v=""
  printf '%s' "$prompt" >/dev/tty
  IFS= read -rs v </dev/tty || true
  printf '\n' >/dev/tty
  printf '%s' "$v"
}

# Sets a new password for an admin login of the new app. A random one is shown once on this terminal
# only (never in a log or a file); with --choose-password you type your own instead. Checks the saved
# password afterwards and clears failed-sign-in lockouts for that login.
cmd_admin_password() {
  need_root; load_state
  local cid="${PROJECT}-app-1" email="${CLI_ADMIN_EMAIL:-}" out pw pw2 chosen=0
  docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null | grep -q true || die "the new app ($cid) isn't running. Build it first: sudo bash $0 build"
  [[ -w /dev/tty ]] || die "run this in a terminal: the new password is shown only on screen."
  out="$(admin_pick "$cid" "$email")" || die "couldn't read the admin logins from the new app."
  case "$out" in
    ONE\ *) email="${out#ONE }" ;;
    NONE\ *) die "there is no admin login ${out#NONE }. Leave out --admin-email to see the ones that exist." ;;
    ZERO) die "the new app has no admin login yet; the next build creates one." ;;
    MANY\ *) die "there are several admin logins (${out#MANY }). Pick one with --admin-email EMAIL." ;;
    *) die "couldn't read the admin logins from the new app." ;;
  esac
  say "  Admin login: $email"
  [[ $RESET_PHONE_CODE -eq 1 ]] && say "  The phone code will be cleared too; you'll set it up again at the next sign-in."
  confirm "Set a new password for $email? The old one stops working." || die "nothing changed."
  if [[ $CHOOSE_PASSWORD -eq 1 ]]; then
    pw="$(read_hidden "  New password (at least 12 characters, not shown): ")"
    [[ ${#pw} -ge 12 ]] || { pw=""; die "that password is shorter than 12 characters; nothing changed."; }
    pw2="$(read_hidden "  Type it again: ")"
    [[ "$pw" == "$pw2" ]] || { pw=""; pw2=""; die "the two passwords don't match; nothing changed."; }
    pw2=""; chosen=1
  else
    pw="$(openssl rand -base64 33 | tr -d '\n/+=' | cut -c1-24)"
  fi
  out="$(printf '%s' "$pw" | docker exec -i -e "MT_EMAIL=$email" -e "MT_RESET_2FA=$RESET_PHONE_CODE" "$cid" node -e '
    const {PrismaClient}=require("@prisma/client");const b=require("bcryptjs");const d=new PrismaClient();
    let pw="";process.stdin.on("data",c=>pw+=c).on("end",async()=>{
      if(pw.length<12){console.error("no password");process.exit(1)}
      const e=process.env.MT_EMAIL;const data={passwordHash:await b.hash(pw,12),active:true,mustChangePassword:false,tempPasswordExpiresAt:null};
      if(process.env.MT_RESET_2FA==="1"){data.totpSecret=null;data.totpEnabledAt=null;data.totpLastStep=0}
      // Signs out every device that used the old password (older versions of the app have no such counter).
      const u=await d.user.update({where:{email:e},data:{...data,credentialsVersion:{increment:1}}}).catch(()=>d.user.update({where:{email:e},data}));
      await d.authThrottle.deleteMany({where:{OR:[{key:"email:"+e},{key:{startsWith:"pair:"+e+"|"}},{key:{startsWith:"known:"}},{key:{startsWith:"ip:"}}]}}).catch(()=>{});
      await d.passwordReset.deleteMany({where:{userId:u.id}}).catch(()=>{});
      const back=await d.user.findUnique({where:{email:e}});
      console.log(back&&back.active&&await b.compare(pw,back.passwordHash||"")?"VERIFIED":"MISMATCH");
      await d.$disconnect();})' 2>/dev/null)" || { pw=""; die "setting the password failed; the old one still works."; }
  [[ "$out" == *VERIFIED* ]] || { pw=""; die "the password was saved but didn't check out when read back. Run: sudo bash $0 admin-check"; }
  if [[ $chosen -eq 1 ]]; then
    printf '\n  %sPassword changed for %s.%s\n' "$B" "$email" "$N" >/dev/tty
  else
    printf '\n  %sNew admin password for %s: %s%s\n  It is shown only now and not saved anywhere. Copy and paste it rather than retyping it.\n' "$B" "$email" "$pw" "$N" >/dev/tty
  fi
  pw=""
  ok "password changed for $email and checked against the new app's database; sign-in lockouts cleared"
  admin_where
}

# Gives the admin login to another person: their email, a password that only opens "choose your own", and no
# phone code, so they set up their own. Everything the previous person had stops working: password, phone code,
# signed-in devices, password links and chat notifications. Settings and bookings are not touched.
cmd_admin_handover() {
  need_root; load_state
  local cid="${PROJECT}-app-1" email="${CLI_ADMIN_EMAIL:-}" out pw new="${NEW_EMAIL,,}"
  [[ "$new" =~ ^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$ ]] || die "say who gets the login: sudo bash $0 admin-handover --new-email THEIR-EMAIL --new-name \"Their Name\""
  docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null | grep -q true || die "the new app ($cid) isn't running. Nothing was changed."
  [[ -w /dev/tty ]] || die "run this in a terminal: the temporary password is shown only on screen."
  out="$(admin_pick "$cid" "$email")" || die "couldn't read the admin logins from the new app."
  case "$out" in
    ONE\ *) email="${out#ONE }" ;;
    NONE\ *) die "there is no admin login ${out#NONE }. Leave out --admin-email to see the ones that exist." ;;
    MANY\ *) die "there are several admin logins (${out#MANY }). Pick the one to hand over with --admin-email EMAIL." ;;
    *) die "couldn't read the admin logins from the new app." ;;
  esac
  say "  Admin login now:  $email"
  say "  Handed over to:   $new${NEW_NAME:+ ($NEW_NAME)}"
  say "  The old password, phone code and signed-in devices stop working at once, yours too."
  say "  Check the address letter by letter: the setup code is emailed there."
  confirm "Hand the admin login over to $new?" || die "nothing was changed."
  pw="$(openssl rand -base64 33 | tr -d '\n/+=' | cut -c1-20)"
  out="$(printf '%s' "$pw" | docker exec -i -e "MT_EMAIL=$email" -e "MT_NEW=$new" -e "MT_NAME=$NEW_NAME" "$cid" node -e '
    const {PrismaClient}=require("@prisma/client");const b=require("bcryptjs");const base=new PrismaClient();
    let pw="";process.stdin.on("data",c=>pw+=c).on("end",async()=>{
      if(pw.length<16){console.error("no password");process.exit(1)}
      const from=process.env.MT_EMAIL,to=process.env.MT_NEW,name=(process.env.MT_NAME||"").trim().slice(0,80);
      const passwordHash=await b.hash(pw,12);
      const r=await base.$transaction(async d=>{
        const u=await d.user.findFirstOrThrow({where:{email:from,role:"ADMIN"}});
        if(await d.user.findFirst({where:{email:to,NOT:{id:u.id}}}))return "TAKEN";
        await d.user.update({where:{id:u.id},data:{email:to,...(name?{name}:{}),phone:null,phoneVerifiedAt:null,emailPending:false,active:true,passwordHash,
          mustChangePassword:true,tempPasswordExpiresAt:new Date(Date.now()+48*3600e3),totpSecret:null,totpEnabledAt:null,totpLastStep:0,credentialsVersion:{increment:1}}});
        await d.passwordReset.deleteMany({where:{userId:u.id}});
        if(d.pushDevice)await d.pushDevice.deleteMany({where:{userId:u.id}});
        await d.authThrottle.deleteMany({where:{OR:[from,to].flatMap(e=>[{key:"email:"+e},{key:{startsWith:"pair:"+e+"|"}}])}});
        await d.adminAudit.create({data:{actorId:"server",actorEmail:"server script",action:"admin-handover",detail:"Admin login "+from+" handed over to "+to}});
        const back=await d.user.findUnique({where:{email:to}});
        if(!back||back.role!=="ADMIN"||!await b.compare(pw,back.passwordHash||""))throw new Error("read back wrong");
        return "DONE";
      },{timeout:30000});
      console.log(r);await base.$disconnect();})' 2>/dev/null)" || { pw=""; die "the handover failed and was undone; the old login still works."; }
  if [[ "$out" == *TAKEN* ]]; then
    pw=""; die "$new already has another login on the site (perhaps from testing), so nothing was changed. Clear the demo data first, or use another address."
  fi
  [[ "$out" == *DONE* ]] || { pw=""; die "the handover gave no clear answer. Look with: sudo bash $0 admin-check"; }
  printf '\n  %sTemporary password for %s: %s%s\n  It works for 48 hours, is shown only now and is not saved anywhere.\n' "$B" "$new" "$pw" "$N" >/dev/tty
  pw=""
  ok "the admin login now belongs to $new; the old sign-in no longer works"
  admin_where
  say "  What they do: sign in with the temporary password, choose their own, sign in again, add the login to their"
  say "  authenticator app and enter the setup code emailed to $new. If the email doesn't come, this shows the code:"
  say "    sudo docker logs $cid 2>&1 | grep admin-setup | tail -1"
  say "  If the 48 hours run out, run this again with the same address for a new temporary password."
}

# Read-only look at why an admin sign-in fails. Optionally tests a password you type (not shown,
# not stored) against the new app's database.
cmd_admin_check() {
  need_root; load_state
  local cid="${PROJECT}-app-1" email="${CLI_ADMIN_EMAIL:-}" out pw=""
  say "${B}Admin sign-in check${N}"
  docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null | grep -q true || die "the new app ($cid) isn't running. Build it first: sudo bash $0 build"
  ok "new app is running ($cid)"
  admin_where
  local twofa; twofa="$(docker exec "$cid" printenv ADMIN_2FA 2>/dev/null || true)"
  if [[ "${twofa,,}" == off ]]; then say "  Phone code step: off (ADMIN_2FA=off)"
  else
    say "  Phone code step: on. After the password, you'll be asked to add the login to an authenticator (first time) or enter a 6-digit code."
    say "  The first time also needs a setup code. It is emailed to the admin address, and this shows it too:"
    say "    sudo docker logs $cid 2>&1 | grep admin-setup | tail -1"
  fi
  out="$(docker exec "$cid" node -e '
    const {PrismaClient}=require("@prisma/client");const d=new PrismaClient();(async()=>{
      const a=await d.user.findMany({where:{role:"ADMIN"},select:{email:true,active:true,passwordHash:true,totpEnabledAt:true}});
      const now=Date.now();
      for(const u of a){
        const t=await d.authThrottle.findFirst({where:{OR:[{key:"email:"+u.email},{key:{startsWith:"pair:"+u.email+"|"}}],lockedUntil:{gt:new Date()}},orderBy:{lockedUntil:"desc"}}).catch(()=>null);
        const lock=t&&t.lockedUntil&&t.lockedUntil.getTime()>now?Math.ceil((t.lockedUntil.getTime()-now)/60000):0;
        console.log("  - "+u.email+": "+(u.active?"active":"SWITCHED OFF")+", "+(u.passwordHash?"has a password":"NO PASSWORD")+", phone code "+(u.totpEnabledAt?"set up":"not set up yet")+(lock?", LOCKED for "+lock+" more min (too many wrong tries)":""));
      }
      const ipl=await d.authThrottle.count({where:{key:{startsWith:"ip:"},lockedUntil:{gt:new Date()}}}).catch(()=>0);
      if(ipl)console.log("  "+ipl+" network address(es) locked for too many wrong tries");
      if(!a.length)console.log("  (no admin logins)");
      await d.$disconnect();})()' 2>/dev/null)" || die "couldn't read the admin logins from the new app."
  say "  Admin logins in the new app's database:"
  say "$out"
  say "  Sign in with the email exactly as listed above (capital letters don't matter)."
  [[ -w /dev/tty ]] || return 0
  confirm "Test a password against one of these logins? It is typed hidden and not stored." || return 0
  out="$(admin_pick "$cid" "$email")" || die "couldn't read the admin logins from the new app."
  case "$out" in
    ONE\ *) email="${out#ONE }" ;;
    MANY\ *) die "there are several admin logins. Pick one with --admin-email EMAIL and run this again." ;;
    *) die "no such admin login." ;;
  esac
  pw="$(read_hidden "  Password for $email (not shown): ")"
  out="$(printf '%s' "$pw" | docker exec -i -e "MT_EMAIL=$email" "$cid" node -e '
    const {PrismaClient}=require("@prisma/client");const b=require("bcryptjs");const d=new PrismaClient();
    let pw="";process.stdin.on("data",c=>pw+=c).on("end",async()=>{
      const u=await d.user.findUnique({where:{email:process.env.MT_EMAIL}});
      const okp=!!u&&await b.compare(pw,u.passwordHash||"");
      const okt=!okp&&!!u&&await b.compare(pw.trim(),u.passwordHash||"");
      console.log(okp?"MATCH":okt?"SPACES":"NOMATCH");await d.$disconnect();})' 2>/dev/null)"
  pw=""
  case "$out" in
    *NOMATCH*) warn "that password does NOT match $email in the new app. Set a new one: sudo bash $0 admin-password --choose-password" ;;
    *MATCH*) ok "that password matches $email in the new app's database. If the website still says it's wrong, you're on the old app's sign-in (see above)." ;;
    *SPACES*) warn "it matches only without the spaces at the start or end. Type it without them." ;;
    *) warn "couldn't test the password." ;;
  esac
}

main() {
  case "$MODE" in
    check) start_log; need_root; discover; script_is_current warn; env_preview; report_check || exit 1 ;;
    build) start_log; cmd_build ;;
    stage) start_log; cmd_stage ;;
    unstage) start_log; cmd_unstage ;;
    cutover) start_log; cmd_cutover ;;
    rollback) start_log; cmd_rollback ;;
    previous) start_log; cmd_previous ;;
    stop) start_log; cmd_stop ;;
    status) start_log; cmd_status ;;
    backup) cmd_backup ;;
    backup-schedule) start_log; cmd_backup_schedule ;;
    admin-password) cmd_admin_password ;;
    admin-check) cmd_admin_check ;;
    clear-demo) cmd_clear_demo ;;
    admin-handover) cmd_admin_handover ;;
    -h|--help|help) usage ;;
    *) usage; exit 2 ;;
  esac
}
main
