#!/usr/bin/env bash
# MaxTravel VPS cutover script.
#
#   sudo bash maxtravel-deploy.sh check       # default: look around, change nothing
#   sudo bash maxtravel-deploy.sh cutover     # back up, build the new version beside the old, switch
#   sudo bash maxtravel-deploy.sh rollback    # point the web server back at the old version
#   sudo bash maxtravel-deploy.sh finalize    # stop the old version once you are happy
#   sudo bash maxtravel-deploy.sh status      # show what is live right now
#
# Nothing of the old version is stopped or edited until `finalize`. The only shared thing the
# cutover touches is the web server's proxy port (backed up first, tested before reload) and,
# when the new version reuses the old database, additive schema changes (anything that would
# drop or lose data is refused). Run with --help for all options.
set -euo pipefail
umask 077

VERSION="1.0"
REPO_URL_DEFAULT="https://github.com/alpesh15gb/maxtripclaude.git"
REF_DEFAULT="claude/payment-review-2"

# ---------------------------------------------------------------- options
MODE="check"
DRY_RUN=0
ASSUME_YES=0
BASE_DIR="/opt/maxtravel"
BACKUP_ROOT="/var/backups/maxtravel"
LOG_DIR="/var/log/maxtravel-deploy"
REPO_URL="$REPO_URL_DEFAULT"
REF="$REF_DEFAULT"
SOURCE=""             # local dir or .zip/.tar.gz to deploy instead of cloning
OLD_PORT=""
OLD_DIR=""
ENV_FILE=""
DOMAIN=""
NEW_PORT=""
DB_URL_OVERRIDE=""
APP_USER=""
PM_CHOICE=""          # pm2 | systemd | nohup
SKIP_DB_BACKUP=0
SEED_DEMO=0
CREATE_ADMIN=""
KEEP_NEW=0

usage() {
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options (all optional; the script discovers what it can):
  --dry-run              Show every change it would make, make none
  --yes                  Do not stop to ask before each change
  --repo URL             Git repository to deploy (default: the MaxTravel GitHub repo)
  --ref BRANCH           Branch or tag to deploy
  --source PATH          Deploy a local folder, .zip or .tar.gz instead of cloning
  --old-port N           Port the old version listens on (if several sites proxy to apps)
  --old-dir DIR          Folder of the old version
  --env-file FILE        Env file to reuse (default: the old version's .env files)
  --domain NAME          Site name, to pick the right web server block and test it
  --new-port N           Port for the new version (default: first free from 3100)
  --database-url URL     Give the new version its own database instead of the old one's
  --app-user USER        Run the new version as this user (default: the old version's user)
  --pm pm2|systemd       Process manager for the new version (default: same as the old one)
  --base-dir DIR         Where releases live (default /opt/maxtravel)
  --backup-dir DIR       Where backups go (default /var/backups/maxtravel)
  --skip-db-backup       Go on without a database dump (not recommended)
  --seed-demo            Empty database only: load MaxTravel's demo data (a random password is shown once)
  --create-admin EMAIL   Empty database only: create an admin; a random password is shown once
  --keep-new             rollback only: leave the new version running for inspection
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    check|cutover|rollback|finalize|status) MODE="$1" ;;
    --dry-run) DRY_RUN=1 ;;
    --yes|-y) ASSUME_YES=1 ;;
    --repo) REPO_URL="$2"; shift ;;
    --ref|--branch) REF="$2"; shift ;;
    --source) SOURCE="$2"; shift ;;
    --old-port) OLD_PORT="$2"; shift ;;
    --old-dir) OLD_DIR="$2"; shift ;;
    --env-file) ENV_FILE="$2"; shift ;;
    --domain) DOMAIN="$2"; shift ;;
    --new-port) NEW_PORT="$2"; shift ;;
    --database-url) DB_URL_OVERRIDE="$2"; shift ;;
    --app-user) APP_USER="$2"; shift ;;
    --pm) PM_CHOICE="$2"; shift ;;
    --base-dir) BASE_DIR="$2"; shift ;;
    --backup-dir) BACKUP_ROOT="$2"; shift ;;
    --skip-db-backup) SKIP_DB_BACKUP=1 ;;
    --seed-demo) SEED_DEMO=1 ;;
    --create-admin) CREATE_ADMIN="$2"; shift ;;
    --keep-new) KEEP_NEW=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done

STAMP="$(date +%Y%m%d-%H%M%S)"
STATE_DIR="$BASE_DIR/state"
STATE_FILE="$STATE_DIR/current.env"

# ---------------------------------------------------------------- output and logging
if [[ -t 1 ]]; then B=$'\e[1m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'; else B=""; G=""; Y=""; R=""; N=""; fi
say()  { printf '%s\n' "$*"; }
head1(){ printf '\n%s== %s ==%s\n' "$B" "$*" "$N"; }
ok()   { printf '%s  ok%s  %s\n' "$G" "$N" "$*"; }
warn() { printf '%s  !!%s  %s\n' "$Y" "$N" "$*"; WARNINGS+=("$*"); }
bad()  { printf '%s  XX%s  %s\n' "$R" "$N" "$*"; BLOCKERS+=("$*"); }
die()  { printf '\n%sStopped:%s %s\n' "$R" "$N" "$*" >&2; [[ -n "${LOG_FILE:-}" ]] && printf 'Log: %s\n' "$LOG_FILE" >&2; exit 1; }
WARNINGS=(); BLOCKERS=()

start_log() {
  # Always in a folder only root can write: in /tmp another account could plant a link under this name.
  mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
  LOG_FILE="$LOG_DIR/$MODE-$STAMP.log"
  : >"$LOG_FILE"; chmod 600 "$LOG_FILE"
  exec > >(tee -a "$LOG_FILE") 2>&1
  say "MaxTravel deploy $VERSION  mode=$MODE  dry-run=$DRY_RUN  $(date -Is)"
  say "Log: $LOG_FILE"
}

# Ask before every change. --yes skips the question, --dry-run never changes anything.
confirm() {
  local q="$1"
  if [[ $DRY_RUN -eq 1 ]]; then say "  [dry-run] would: $q"; return 1; fi
  if [[ $ASSUME_YES -eq 1 ]]; then say "  -> $q (yes, --yes given)"; return 0; fi
  local a
  read -r -p "  ?? $q [y/N] " a </dev/tty || a=""
  [[ "$a" =~ ^[Yy]([Ee][Ss])?$ ]]
}
# Run a changing command (printed first). Skipped in dry-run.
run() {
  say "  \$ $*"
  [[ $DRY_RUN -eq 1 ]] && return 0
  "$@"
}
as_app() {  # run a command as the app user, in the release dir, with a clean login-ish env
  if [[ "$APP_USER" == "$(id -un)" ]]; then (cd "$RELEASE_DIR" && "$@"); else
    sudo -u "$APP_USER" -H env "PATH=$PATH" bash -c 'cd "$0" && exec "$@"' "$RELEASE_DIR" "$@"; fi
}

# The old folder and the release folder belong to app accounts, which can put links or git settings in them.
# So root doesn't read, write or run anything in there itself: it is done with that account's own rights.
as_user() {  # as_user USER COMMAND...
  local u="$1"; shift
  if [[ "$u" == "$(id -un)" ]]; then (cd / && "$@"); else (cd / && sudo -u "$u" -H env "PATH=$PATH" "$@"); fi
}
owner_of() { local u; u="$(stat -c %U "$1" 2>/dev/null || true)"; [[ -n "$u" && "$u" != UNKNOWN ]] && echo "$u" || echo nobody; }
# Shows a password on the terminal only, never in the log file.
show_password() {  # show_password WHAT PASSWORD
  if { printf '\n  %s%s  password: %s%s\n  Copy it now; it is not saved anywhere. Change it after signing in if you like.\n\n' "$B" "$1" "$2" "$N" >/dev/tty; } 2>/dev/null; then ok "$1: password shown on screen only"
  else printf '%s\n' "$2" >"$BACKUP_DIR/admin-password.txt"; ok "$1: no terminal, so the password is in $BACKUP_DIR/admin-password.txt (root only). Delete it after use."; fi
}

# Hide credentials whenever a URL is shown.
mask_url() { sed -E 's#(://[^:/@]+):[^@]*@#\1:***@#; s#([?&](password|pass|token|key)=)[^&]*#\1***#gI' <<<"$1"; }

need_root() { [[ $EUID -eq 0 ]] || die "run it with sudo (it reads web server config and other users' processes)."; }
have() { command -v "$1" >/dev/null 2>&1; }

port_busy() { ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q . ; }
free_port() { local p=${1:-3100}; while port_busy "$p"; do p=$((p + 1)); done; echo "$p"; }

save_state() {  # key=value lines, read back with load_state
  [[ $DRY_RUN -eq 1 ]] && return 0
  mkdir -p "$STATE_DIR"; chmod 700 "$STATE_DIR"
  local tmp; tmp="$(mktemp "$STATE_DIR/.st.XXXX")"
  for k in "$@"; do printf '%s=%q\n' "$k" "${!k-}"; done >"$tmp"
  mv "$tmp" "$STATE_FILE"
  cp "$STATE_FILE" "$STATE_DIR/history-$STAMP.env"
}
load_state() {
  [[ -f "$STATE_FILE" ]] || die "no cutover record at $STATE_FILE. Run 'cutover' first."
  # shellcheck disable=SC1090
  source "$STATE_FILE"
}
set_state() {  # set_state KEY VALUE: update one key in the state file
  [[ $DRY_RUN -eq 1 ]] && return 0
  local k="$1" v="$2" tmp; tmp="$(mktemp "$STATE_DIR/.st.XXXX")"
  grep -v "^$k=" "$STATE_FILE" >"$tmp" || true
  printf '%s=%q\n' "$k" "$v" >>"$tmp"; mv "$tmp" "$STATE_FILE"
}

# ---------------------------------------------------------------- discovery (read-only)
WEB=""; WEB_FILES=(); WEB_NAMES=""; WEB_TLS=0
OLD_PID=""; OLD_KIND=""; OLD_ID=""; OLD_USER=""; PM2_HOME_DIR=""; OLD_IS_MAXTRAVEL=0
ENV_SOURCES=(); declare -A ENVV=()
DB_KIND=""; DB_URL=""; DB_TARGET=""; DB_USERS=""

discover_web() {
  head1 "Web server"
  local dump="" cfgs=""
  if have nginx && dump="$(nginx -T 2>/dev/null)"; then
    WEB="nginx"; ok "nginx $(nginx -v 2>&1 | sed 's#.*/##')"
    # file<TAB>port for every proxy_pass / upstream server pointing at this machine
    cfgs="$(awk '/^# configuration file /{f=$4; sub(/:$/,"",f); next}
      { line=$0; sub(/#.*/,"",line)
        while (match(line, /(proxy_pass[[:space:]]+https?:\/\/|[{;[:space:]]server[[:space:]]+)(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0):[0-9]+/)) {
          s=substr(line,RSTART,RLENGTH); n=split(s,a,":"); print f "\t" a[n]; line=substr(line,RSTART+RLENGTH) } }' <<<"$dump" | sort -u)"
  elif have caddy && [[ -f /etc/caddy/Caddyfile ]]; then
    WEB="caddy"; ok "caddy $(caddy version 2>/dev/null | awk '{print $1}')"
    cfgs="$(grep -nE 'reverse_proxy[[:space:]]+(https?://)?(127\.0\.0\.1|localhost|\[::1\])?:[0-9]+' /etc/caddy/Caddyfile \
      | sed -E 's#.*:([0-9]+).*#/etc/caddy/Caddyfile\t\1#' | sort -u || true)"
  else
    bad "no nginx or caddy found. The switch step needs one of them in front of the app."
    return
  fi
  if [[ -z "$cfgs" ]]; then bad "$WEB has no proxy to a local port, so the old site isn't a proxied Node app."; return; fi
  say "  Proxies found (config file -> local port):"
  while IFS=$'\t' read -r f p; do
    local names; names="$(grep -hoE 'server_name[[:space:]]+[^;]+' "$f" 2>/dev/null | awk '{$1=""; print}' | xargs echo || true)"
    say "    $f -> :$p   ${names:+(sites: $names)}"
  done <<<"$cfgs"
  local ports; ports="$(cut -f2 <<<"$cfgs" | sort -u)"
  if [[ -z "$OLD_PORT" ]]; then
    if [[ $(wc -l <<<"$ports") -eq 1 ]]; then OLD_PORT="$ports"
    elif [[ -n "$DOMAIN" ]]; then
      OLD_PORT="$(while IFS=$'\t' read -r f p; do grep -qE "server_name[^;]*[[:space:]]$DOMAIN([[:space:];]|$)" "$f" 2>/dev/null && echo "$p"; done <<<"$cfgs" | sort -u | head -1)"
    fi
  fi
  [[ -n "$OLD_PORT" ]] || { bad "several apps are proxied; rerun with --old-port N (or --domain NAME) to pick the old MaxTravel."; return; }
  mapfile -t WEB_FILES < <(awk -F'\t' -v p="$OLD_PORT" '$2==p{print $1}' <<<"$cfgs" | xargs -r -n1 readlink -f | sort -u)
  WEB_NAMES="$(for f in "${WEB_FILES[@]}"; do grep -hoE 'server_name[[:space:]]+[^;]+' "$f" | awk '{$1=""; print}'; done | xargs -n1 2>/dev/null | grep -v '^_$' | sort -u | xargs echo || true)"
  for f in "${WEB_FILES[@]}"; do grep -qE 'listen[^;]*443|ssl_certificate|tls ' "$f" && WEB_TLS=1; done
  [[ "$WEB" == "caddy" ]] && WEB_TLS=1
  [[ -z "$DOMAIN" ]] && DOMAIN="$(awk '{print $1}' <<<"$WEB_NAMES")"
  ok "old site is proxied to port $OLD_PORT in: ${WEB_FILES[*]}"
  ok "site name(s): ${WEB_NAMES:-none set}  https: $([[ $WEB_TLS -eq 1 ]] && echo yes || echo no)"
  # The app's sign-in limits count visitors by X-Real-IP, so the web server has to set it itself.
  if [[ "$WEB" == nginx ]]; then
    grep -qsiE 'proxy_set_header[[:space:]]+X-Real-IP[[:space:]]+\$remote_addr' "${WEB_FILES[@]}" \
      || warn "nginx doesn't set X-Real-IP for this site, so visitors could get around the sign-in limits. Add next to proxy_pass: proxy_set_header X-Real-IP \$remote_addr;"
  else
    grep -qsiE 'header_up[[:space:]]+X-Real-IP[[:space:]]+\{(remote_host|client_ip|http\.request\.remote\.host)\}' "${WEB_FILES[@]}" \
      || warn "caddy doesn't set X-Real-IP for this site, so visitors could get around the sign-in limits. Add inside reverse_proxy { }: header_up X-Real-IP {remote_host}"
  fi
}

discover_old_app() {
  head1 "Old version"
  [[ -n "$OLD_PORT" ]] || { warn "skipped: no old port known"; return; }
  local line; line="$(ss -ltnpH "( sport = :$OLD_PORT )" 2>/dev/null | head -1 || true)"
  if [[ -z "$line" ]]; then bad "nothing is listening on port $OLD_PORT, so the old version isn't running."; return; fi
  OLD_PID="$(grep -oE 'pid=[0-9]+' <<<"$line" | head -1 | cut -d= -f2 || true)"
  local pname; pname="$(grep -oE '\(\("[^"]+"' <<<"$line" | head -1 | tr -d '(")' | awk '{print $1}' || true)"
  if [[ "$pname" == docker-proxy* ]] && have docker; then
    OLD_KIND="docker"
    OLD_ID="$(docker ps --format '{{.Names}} {{.Ports}}' | awk -v p=":$OLD_PORT->" 'index($0,p){print $1; exit}')"
    ok "port $OLD_PORT is published by Docker container '${OLD_ID:-?}'"
    [[ -z "$OLD_DIR" ]] && OLD_DIR="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$OLD_ID" 2>/dev/null || true)"
    OLD_USER="${APP_USER:-root}"
  elif [[ -n "$OLD_PID" ]]; then
    OLD_USER="$(stat -c %U /proc/"$OLD_PID")"
    local cmd; cmd="$(tr '\0' ' ' </proc/"$OLD_PID"/cmdline 2>/dev/null | cut -c1-160 | sed 's/[[:space:]]*$//')"
    ok "pid $OLD_PID ($pname) as user $OLD_USER: $cmd"
    # Which manager owns it? Walk up the parents looking for PM2; else check the systemd unit.
    local p="$OLD_PID" pa
    for _ in 1 2 3 4 5 6; do
      p="$(ps -o ppid= -p "$p" 2>/dev/null | xargs || true)"; [[ -z "$p" || "$p" == 0 || "$p" == 1 ]] && break
      pa="$(ps -o args= -p "$p" 2>/dev/null || true)"
      if [[ "$pa" == PM2* ]]; then OLD_KIND="pm2"; PM2_HOME_DIR="$(sed -nE 's/.*\((.*)\).*/\1/p' <<<"$pa")"; break; fi
    done
    if [[ "$OLD_KIND" == "pm2" ]]; then
      # The listening process may be a child of the one PM2 started (npm start -> next-server), so match any ancestor.
      local anc="$OLD_PID" q="$OLD_PID"
      for _ in 1 2 3 4 5 6; do q="$(ps -o ppid= -p "$q" 2>/dev/null | xargs || true)"; [[ -z "$q" || "$q" -le 1 ]] && break; anc+=" $q"; done
      OLD_ID="$(pm2_as "$OLD_USER" jlist 2>/dev/null | node -e '
        let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const anc=process.argv[1].split(" ").map(Number);
        const hit=JSON.parse(s).find(x=>anc.includes(x.pid));console.log(hit?hit.name:"")}catch{console.log("")}})' "$anc" || true)"
      ok "managed by PM2 (home $PM2_HOME_DIR), app name '${OLD_ID:-unknown}'"
    else
      local unit; unit="$(grep -oE '[^/]+\.service' /proc/"$OLD_PID"/cgroup 2>/dev/null | grep -vE '^(user@|session-)' | head -1 || true)"
      if [[ -n "$unit" && "$unit" != *"ssh"* ]]; then OLD_KIND="systemd"; OLD_ID="$unit"; ok "managed by systemd unit $unit"
      else OLD_KIND="process"; OLD_ID="$OLD_PID"; warn "no process manager found; it's a plain process (pid $OLD_PID), so it won't come back after a reboot"; fi
    fi
    if [[ -z "$OLD_DIR" ]]; then
      OLD_DIR="$(readlink -f /proc/"$OLD_PID"/cwd 2>/dev/null || true)"
      local d="$OLD_DIR"; while [[ -n "$d" && "$d" != "/" && ! -f "$d/package.json" ]]; do d="$(dirname "$d")"; done
      [[ -f "$d/package.json" ]] && OLD_DIR="$d"
    fi
  fi
  if [[ -n "$OLD_DIR" && -d "$OLD_DIR" ]]; then
    ok "folder: $OLD_DIR ($(du -sh --exclude=node_modules --exclude=.next "$OLD_DIR" 2>/dev/null | cut -f1) without node_modules/.next)"
    local own; own="$(owner_of "$OLD_DIR")"
    if [[ -f "$OLD_DIR/package.json" ]]; then
      local pn; pn="$(as_user "$own" node -e 'try{console.log(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).name||"").replace(/[^\w@/.-]/g,"").slice(0,80))}catch{}' "$OLD_DIR/package.json" 2>/dev/null || true)"
      [[ "$pn" == "maxtravel" ]] && OLD_IS_MAXTRAVEL=1
      say "     package name: ${pn:-?} $([[ $OLD_IS_MAXTRAVEL -eq 1 ]] && echo '(an earlier MaxTravel build)' || echo '(not MaxTravel; a different app)')"
    fi
    if [[ -d "$OLD_DIR/.git" ]]; then
      say "     git: $(mask_url "$(as_user "$own" git -C "$OLD_DIR" config --get remote.origin.url 2>/dev/null || echo none)")  branch $(as_user "$own" git -C "$OLD_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || true)  commit $(as_user "$own" git -C "$OLD_DIR" log -1 --format='%h %s' 2>/dev/null | cut -c1-70 || true)"
    fi
  else
    warn "couldn't find the old version's folder; pass --old-dir if it has env files to reuse"
  fi
}

pm2_as() {  # pm2_as USER args...
  local u="$1"; shift
  local home="${PM2_HOME_DIR:-$(getent passwd "$u" | cut -d: -f6)/.pm2}"
  if [[ "$u" == "$(id -un)" ]]; then PM2_HOME="$home" pm2 -s "$@"; else sudo -u "$u" -H env "PATH=$PATH" PM2_HOME="$home" pm2 -s "$@"; fi
}

# Read KEY=VALUE lines (dotenv style) into ENVV, later files win. Values are never printed.
read_env_file() {
  local f="$1" reader="$2" line k v  # reader: the account whose rights are used to open the file
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$ ]] || continue
    k="${BASH_REMATCH[2]}"; v="${BASH_REMATCH[3]}"
    v="$(sed -E 's/^[[:space:]]+//' <<<"$v")"
    if [[ "$v" =~ ^\"(.*)\"([[:space:]]*#.*)?$ ]]; then v="${BASH_REMATCH[1]}"
    elif [[ "$v" =~ ^\'(.*)\'([[:space:]]*#.*)?$ ]]; then v="${BASH_REMATCH[1]}"
    else v="$(sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//' <<<"$v")"; fi
    ENVV["$k"]="$v"
  done < <(as_user "$reader" cat -- "$f")
}

discover_env() {
  head1 "Settings (env)"
  local files=()
  if [[ -n "$ENV_FILE" ]]; then files=("$ENV_FILE")
  elif [[ -n "$OLD_DIR" ]]; then
    for n in .env .env.production .env.local .env.production.local; do [[ -f "$OLD_DIR/$n" ]] && files+=("$OLD_DIR/$n"); done
  fi
  # A file found in the old folder is read with the old app's own rights: it may be a link to another app's
  # settings. Only a file named with --env-file is read as root.
  local reader; reader="$(id -un)"
  [[ -z "$ENV_FILE" && -n "$OLD_DIR" ]] && reader="${OLD_USER:-$(owner_of "$OLD_DIR")}"
  for f in "${files[@]}"; do
    if as_user "$reader" test -r "$f"; then read_env_file "$f" "$reader"; ENV_SOURCES+=("$f")
    else warn "$f can't be read by $reader (the old app's user), so it is left out; name it with --env-file if it should be used"; fi
  done
  # The running process may get settings from PM2 or systemd instead of a file; those win, as in Next.js.
  local example_keys="DATABASE_URL APP_URL AUTH_SECRET SUPPLIER_MODE TRIPJACK_BASE_URL TRIPJACK_API_KEY TRIPJACK_PAY_USER_ID TRIPJACK_HOTEL_BASE_URL TRIPJACK_HOTEL_BOOKER_URL TRIPJACK_CABS_BASE_URL TRIPJACK_CABS_AGENT_EMAIL TRIPJACK_CABS_AGENT_PHONE PAYMENT_MODE RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET KEYS_ENCRYPTION_KEY DATA_ENCRYPTION_KEY DATA_ENCRYPTION_KEY_OLD PAYGLOCAL_BASE_URL PAYGLOCAL_MERCHANT_ID PAYGLOCAL_PRIVATE_KID PAYGLOCAL_PUBLIC_KID PAYGLOCAL_PRIVATE_KEY_PATH PAYGLOCAL_PUBLIC_KEY_PATH PAYGLOCAL_PRIVATE_KEY_PEM PAYGLOCAL_PUBLIC_KEY_PEM SMTP_URL MAIL_FROM DIRECT_URL"
  # Every other setting the app reads, so nothing that was set for the old process is lost without a word.
  local app_keys='^(TRIPJACK|TRIPSAFE|RAZORPAY|PHONEPE|PAYGLOCAL|SEARCH|SELLER|GRIEVANCE|MSG91|WHATSAPP|GOOGLE|BING|ALERT|FLIGHT|HOTEL|CHATWOOT)_[A-Z0-9_]+$|^(KEYS_ENCRYPTION_KEY|DATA_ENCRYPTION_KEY|DATA_ENCRYPTION_KEY_OLD|ADMIN_2FA|OTP_LOGIN|SMS_PROVIDER|JOBS|JOBS_EVERY_SECONDS|WALLET_ALERT_BELOW|ENQUIRY_NOTIFY_EMAIL|GA_MEASUREMENT_ID|LEGAL_PAGES_APPROVED|AIRLINE_LOGO_URL|LOGO_CACHE_DIR|PHOTO_CACHE_DIR|MAXTRAVEL_CACHE_DIR)$'
  if [[ -n "$OLD_PID" && -r /proc/$OLD_PID/environ ]]; then
    local n=0 k v
    while IFS= read -r -d '' kv; do
      k="${kv%%=*}"; v="${kv#*=}"
      if [[ " $example_keys " == *" $k "* || "$k" == *DATABASE_URL* || "$k" =~ $app_keys || -n "${ENVV[$k]+x}" ]]; then ENVV["$k"]="$v"; n=$((n + 1)); fi
    done </proc/"$OLD_PID"/environ
    [[ $n -gt 0 ]] && ENV_SOURCES+=("running process ($n settings)")
  fi
  if [[ ${#ENV_SOURCES[@]} -eq 0 ]]; then warn "no env file or process settings found; pass --env-file"; else ok "read from: ${ENV_SOURCES[*]}"; fi
  local names; names="$(printf '%s\n' "${!ENVV[@]}" | sort | xargs echo)"
  say "     names present (values hidden): ${names:-none}"
  local missing=()
  for k in $example_keys; do [[ -z "${ENVV[$k]:-}" && "$k" != DIRECT_URL && "$k" != *_PEM && "$k" != PAYGLOCAL_*_PATH ]] && missing+=("$k"); done
  [[ ${#missing[@]} -gt 0 ]] && say "     not set (the app uses defaults or sandbox for these): ${missing[*]}"
  [[ -z "${ENVV[AUTH_SECRET]:-}" ]] && warn "AUTH_SECRET is not set; the cutover will make a new random one (users sign in again)"
  [[ -z "${ENVV[APP_URL]:-}" ]] && warn "APP_URL is not set; the cutover will use https://${DOMAIN:-<your domain>}"
  return 0
}

discover_db() {
  head1 "Database"
  # Pick the URL the new app will use: --database-url, else DATABASE_URL, else a prefixed one (MAX_DATABASE_URL).
  local key=""
  if [[ -n "$DB_URL_OVERRIDE" ]]; then DB_URL="$DB_URL_OVERRIDE"; key="--database-url"
  else
    for k in DATABASE_URL $(printf '%s\n' "${!ENVV[@]}" | grep -E '_DATABASE_URL$' | sort); do
      [[ -n "${ENVV[$k]:-}" ]] && { DB_URL="${ENVV[$k]}"; key="$k"; break; }
    done
  fi
  if [[ -z "$DB_URL" ]]; then bad "no DATABASE_URL found. Rerun with --database-url postgresql://... for the new version."; return; fi
  case "$DB_URL" in
    postgres://*|postgresql://*) DB_KIND="postgres"
      DB_TARGET="$(sed -E 's#^[a-z]+://([^@]*@)?([^/?]+)/?([^?]*).*#\2/\3#' <<<"$DB_URL")"
      ok "Postgres at $DB_TARGET (from $key)"
      if have psql; then
        local pgurl; pg_login "$DB_URL"; pgurl="$PG_URL"
        local ver; ver="$(with_pg psql "$pgurl" -XAtqc 'show server_version' 2>/dev/null || true)"
        if [[ -z "$ver" ]]; then bad "can't connect to the database with psql"; return; fi
        ok "server version $ver; pg_dump $(pg_dump --version 2>/dev/null | awk '{print $3}' || echo missing)"
        local schema; schema="$(sed -nE 's/.*[?&]schema=([^&]+).*/\1/p' <<<"$DB_URL")"; schema="${schema:-public}"
        local tables; tables="$(with_pg psql "$pgurl" -XAtqc "select count(*) from information_schema.tables where table_schema='$schema' and table_name<>'_prisma_migrations'" 2>/dev/null || echo "?")"
        if with_pg psql "$pgurl" -XAtqc "select 1 from information_schema.tables where table_schema='$schema' and table_name='User'" 2>/dev/null | grep -q 1; then
          DB_USERS="$(with_pg psql "$pgurl" -XAtqc "select count(*) from \"$schema\".\"User\"" 2>/dev/null || echo "?")"
        else DB_USERS=0; fi
        say "     schema '$schema': $tables tables, MaxTravel users: $DB_USERS"
      else warn "psql is not installed, so I can't look inside the database (apt install postgresql-client)"; fi
      have pg_dump || { [[ $SKIP_DB_BACKUP -eq 1 ]] && warn "pg_dump missing; backup skipped by --skip-db-backup" || bad "pg_dump is missing, so the database can't be backed up first (apt install postgresql-client)"; }
      ;;
    file:*) DB_KIND="sqlite"
      local p="${DB_URL#file:}"; p="${p%%\?*}"
      if [[ "$p" != /* ]]; then p="$(readlink -f "${OLD_DIR:-.}/prisma/$p" 2>/dev/null || echo "${OLD_DIR:-.}/prisma/$p")"; fi
      DB_TARGET="$p"; DB_URL="file:$p"
      if [[ -f "$p" ]]; then ok "SQLite file $p ($(du -h "$p" | cut -f1))"
        if have sqlite3; then DB_USERS="$(sqlite3 "$p" 'select count(*) from User' 2>/dev/null || echo 0)"; say "     MaxTravel users: $DB_USERS"; fi
      else warn "SQLite file $p doesn't exist yet; the new version will create it"; DB_USERS=0; fi
      warn "SQLite works, but Postgres is the better choice for a live site"
      ;;
    *) bad "database type $(cut -d: -f1 <<<"$DB_URL") isn't supported by MaxTravel (Postgres or SQLite only). Use --database-url." ;;
  esac
}

# Prisma accepts extra URL options (schema, connection_limit, pgbouncer...) that psql/pg_dump reject.
libpq_url() {
  local u="$1" base q out=""
  base="${u%%\?*}"; [[ "$u" == *\?* ]] && q="${u#*\?}" || q=""
  local IFS='&'
  for kv in $q; do
    case "${kv%%=*}" in sslmode|sslrootcert|sslcert|sslkey|channel_binding|target_session_attrs|application_name|connect_timeout|options) out+="${out:+&}$kv" ;; esac
  done
  echo "$base${out:+?$out}"
}
# Splits the password off, because other accounts can read a program's arguments: PG_URL has none, and
# with_pg hands it over in the environment.
PG_URL=""; PG_PW=""
pg_login() {
  PG_URL="$(libpq_url "$1")"; PG_PW=""
  if [[ "$PG_URL" =~ ^([a-z]+://[^/@:]*):([^/]*)@(.*)$ ]]; then
    PG_URL="${BASH_REMATCH[1]}@${BASH_REMATCH[3]}"
    local pw="${BASH_REMATCH[2]//\\/\\\\}"; printf -v PG_PW '%b' "${pw//%/\\x}"
  fi
}
with_pg() { if [[ -n "$PG_PW" ]]; then PGPASSWORD="$PG_PW" "$@"; else "$@"; fi; }

discover_host() {
  head1 "Server"
  ok "$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-$(uname -s)}"), $(nproc) CPU"
  if have node; then
    local v; v="$(node -v)"; local maj="${v#v}"; maj="${maj%%.*}"
    if (( maj >= 20 )); then ok "Node $v, npm $(npm -v 2>/dev/null)"; elif (( maj >= 18 )); then warn "Node $v works, but 20 or 22 is recommended"; else bad "Node $v is too old; MaxTravel needs Node 18.18+ (20 or 22 recommended)"; fi
  else bad "Node.js is not installed"; fi
  have git || [[ -n "$SOURCE" ]] || bad "git is not installed (or use --source with a zip of the code)"
  have curl || bad "curl is not installed (needed for the health checks)"
  have ss || bad "ss (iproute2) is not installed"
  local memtotal swap; memtotal="$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)"; swap="$(awk '/SwapTotal/{print int($2/1024)}' /proc/meminfo)"
  if (( memtotal + swap < 1800 )); then warn "only ${memtotal}MB RAM + ${swap}MB swap; the build may run out of memory. Adding 2GB of swap helps."
  else ok "memory ${memtotal}MB, swap ${swap}MB"; fi
  local parent="$BASE_DIR"; while [[ ! -d "$parent" ]]; do parent="$(dirname "$parent")"; done
  local freemb; freemb="$(df -Pm "$parent" | awk 'NR==2{print $4}')"
  if (( freemb < 2500 )); then bad "only ${freemb}MB free disk at $parent; a release needs about 1.5GB plus backups"; else ok "${freemb}MB free disk at $parent"; fi
  have pm2 && ok "pm2 $(pm2 -v 2>/dev/null | tail -1) installed"
  [[ -d /run/systemd/system ]] && ok "systemd is running"
  [[ -z "$NEW_PORT" ]] && NEW_PORT="$(free_port 3100)"
  port_busy "$NEW_PORT" && bad "port $NEW_PORT is already in use" || ok "new version will listen on 127.0.0.1:$NEW_PORT"
}

pick_pm() {
  [[ -n "$PM_CHOICE" ]] && return
  if [[ "$OLD_KIND" == "pm2" ]] && have pm2; then PM_CHOICE="pm2"
  elif [[ "$OLD_KIND" == "systemd" && -d /run/systemd/system ]]; then PM_CHOICE="systemd"
  elif have pm2; then PM_CHOICE="pm2"
  elif [[ -d /run/systemd/system ]]; then PM_CHOICE="systemd"
  else PM_CHOICE="nohup"; fi
}

discover_all() {
  discover_host
  discover_web
  discover_old_app
  discover_env
  discover_db
  [[ -z "$APP_USER" ]] && APP_USER="${OLD_USER:-root}"
  id "$APP_USER" >/dev/null 2>&1 || bad "user $APP_USER doesn't exist"
  pick_pm
  head1 "Plan"
  say "  New version runs as user $APP_USER under $PM_CHOICE on port $NEW_PORT, from $BASE_DIR/releases/<time>"
  say "  Code: ${SOURCE:-$REPO_URL @ $REF}"
  say "  Database: ${DB_KIND:-?} ${DB_TARGET:+at $DB_TARGET}$([[ -n "$DB_URL_OVERRIDE" ]] && echo ' (its own, from --database-url)' || echo ' (shared with the old version)')"
  if [[ "$OLD_IS_MAXTRAVEL" -eq 0 && -z "$DB_URL_OVERRIDE" && -n "$DB_KIND" && "${DB_USERS:-0}" == "0" ]]; then
    warn "the old app isn't MaxTravel; if its database belongs to that app, give MaxTravel its own with --database-url"
  fi
}

report_check() {
  head1 "Result"
  if [[ ${#BLOCKERS[@]} -gt 0 ]]; then
    say "${R}The cutover can't run yet:${N}"; for b in "${BLOCKERS[@]}"; do say "  - $b"; done
  else say "${G}Nothing blocks a cutover.${N} Next: sudo bash $0 cutover --dry-run, then without --dry-run."; fi
  if [[ ${#WARNINGS[@]} -gt 0 ]]; then say "Worth knowing:"; for w in "${WARNINGS[@]}"; do say "  - $w"; done; fi
  say "Nothing was changed. Log: $LOG_FILE"
}

# ---------------------------------------------------------------- web server switch
web_test_reload() {
  if [[ "$WEB" == "nginx" ]]; then nginx -t && { systemctl reload nginx 2>/dev/null || nginx -s reload; }
  else caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null && { systemctl reload caddy 2>/dev/null || caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; }; fi
}
web_point_to() {  # web_point_to FROM_PORT TO_PORT (edits only the files found for the old site)
  local from="$1" to="$2" f
  for f in "${WEB_FILES[@]}"; do
    sed -i -E "s#((proxy_pass[[:space:]]+https?://|server[[:space:]]+|reverse_proxy[[:space:]]+(https?://)?)(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)?):$from\b#\1:$to#g" "$f"
  done
}
site_check() {  # request the home page through the web server, as a visitor would
  local url code
  if [[ -z "$DOMAIN" ]]; then warn "the site has no server name, so I can't load it through $WEB to check; open it in a browser now"; return 0; fi
  if [[ $WEB_TLS -eq 1 && -n "$DOMAIN" ]]; then url="https://$DOMAIN/"; code="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 20 --resolve "$DOMAIN:443:127.0.0.1" "$url" || true)"
  else url="http://${DOMAIN:-localhost}/"; code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H "Host: ${DOMAIN:-localhost}" http://127.0.0.1/ || true)"; fi
  say "     $url via $WEB -> $code"
  [[ "$code" == 200 ]]
}

# ---------------------------------------------------------------- process control
start_new() {
  local name="maxtravel-$STAMP" node_bin; node_bin="$(command -v node)"
  case "$PM_CHOICE" in
    pm2)
      run pm2_as "$APP_USER" start "$RELEASE_DIR/node_modules/next/dist/bin/next" --name "$name" --cwd "$RELEASE_DIR" --time -- start -p "$NEW_PORT" -H 127.0.0.1
      NEW_ID="$name" ;;
    systemd)
      local unit="/etc/systemd/system/$name.service"
      say "  writing $unit"
      [[ $DRY_RUN -eq 1 ]] || cat >"$unit" <<EOF
[Unit]
Description=MaxTravel release $STAMP (port $NEW_PORT)
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$RELEASE_DIR
Environment=NODE_ENV=production
NoNewPrivileges=yes
PrivateTmp=yes
ExecStart=$node_bin $RELEASE_DIR/node_modules/next/dist/bin/next start -p $NEW_PORT -H 127.0.0.1
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
      [[ $DRY_RUN -eq 1 ]] || chmod 644 "$unit"
      run systemctl daemon-reload
      run systemctl start "$name.service"
      NEW_ID="$name.service" ;;
    nohup)
      say "  \$ nohup next start -p $NEW_PORT (no pm2 or systemd: it won't survive a reboot)"
      if [[ $DRY_RUN -eq 0 ]]; then
        if [[ "$APP_USER" == "$(id -un)" ]]; then (cd "$RELEASE_DIR" && NODE_ENV=production setsid nohup "$node_bin" node_modules/next/dist/bin/next start -p "$NEW_PORT" -H 127.0.0.1 >>"$RELEASE_DIR/app.log" 2>&1 & echo $! >"$RELEASE_DIR/app.pid")
        else sudo -u "$APP_USER" -H bash -c "cd '$RELEASE_DIR' && NODE_ENV=production setsid nohup '$node_bin' node_modules/next/dist/bin/next start -p $NEW_PORT -H 127.0.0.1 >>app.log 2>&1 & echo \$! >app.pid"; fi
      fi
      NEW_ID="$RELEASE_DIR/app.pid" ;;
  esac
}
stop_proc() {  # stop_proc KIND ID USER
  local kind="$1" id="$2" user="${3:-root}"
  case "$kind" in
    pm2) run pm2_as "$user" stop "$id"; run pm2_as "$user" save ;;
    systemd) run systemctl stop "$id"; run systemctl disable "$id" ;;
    docker) run docker stop "$id"; run docker update --restart=no "$id" ;;
    nohup) [[ -f "$id" ]] && run as_user "$user" kill "$(as_user "$user" cat -- "$id" | tr -dc 0-9)" ;;
    process) run kill "$id" ;;
    *) warn "don't know how to stop '$kind $id'; stop it yourself" ;;
  esac
}
start_proc() {
  local kind="$1" id="$2" user="${3:-root}"
  case "$kind" in
    pm2) run pm2_as "$user" start "$id" ;;
    systemd) run systemctl start "$id" ;;
    docker) run docker start "$id" ;;
    *) return 1 ;;
  esac
}
discard_new() {  # remove a new release that failed before the switch (its folder stays for a look)
  if [[ "$PM_CHOICE" == pm2 ]]; then run pm2_as "$APP_USER" delete "$NEW_ID"; run pm2_as "$APP_USER" save; else stop_proc "$PM_CHOICE" "$NEW_ID" "$APP_USER"; fi
}
wait_port() { local p="$1" i; for i in $(seq 1 60); do port_busy "$p" && return 0; sleep 1; done; return 1; }

health_check() {  # health_check PORT
  local p="$1" fails=0 path code day
  day="$(date -d '+14 days' +%Y-%m-%d 2>/dev/null || date +%Y-%m-%d)"
  for path in "/" "/flights?from=DEL&to=BOM&date=$day" "/hotels" "/cabs" "/tours" "/login" "/admin/login" "/corporate/login"; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "http://127.0.0.1:$p$path" || true)"
    if [[ "$code" == 200 ]]; then ok "$path -> $code"; else say "${R}  XX${N}  $path -> $code"; fails=$((fails + 1)); fi
  done
  return $fails
}
# What checkout does in the new version (it also knows the keys saved in admin Settings): open = real trips
# and real payments, test = neither is real, closed = the two don't match, so the app refuses checkout.
checkout_state() { curl -s --max-time 30 "http://127.0.0.1:$1/api/health" | grep -oE '"checkout":"[a-z]+"' | cut -d'"' -f4 || true; }

# ---------------------------------------------------------------- cutover
write_release_env() {
  local f="$RELEASE_DIR/.env" k v
  # Relative *_PATH settings (e.g. PayGlocal key files) point into the old folder; make them absolute.
  for k in "${!ENVV[@]}"; do
    v="${ENVV[$k]}"
    if [[ "$k" == *_PATH && -n "$v" && "$v" != /* && -n "$OLD_DIR" ]]; then ENVV[$k]="$(readlink -m "$OLD_DIR/$v")"; say "     $k now points to the old folder's file"; fi
  done
  ENVV[DATABASE_URL]="$DB_URL"
  if [[ "$DB_KIND" == "postgres" && -z "$DB_URL_OVERRIDE" ]]; then
    for k in DIRECT_URL $(printf '%s\n' "${!ENVV[@]}" | grep -E '(_DATABASE_URL_UNPOOLED|_POSTGRES_URL_NON_POOLING)$' | sort); do
      [[ -n "${ENVV[$k]:-}" ]] && { ENVV[DIRECT_URL]="${ENVV[$k]}"; break; }; done
  fi
  [[ -z "${ENVV[AUTH_SECRET]:-}" ]] && { ENVV[AUTH_SECRET]="$(head -c 48 /dev/urandom | base64 | tr -d '\n/+=')"; say "     made a new AUTH_SECRET"; }
  [[ -z "${ENVV[APP_URL]:-}" && -n "$DOMAIN" ]] && { ENVV[APP_URL]="$([[ $WEB_TLS -eq 1 ]] && echo https || echo http)://$DOMAIN"; say "     APP_URL set to ${ENVV[APP_URL]}"; }
  [[ $DRY_RUN -eq 1 ]] && { say "  [dry-run] would write $f with: $(printf '%s\n' "${!ENVV[@]}" | sort | xargs echo)"; return; }
  { echo "# Written by maxtravel-deploy.sh $STAMP from: ${ENV_SOURCES[*]:-none}"
    for k in $(printf '%s\n' "${!ENVV[@]}" | sort); do v="${ENVV[$k]}"; v="${v//\\/\\\\}"; v="${v//\"/\\\"}"; printf '%s="%s"\n' "$k" "$v"; done
  } | as_app sh -c 'umask 077; rm -f .env; cat >.env' || die "couldn't write the settings file as $APP_USER. Old version untouched."
  ok "wrote $f ($(printf '%s\n' "${!ENVV[@]}" | wc -l) settings, values not shown)"
}

prepare_schema() {
  SCHEMA="prisma/schema.prisma"
  if [[ "$DB_KIND" == "postgres" ]]; then
    SCHEMA="prisma/postgres/schema.prisma"
    local direct=""; [[ -n "${ENVV[DIRECT_URL]:-}" ]] && direct=$'\n  directUrl = env("DIRECT_URL")'
    [[ $DRY_RUN -eq 1 ]] && { say "  [dry-run] would derive $SCHEMA (provider postgresql)"; return; }
    as_app sh -c 'mkdir -p prisma/postgres && perl -0pe "$1" prisma/schema.prisma >"$2"' sh \
      's/datasource db \{[^}]*\}/datasource db {\n  provider  = "postgresql"\n  url       = env("DATABASE_URL")'"${direct//$'\n'/\\n}"'\n}/' "$SCHEMA" \
      || die "couldn't prepare the Postgres schema. Old version untouched."
  fi
}

# SQLite rewrites whole tables for some changes, so instead of reading the SQL, try it on a copy
# and list every existing table or column that would disappear, or table that would lose rows.
sqlite_loss_check() {
  local sqlf="$1" tmp
  [[ -f "$DB_TARGET" ]] || return 0
  # The app account makes the copies itself, so the file it reads is one it could read anyway.
  tmp="$(as_app mktemp -d)" || { echo "couldn't make a test copy of the database"; return 0; }
  have python3 || { echo "python3 is needed to check SQLite changes safely"; rm -rf "$tmp"; return 0; }
  as_app sh -c 'cp -- "$1" "$2/before.db" && cp -- "$1" "$2/after.db" && cat >"$2/change.sql"' sh "$DB_TARGET" "$tmp" <"$sqlf" \
    || { echo "$APP_USER couldn't copy the database for a test"; as_app rm -rf "$tmp"; return 0; }
  as_app npx prisma db execute --url "file:$tmp/after.db" --file "$tmp/change.sql" >/dev/null 2>&1 || { echo "the change failed on a test copy of the database"; rm -rf "$tmp"; return 0; }
  as_app python3 -I - "$tmp/before.db" "$tmp/after.db" <<'PY' || echo "the test copy of the database couldn't be compared"
import sqlite3, sys
def shape(p):
    c = sqlite3.connect(p); out = {}
    for (t,) in c.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%' and name<>'_prisma_migrations'"):
        cols = {r[1] for r in c.execute(f'pragma table_info("{t}")')}
        out[t] = (cols, c.execute(f'select count(*) from "{t}"').fetchone()[0])
    return out
b, a = shape(sys.argv[1]), shape(sys.argv[2])
for t, (cols, n) in b.items():
    if t not in a: print(f"table {t} ({n} rows) would be dropped"); continue
    for col in sorted(cols - a[t][0]): print(f"column {t}.{col} would be dropped")
    if a[t][1] < n: print(f"table {t} would lose {n - a[t][1]} rows")
PY
  rm -rf "$tmp"
}

do_backup() {
  head1 "1. Backup"
  BACKUP_DIR="$BACKUP_ROOT/$STAMP"
  confirm "Back up the database, the old folder (without node_modules/.next), its env files and the web server config to $BACKUP_DIR?" || { [[ $DRY_RUN -eq 1 ]] && return; die "backup declined; nothing was changed."; }
  mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
  if [[ "$DB_KIND" == "postgres" ]]; then
    if [[ $SKIP_DB_BACKUP -eq 1 ]]; then warn "database dump skipped (--skip-db-backup)"
    else
      local schema; schema="$(sed -nE 's/.*[?&]schema=([^&]+).*/\1/p' <<<"$DB_URL")"
      say "  \$ pg_dump -Fc ${schema:+-n $schema} $(mask_url "$DB_URL")"
      pg_login "$DB_URL"
      with_pg pg_dump -Fc --no-owner ${schema:+-n "$schema"} -f "$BACKUP_DIR/database.dump" "$PG_URL" || die "database dump failed; nothing else was changed."
      ok "database.dump ($(du -h "$BACKUP_DIR/database.dump" | cut -f1)); check: $(pg_restore -l "$BACKUP_DIR/database.dump" | grep -c 'TABLE DATA' || true) tables of data"
    fi
  elif [[ "$DB_KIND" == "sqlite" && -f "$DB_TARGET" ]]; then
    if have sqlite3; then sqlite3 "$DB_TARGET" ".backup '$BACKUP_DIR/database.sqlite'"; else cp -p "$DB_TARGET" "$BACKUP_DIR/database.sqlite"; fi
    ok "database.sqlite ($(du -h "$BACKUP_DIR/database.sqlite" | cut -f1))"
  fi
  if [[ -n "$OLD_DIR" && -d "$OLD_DIR" ]]; then
    tar -C "$(dirname "$OLD_DIR")" --exclude="$(basename "$OLD_DIR")/node_modules" --exclude="$(basename "$OLD_DIR")/.next" \
      --warning=no-file-changed -czf "$BACKUP_DIR/old-app.tar.gz" "$(basename "$OLD_DIR")" || [[ $? -eq 1 ]]
    ok "old-app.tar.gz ($(du -h "$BACKUP_DIR/old-app.tar.gz" | cut -f1))"
  fi
  mkdir -p "$BACKUP_DIR/env" "$BACKUP_DIR/web"
  for f in "${ENV_SOURCES[@]}"; do [[ -f "$f" ]] && cp -p "$f" "$BACKUP_DIR/env/"; done
  local i=0; for f in "${WEB_FILES[@]}"; do cp -p "$f" "$BACKUP_DIR/web/$i.conf"; echo "$f" >"$BACKUP_DIR/web/$i.path"; i=$((i + 1)); done
  [[ "$OLD_KIND" == "pm2" ]] && { pm2_as "$OLD_USER" jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.stringify(JSON.parse(s).map(x=>({name:x.name,status:x.pm2_env.status,cwd:x.pm2_env.pm_cwd,script:x.pm2_env.pm_exec_path})),null,1))}catch{}})' >"$BACKUP_DIR/pm2-list.json" || true; }
  cat >"$BACKUP_DIR/README.txt" <<EOF
MaxTravel backup $STAMP, taken before the cutover.
Old version: ${OLD_DIR:-?} on port $OLD_PORT ($OLD_KIND ${OLD_ID:-}), site ${DOMAIN:-?}
Database: $DB_KIND $DB_TARGET

Restore the database (overwrites anything written after this backup):
  Postgres: pg_restore --clean --if-exists --no-owner -d "<DATABASE_URL without ?schema=...>" database.dump
  SQLite:   stop the app, then copy database.sqlite over $DB_TARGET
Restore the web config: copy web/N.conf to the path in web/N.path, then nginx -t && systemctl reload nginx
EOF
  ok "backup complete: $BACKUP_DIR"
}

cmd_cutover() {
  need_root
  exec 9>"$LOG_DIR/deploy.lock"; flock -n 9 || die "another run of this script is in progress."
  discover_all
  if [[ ${#BLOCKERS[@]} -gt 0 ]]; then report_check; die "fix the items above first. Nothing was changed."; fi
  RELEASE_DIR="$BASE_DIR/releases/$STAMP"

  do_backup

  head1 "2. Get the new code"
  confirm "Put the new code in $RELEASE_DIR (the old folder is not touched)?" || { [[ $DRY_RUN -eq 1 ]] || die "stopped before getting the code. Backup is in $BACKUP_DIR."; }
  if [[ $DRY_RUN -eq 0 ]]; then
    mkdir -p "$BASE_DIR/releases"; chmod 755 "$BASE_DIR" "$BASE_DIR/releases"
    if [[ -z "$SOURCE" ]]; then run git clone -q --depth 1 --branch "$REF" "$REPO_URL" "$RELEASE_DIR"
    elif [[ -d "$SOURCE" ]]; then run mkdir -p "$RELEASE_DIR"; run cp -a "$SOURCE/." "$RELEASE_DIR/"; rm -rf "$RELEASE_DIR/node_modules" "$RELEASE_DIR/.next" "$RELEASE_DIR/.env"
    elif [[ "$SOURCE" == *.zip ]]; then local t; t="$(mktemp -d)"; run unzip -q "$SOURCE" -d "$t"; local top; top="$(find "$t" -name package.json -not -path '*/node_modules/*' -printf '%h\n' | awk '{print length, $0}' | sort -n | head -1 | cut -d' ' -f2-)"; run mv "$top" "$RELEASE_DIR"
    else run mkdir -p "$RELEASE_DIR"; run tar -xzf "$SOURCE" -C "$RELEASE_DIR" --strip-components=1; fi
    [[ -f "$RELEASE_DIR/package.json" && -f "$RELEASE_DIR/prisma/schema.prisma" ]] || die "$RELEASE_DIR doesn't look like MaxTravel (no package.json or prisma/schema.prisma)."
    # Read before the folder is handed over; after that its git settings are the app account's.
    local code_desc="$SOURCE"; [[ -z "$SOURCE" ]] && code_desc="$REF at $(git -C "$RELEASE_DIR" log -1 --format='%h %s' | cut -c1-70)"
    chown -hR "$APP_USER" "$RELEASE_DIR"
    ok "code ready: $code_desc"
  fi
  write_release_env

  head1 "3. Install and prepare"
  confirm "Install packages and generate the database client in the new folder (takes a few minutes)?" || { [[ $DRY_RUN -eq 1 ]] || die "stopped. Old version untouched. Backup: $BACKUP_DIR"; }
  prepare_schema
  if [[ $DRY_RUN -eq 0 ]]; then
    as_app npm ci --include=dev --no-audit --no-fund --loglevel=error || die "npm install failed. Old version untouched."
    as_app npx prisma generate --schema "$SCHEMA" >/dev/null || die "prisma generate failed. Old version untouched."
    ok "packages installed, client generated"
  fi

  head1 "4. Database changes (additive only)"
  [[ $DRY_RUN -eq 1 ]] && say "  [dry-run] would compare the database with the new schema, show the SQL, stop if anything would drop or rewrite data, and ask before applying"
  if [[ $DRY_RUN -eq 0 ]]; then
    local sqlf="$BACKUP_DIR/schema-change.sql"
    as_app npx prisma migrate diff --from-schema-datasource "$SCHEMA" --to-schema-datamodel "$SCHEMA" --script >"$sqlf" 2>"$sqlf.err" \
      || { cat "$sqlf.err"; die "couldn't compare the database with the new schema. Old version untouched."; }
    local stmts; stmts="$(grep -cE '^(CREATE|ALTER|DROP|INSERT|PRAGMA)' "$sqlf" || true)"
    if [[ "$stmts" == 0 ]]; then ok "the database already matches the new version; no changes"
    else
      say "  The new version needs these changes ($stmts statements, full SQL in $sqlf):"
      grep -E '^(CREATE TABLE|DROP|ALTER TABLE .*(ADD COLUMN|DROP|ALTER COLUMN|RENAME))' "$sqlf" | sed 's/[[:space:]]\+/ /g; s/^/    /' | head -40
      local drops=""
      if [[ "$DB_KIND" == "postgres" ]]; then drops="$(grep -nE 'DROP (TABLE|COLUMN|SCHEMA)|ALTER COLUMN .* (TYPE|SET DATA TYPE)|TRUNCATE|DELETE FROM' "$sqlf" || true)"
      else drops="$(sqlite_loss_check "$sqlf")"; fi
      if [[ -n "$drops" ]]; then
        say "$drops" | sed 's/^/    /'
        die "these changes would drop or rewrite existing data, so I stopped. If the database belongs to another app, give MaxTravel its own with --database-url. Old version untouched."
      fi
      if [[ "${DB_USERS:-0}" != 0 ]] && grep -E '^ALTER TABLE' "$sqlf" | grep -E 'ADD COLUMN' | grep -E 'NOT NULL' | grep -vq DEFAULT; then
        warn "a new required column has no default; the old version may fail to save those rows while both run"
      fi
      confirm "Apply exactly these additive changes to the database (the old version keeps working)?" || die "stopped before changing the database. Old version untouched."
      # Apply the very SQL that was shown and checked (not a fresh diff), in one transaction on Postgres.
      { [[ "$DB_KIND" != postgres ]] || echo "BEGIN;"; cat "$sqlf"; [[ "$DB_KIND" != postgres ]] || echo "COMMIT;"; } \
        | as_app npx prisma db execute --schema "$SCHEMA" --stdin || die "the database change failed (message above); on Postgres it was rolled back as a whole. Old version untouched."
      local left; left="$(as_app npx prisma migrate diff --from-schema-datasource "$SCHEMA" --to-schema-datamodel "$SCHEMA" --script 2>/dev/null | grep -cE '^(CREATE|ALTER|DROP)' || true)"
      [[ "$left" == 0 ]] || die "after the change the database still differs from the new schema ($left statements). Old version untouched; nothing was switched."
      ok "database updated"
    fi
    # Empty database: never seed silently (the demo data has well-known passwords).
    local users; users="$(as_app node -e 'const {PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.count().then(n=>{console.log(n);return d.$disconnect()}).catch(()=>console.log("?"))')"
    if [[ "$users" == 0 ]]; then
      # Passwords go in on standard input: sudo logs the arguments of what it runs, and ps shows them.
      local pw; pw="$(head -c 32 /dev/urandom | base64 | tr -d '\n/+=' | cut -c1-24)"
      if [[ $SEED_DEMO -eq 1 ]]; then
        if confirm "Load MaxTravel's demo data into this empty database (the demo logins get a random password, shown once below)?"; then
          printf '%s\n' "$pw" | as_app sh -c 'IFS= read -r SEED_PASSWORD; export SEED_PASSWORD; NODE_ENV=production ALLOW_SEED=true exec npx tsx prisma/seed.ts' || die "loading the demo data failed. Old version untouched."
          show_password "Demo logins" "$pw"
        fi
      elif [[ -n "$CREATE_ADMIN" ]]; then
        printf '%s' "$pw" | as_app env ADMIN_EMAIL="$CREATE_ADMIN" node -e 'const {PrismaClient}=require("@prisma/client");const b=require("bcryptjs");const d=new PrismaClient();
          const pw=require("fs").readFileSync(0,"utf8");if(pw.length<12)throw new Error("no password");
          b.hash(pw,12).then(h=>d.user.create({data:{email:process.env.ADMIN_EMAIL.trim().toLowerCase(),name:"Admin",role:"ADMIN",passwordHash:h}})).then(()=>d.$disconnect())' || die "creating the admin login failed. Old version untouched."
        show_password "Admin $CREATE_ADMIN" "$pw"
      else
        warn "the database has no users, so nobody can sign in to /admin yet. Rerun with --create-admin you@example.com, or --seed-demo for demo data."
      fi
    else ok "database has $users users; no demo data loaded"; fi
  fi

  head1 "5. Build"
  confirm "Build the new version (the old one keeps serving the site)?" || { [[ $DRY_RUN -eq 1 ]] || die "stopped. Old version untouched."; }
  [[ $DRY_RUN -eq 0 ]] && { as_app env NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 npx next build || die "build failed (see above). Old version untouched."; ok "build done"; }

  head1 "6. Start beside the old version"
  confirm "Start the new version on 127.0.0.1:$NEW_PORT with $PM_CHOICE?" || { [[ $DRY_RUN -eq 1 ]] || die "stopped. Old version untouched."; }
  NEW_ID=""
  start_new
  if [[ $DRY_RUN -eq 0 ]]; then
    wait_port "$NEW_PORT" || { discard_new; die "the new version didn't start on port $NEW_PORT. Old version untouched."; }
    sleep 2
    head1 "7. Health check of the new version"
    if ! health_check "$NEW_PORT"; then
      discard_new
      die "the new version failed the checks above, so I stopped it. The site never left the old version."
    fi
    case "$(checkout_state "$NEW_PORT")" in
      open) ok "checkout: real trips, real payments" ;;
      test) warn "bookings or payments in the new version are test ones, so customers can't buy real trips on it"
        confirm "Go on with test bookings and payments?" || { discard_new; die "stopped. The site never left the old version."; } ;;
      *) discard_new
        die "checkout is closed in the new version: TripJack and the payment gateway don't match (one real, one test), or a saved payment key can't be read (is KEYS_ENCRYPTION_KEY the same as before?). I stopped it; the site never left the old version." ;;
    esac
    if [[ "$PM_CHOICE" == pm2 ]]; then pm2_as "$APP_USER" save >/dev/null 2>&1 || true; fi
  fi
  # Record everything rollback/finalize need before touching the web server.
  if [[ $DRY_RUN -eq 0 ]]; then
    mkdir -p "$STATE_DIR/web-$STAMP"; chmod 700 "$STATE_DIR"
    local i=0; for f in "${WEB_FILES[@]}"; do cp -p "$f" "$STATE_DIR/web-$STAMP/$i.conf"; i=$((i + 1)); done
  fi
  WEB_FILES_STR="${WEB_FILES[*]}"; WEB_SAVED="$STATE_DIR/web-$STAMP"; LIVE="old"
  NEW_KIND="$PM_CHOICE"; NEW_USER="$APP_USER"
  save_state STAMP WEB WEB_FILES_STR WEB_SAVED WEB_TLS DOMAIN OLD_PORT OLD_KIND OLD_ID OLD_USER OLD_DIR PM2_HOME_DIR NEW_PORT NEW_KIND NEW_ID NEW_USER RELEASE_DIR BACKUP_DIR DB_KIND LIVE

  head1 "8. Switch the site to the new version"
  confirm "Point $WEB at port $NEW_PORT instead of $OLD_PORT (tested before reload; the old version keeps running)?" || { [[ $DRY_RUN -eq 1 ]] || { say "Not switched. The new version is running on $NEW_PORT for you to look at; run 'cutover' again later or 'rollback' to stop it."; exit 0; }; }
  if [[ $DRY_RUN -eq 0 ]]; then
    web_point_to "$OLD_PORT" "$NEW_PORT"
    if ! web_test_reload; then
      restore_web_files; die "$WEB rejected the new config, so I put the old one back. The site never left the old version."
    fi
    set_state LIVE new
    sleep 1
    if ! site_check; then
      say "${R}The site didn't answer correctly through $WEB; switching back now.${N}"
      restore_web_files; web_test_reload; set_state LIVE old
      die "switched back to the old version automatically. The new one is still running on $NEW_PORT for a look."
    fi
    head1 "Done: the site now runs the new version"
    say "  Old version is still running on port $OLD_PORT, untouched."
    say "  Check the site now. If anything looks wrong:  sudo bash $0 rollback"
    say "  When you're happy (hours or days later):        sudo bash $0 finalize"
    say "  Backup: $BACKUP_DIR    Log: $LOG_FILE"
  else
    say "  [dry-run] would change port $OLD_PORT -> $NEW_PORT in: ${WEB_FILES[*]}, run '$WEB -t', reload, then load the site through $WEB"
    head1 "Dry run finished: nothing was changed"
  fi
}

restore_web_files() {
  local i=0 f
  for f in ${WEB_FILES_STR:-${WEB_FILES[*]}}; do run cp -p "$WEB_SAVED/$i.conf" "$f"; i=$((i + 1)); done
}

# ---------------------------------------------------------------- rollback / finalize / status
cmd_rollback() {
  need_root; load_state
  head1 "Rollback to the old version (port $OLD_PORT)"
  [[ "$LIVE" == "old" ]] && say "  The record says the site already uses the old version; I'll make sure of it."
  if ! port_busy "$OLD_PORT"; then
    say "  The old version isn't running (finalize stopped it?)."
    confirm "Start the old version again ($OLD_KIND $OLD_ID)?" && start_proc "$OLD_KIND" "$OLD_ID" "$OLD_USER" && { [[ $DRY_RUN -eq 1 ]] || wait_port "$OLD_PORT"; } \
      || [[ $DRY_RUN -eq 1 ]] || die "couldn't start the old version; start it yourself, then run rollback again."
  fi
  confirm "Point $WEB back at port $OLD_PORT (restore the config saved before the switch)?" || { [[ $DRY_RUN -eq 1 ]] && exit 0; die "rollback cancelled."; }
  restore_web_files
  if [[ $DRY_RUN -eq 0 ]]; then
    web_test_reload || die "$WEB rejected the restored config; the backup copies are in $WEB_SAVED and $BACKUP_DIR/web."
    set_state LIVE old
    site_check && ok "site answers on the old version" || warn "the site didn't answer 200 through $WEB; check it in a browser"
  fi
  if [[ $KEEP_NEW -eq 0 ]] && confirm "Stop the new version on port $NEW_PORT (it no longer gets traffic; its folder stays)?"; then
    if [[ "$NEW_KIND" == pm2 ]]; then run pm2_as "$NEW_USER" delete "$NEW_ID"; run pm2_as "$NEW_USER" save; else stop_proc "$NEW_KIND" "$NEW_ID" "$NEW_USER"; fi
    set_state NEW_STOPPED 1
  fi
  say "Rolled back. The database kept the additive changes, which the old version ignores."
  say "Only if the data itself must go back: see $BACKUP_DIR/README.txt (this loses anything written since the backup)."
}

cmd_finalize() {
  need_root; load_state
  head1 "Finalize: stop the old version"
  [[ "$LIVE" == "new" ]] || die "the site is on the old version right now; nothing to finalize."
  for f in $WEB_FILES_STR; do grep -q ":$NEW_PORT" "$f" || die "$f no longer points at port $NEW_PORT; was it edited by hand? Check before finalizing."; done
  port_busy "$NEW_PORT" || die "the new version isn't listening on $NEW_PORT; not stopping the old one."
  if [[ -z "${OLD_KIND:-}" ]] || ! port_busy "$OLD_PORT"; then say "  The old version isn't running any more."; else
    confirm "Stop the old version ($OLD_KIND ${OLD_ID}) on port $OLD_PORT? Its folder and backups stay, and rollback can start it again." \
      && stop_proc "$OLD_KIND" "$OLD_ID" "$OLD_USER" || { [[ $DRY_RUN -eq 1 ]] || die "finalize cancelled."; }
  fi
  case "$NEW_KIND" in systemd) run systemctl enable "$NEW_ID" ;; pm2) run pm2_as "$NEW_USER" save ;; nohup) warn "the new version runs without a process manager and won't start after a reboot; install pm2 and rerun a cutover" ;; esac
  [[ "$NEW_KIND" == pm2 ]] && say "  If PM2 isn't set to start at boot yet, run once: pm2 startup (as $NEW_USER) and follow its line."
  set_state FINALIZED "$(date -Is)"
  say "Finalized. Old folder ${OLD_DIR:-} and backup $BACKUP_DIR are kept; delete them yourself when you no longer need them."
}

cmd_status() {
  head1 "Status"
  if [[ ! -f "$STATE_FILE" ]]; then say "  No cutover recorded yet."; return; fi
  load_state
  say "  Last cutover: $STAMP   site on: $LIVE version   finalized: ${FINALIZED:-no}"
  say "  Old: port $OLD_PORT ($OLD_KIND $OLD_ID) $(port_busy "$OLD_PORT" && echo running || echo stopped)"
  say "  New: port $NEW_PORT ($NEW_KIND $NEW_ID) $(port_busy "$NEW_PORT" && echo running || echo stopped)  $RELEASE_DIR"
  for f in $WEB_FILES_STR; do say "  $f -> $(grep -oE ':(3[0-9]{3}|[0-9]{4,5})\b' "$f" | sort -u | xargs echo)"; done
  say "  Backup: $BACKUP_DIR"
}

# ---------------------------------------------------------------- main
need_root
start_log
case "$MODE" in
  check) discover_all; report_check ;;
  cutover) cmd_cutover ;;
  rollback) cmd_rollback ;;
  finalize) cmd_finalize ;;
  status) cmd_status ;;
esac
