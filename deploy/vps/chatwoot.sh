#!/usr/bin/env bash
# chatwoot.sh: run Chatwoot (live chat) on the same server as MaxTravel, at its own web address.
#
#   sudo bash chatwoot.sh check             read-only look at the server (default)
#   sudo bash chatwoot.sh install           install Chatwoot, or carry on with an install that stopped part-way
#   sudo bash chatwoot.sh install --host chat.example.com    use another web address; chats and logins stay
#   sudo bash chatwoot.sh connect           put the chat details into MaxTravel's settings (install offers this too)
#   sudo bash chatwoot.sh status            where things stand
#   sudo bash chatwoot.sh admin-password    set a new password for the Chatwoot admin (shown once on this screen)
#   sudo bash chatwoot.sh backup            back up Chatwoot now (kept 14 days)
#   sudo bash chatwoot.sh backup-schedule   back it up every night at 03:00 IST (asks first)
#   sudo bash chatwoot.sh update            back up, then move to the Chatwoot version named in this script
#   sudo bash chatwoot.sh stop | start      stop or start Chatwoot; its data stays
#
# Rules this script keeps:
#   * Chatwoot is its own Docker project with its own database, Redis and network. No other container is touched.
#   * It adds one nginx file of its own and edits no other. It runs nginx -t before every reload.
#   * Chatwoot listens on 127.0.0.1 only, and its admin login is made before it is reachable from outside.
#   * Each container has a memory limit, so Chatwoot can't push the other sites out of memory.
#   * Passwords and keys are made on this server, kept root-only in /opt/chatwoot, and not written to the log.
set -Eeuo pipefail
umask 077

HOST="chat.maxtravel.in"
SITE="maxtravel.in"
VERSION="v4.21.0-ce"           # the community edition, all open source
PROJECT="chatwoot"
BASE_DIR="/opt/chatwoot"
BACKUP_DIR="/var/backups/chatwoot"
LOG_DIR="/var/log/chatwoot-deploy"
CONF="/etc/nginx/conf.d/chatwoot.conf"
ACME="/var/www/chatwoot-acme"
SITE_SECRETS="/opt/maxtravel-v2/secrets"
KEEP_DAYS=14
MIN_FREE_GB=6
STOP_MB=2000                   # less free memory than this: don't install
WARN_MB=3000
MARK="managed by chatwoot.sh"
ADMIN_EMAIL=""
YES=0
LOW_MEMORY_OK=0

usage() {
  sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options:
  --host NAME          web address for Chatwoot (default chat.maxtravel.in)
  --site NAME          website that shows the chat (default maxtravel.in)
  --admin-email EMAIL  the Chatwoot admin login to create (install asks if you leave it out)
  --version TAG        another Chatwoot version, for example v4.21.0-ce (with install or update)
  --low-memory-ok      install even when less than 2 GB of memory is free (not recommended)
  --yes                answer yes to every question
EOF
}

MODE="check"
if [[ $# -gt 0 && "$1" != -* ]]; then MODE="$1"; shift; fi
while [[ $# -gt 0 ]]; do
  case "$1" in
    --host|--site|--admin-email|--version)
      [[ $# -ge 2 ]] || { echo "$1 needs a value" >&2; exit 2; }
      case "$1" in
        --host) HOST="$2"; CLI_HOST="$2" ;;
        --site) SITE="$2"; CLI_SITE="$2" ;;
        --admin-email) ADMIN_EMAIL="$2"; CLI_ADMIN_EMAIL="$2" ;;
        --version) VERSION="$2" ;;
      esac
      shift ;;
    --low-memory-ok) LOW_MEMORY_OK=1 ;;
    --yes|-y) YES=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 2 ;;
  esac
  shift
done

STATE_FILE="$BASE_DIR/state.env"
SECRETS_FILE="$BASE_DIR/secrets.json"
COMPOSE="$BASE_DIR/compose.json"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
PORT=""; SUBNET=""; TOKEN=""; INSTALLED_VERSION=""; READY=""
PREV_HOST=""                   # the address before the last move
MOVING_FROM=""                 # set while this run changes the address

if [[ -t 1 ]]; then B=$'\e[1m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'; else B=""; G=""; Y=""; R=""; N=""; fi
say()   { printf '%s\n' "$*"; }
head1() { printf '\n%s== %s ==%s\n' "$B" "$*" "$N"; }
ok()    { printf '  %sok%s    %s\n' "$G" "$N" "$*"; }
warn()  { printf '  %swarn%s  %s\n' "$Y" "$N" "$*"; }
bad()   { printf '  %sstop%s  %s\n' "$R" "$N" "$*"; }
die()   { printf '\n%sStopped:%s %s\n' "$R" "$N" "$*" >&2; exit 1; }

confirm() {
  local a
  if [[ $YES -eq 1 ]]; then say "  > $1 yes (--yes)"; return 0; fi
  [[ -r /dev/tty ]] || die "no terminal to ask: \"$1\". Run it in a terminal, or add --yes."
  # Drop anything pasted ahead (such as the next command), so only an answer typed now counts.
  while read -r -t 0.2 _ </dev/tty 2>/dev/null; do :; done
  printf '  %s>%s %s [y/N] ' "$B" "$N" "$1" >/dev/tty
  read -r a </dev/tty || a=""
  [[ "$a" =~ ^[Yy] ]]
}

# Shown on the terminal only, never in the log. Without a terminal it goes to a root-only file.
show_secret() {
  if { : >/dev/tty; } 2>/dev/null; then printf '%s\n' "$1" >/dev/tty
  else printf '%s\n' "$1" >"$BASE_DIR/first-password.txt"; warn "no terminal, so the login is in $BASE_DIR/first-password.txt. Read it, then delete it."; fi
}

[[ $EUID -eq 0 ]] || die "run this with sudo (it reads Docker and nginx settings)."
NAME_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
[[ "$HOST" =~ $NAME_RE ]] || die "\"$HOST\" isn't a web address like chat.example.com."
[[ "$SITE" =~ $NAME_RE ]] || die "\"$SITE\" isn't a web address like example.com."
[[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-ce)?$ ]] || die "\"$VERSION\" isn't a Chatwoot version like v4.21.0-ce."

TMPD="$(mktemp -d)"
LOG_PID=""
finish() {
  rm -rf "$TMPD"
  # Let the log catch up, so the last lines come before the next prompt.
  if [[ -n "$LOG_PID" ]]; then exec >/dev/null 2>&1; wait "$LOG_PID" || true; fi
}
trap finish EXIT

start_log() {
  mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
  LOG_FILE="$LOG_DIR/$MODE-$STAMP.log"
  exec > >(tee -a "$LOG_FILE") 2>&1
  LOG_PID=$!
  say "Chatwoot: $MODE   ($(date -u '+%Y-%m-%d %H:%M UTC'), log: $LOG_FILE)"
}

save_state() {
  local k
  mkdir -p "$BASE_DIR"; chmod 700 "$BASE_DIR"
  : >"$STATE_FILE.tmp"
  for k in HOST PREV_HOST SITE PORT SUBNET TOKEN ADMIN_EMAIL INSTALLED_VERSION READY; do printf '%s=%q\n' "$k" "${!k-}" >>"$STATE_FILE.tmp"; done
  mv "$STATE_FILE.tmp" "$STATE_FILE"
}
load_state() {
  [[ -f "$STATE_FILE" ]] || return 0
  # shellcheck disable=SC1090
  source "$STATE_FILE"
  if [[ -n "${CLI_HOST:-}" && "$CLI_HOST" != "$HOST" ]]; then
    if [[ -n "$READY" ]]; then
      [[ "$MODE" == install || "$MODE" == check ]] || die "Chatwoot is set up for $HOST. To change that: sudo bash $0 install --host $CLI_HOST"
      MOVING_FROM="$HOST"
    fi
    HOST="$CLI_HOST"
  fi
  if [[ -n "${CLI_SITE:-}" ]]; then SITE="$CLI_SITE"; fi
  # Once the admin exists its address comes from Chatwoot, not from an option.
  if [[ -n "${CLI_ADMIN_EMAIL:-}" && -z "$READY" ]]; then ADMIN_EMAIL="$CLI_ADMIN_EMAIL"; fi
}

# One certificate for each address, so a move never touches the one in use.
cert_name() { echo "chatwoot-$1"; }
has_cert() { [[ -f "/etc/letsencrypt/live/$(cert_name "$1")/fullchain.pem" ]]; }

dc() { docker compose -p "$PROJECT" -f "$COMPOSE" "$@"; }
reload_nginx() { systemctl reload nginx 2>/dev/null || nginx -s reload; }
port_busy() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"; }

# ---------------------------------------------------------------------------------------------------------
cat >"$TMPD/cw.py" <<'PYEOF'
import base64, ipaddress, json, os, re, secrets, subprocess, sys, urllib.parse

def write_private(path, text):
    fd = os.open(path + ".tmp", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f: f.write(text)
    os.chmod(path + ".tmp", 0o600)
    os.replace(path + ".tmp", path)

def make_secrets(path):
    # Made once. A new key here would lock Chatwoot out of its own database and saved phone codes.
    if os.path.exists(path): return
    write_private(path, json.dumps({k: secrets.token_hex(n) for k, n in (
        ("secret_key_base", 64), ("db_password", 24), ("redis_password", 24),
        ("enc_primary", 32), ("enc_deterministic", 32), ("enc_salt", 32))}, indent=1))

def mail_settings(app_env):
    """Chatwoot's mail settings from the website's SMTP_URL, so agents get invitations and reset links."""
    try: site = json.load(open(app_env))
    except (OSError, ValueError): return {}
    url = str(site.get("SMTP_URL") or "").strip()
    if not url: return {}
    try:
        u = urllib.parse.urlparse(url)
        host, port = u.hostname, u.port
    except ValueError: return {}
    if u.scheme not in ("smtp", "smtps") or not host: return {}
    direct_tls = u.scheme == "smtps"
    # SMTP_DOMAIN is the name Chatwoot greets the mail server with. It should be our own domain, not the mail server's.
    ours = urllib.parse.urlparse(str(site.get("APP_URL") or "")).hostname or host
    out = {"SMTP_ADDRESS": host, "SMTP_PORT": str(port or (465 if direct_tls else 587)), "SMTP_DOMAIN": ours,
           "SMTP_ENABLE_STARTTLS_AUTO": "false" if direct_tls else "true", "SMTP_OPENSSL_VERIFY_MODE": "peer"}
    if direct_tls: out["SMTP_TLS"] = "true"
    if u.username:
        out.update(SMTP_USERNAME=urllib.parse.unquote(u.username), SMTP_PASSWORD=urllib.parse.unquote(u.password or ""), SMTP_AUTHENTICATION="plain")
    sender = str(site.get("MAIL_FROM") or "").strip()
    if sender: out["MAILER_SENDER_EMAIL"] = sender
    return out

def compose(secrets_file, host, port, version, subnet, app_env, out):
    s = json.load(open(secrets_file))
    env = {
        "RAILS_ENV": "production", "NODE_ENV": "production", "INSTALLATION_ENV": "docker",
        "SECRET_KEY_BASE": s["secret_key_base"], "FRONTEND_URL": "https://" + host, "FORCE_SSL": "true",
        "ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY": s["enc_primary"],
        "ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY": s["enc_deterministic"],
        "ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT": s["enc_salt"],
        "ENABLE_ACCOUNT_SIGNUP": "false",
        "POSTGRES_HOST": "postgres", "POSTGRES_PORT": "5432", "POSTGRES_DATABASE": "chatwoot",
        "POSTGRES_USERNAME": "chatwoot", "POSTGRES_PASSWORD": s["db_password"],
        "REDIS_URL": "redis://redis:6379", "REDIS_PASSWORD": s["redis_password"],
        "ACTIVE_STORAGE_SERVICE": "local", "VIPS_BLOCK_UNTRUSTED": "1",
        "RAILS_LOG_TO_STDOUT": "true", "LOG_LEVEL": "warn",
        "RAILS_MAX_THREADS": "5", "SIDEKIQ_CONCURRENCY": "5", "MALLOC_ARENA_MAX": "2",
    }
    env.update(mail_settings(app_env))
    labels = {"in.maxtravel.deploy": "chatwoot"}
    esc = lambda d: {k: str(v).replace("$", "$$") for k, v in d.items()}
    def svc(image, mem, **more):
        d = {"image": image, "restart": "unless-stopped", "mem_limit": mem, "memswap_limit": mem, "labels": labels,
             "logging": {"driver": "json-file", "options": {"max-size": "10m", "max-file": "3"}}}
        d.update(more)
        return d
    ready = {"postgres": {"condition": "service_healthy"}, "redis": {"condition": "service_healthy"}}
    app = "chatwoot/chatwoot:" + version
    doc = {
        "name": "chatwoot",
        "services": {
            # Chatwoot needs the pgvector extension, so a plain Postgres image doesn't work.
            "postgres": svc("pgvector/pgvector:pg16", "512m", shm_size="128m", volumes=["postgres_data:/var/lib/postgresql/data"],
                environment=esc({"POSTGRES_DB": "chatwoot", "POSTGRES_USER": "chatwoot", "POSTGRES_PASSWORD": s["db_password"]}),
                healthcheck={"test": ["CMD-SHELL", "pg_isready -U chatwoot -d chatwoot"], "interval": "5s", "timeout": "5s", "retries": 30}),
            "redis": svc("redis:7-alpine", "256m", volumes=["redis_data:/data"], environment=esc({"REDIS_PASSWORD": s["redis_password"]}),
                command=["sh", "-c", 'exec redis-server --requirepass "$$REDIS_PASSWORD"'],
                healthcheck={"test": ["CMD-SHELL", 'REDISCLI_AUTH="$$REDIS_PASSWORD" redis-cli ping | grep -q PONG'], "interval": "5s", "timeout": "5s", "retries": 30}),
            "rails": svc(app, "1536m", environment=esc(env), volumes=["storage_data:/app/storage"], depends_on=ready,
                entrypoint=["docker/entrypoints/rails.sh"], command=["bundle", "exec", "rails", "s", "-p", "3000", "-b", "0.0.0.0"],
                ports=["127.0.0.1:%s:3000" % port]),
            "sidekiq": svc(app, "1g", environment=esc(env), volumes=["storage_data:/app/storage"], depends_on=ready,
                command=["bundle", "exec", "sidekiq", "-C", "config/sidekiq.yml"]),
        },
        "volumes": {v: {"labels": labels} for v in ("postgres_data", "redis_data", "storage_data")},
        "networks": {"default": {"ipam": {"config": [{"subnet": subnet}]}, "labels": labels}},
    }
    write_private(out, json.dumps(doc, indent=1))
    print("mail" if "SMTP_ADDRESS" in env else "nomail")

def pick_subnet():
    # A fixed, free range: a server with many Docker projects can run out of Docker's default ones.
    used = []
    def add(v):
        try: used.append(ipaddress.ip_network(v, strict=False))
        except ValueError: pass
    run = lambda *a: subprocess.run(a, capture_output=True, text=True).stdout
    ids = run("docker", "network", "ls", "-q").split()
    if ids:
        for n in json.loads(run("docker", "network", "inspect", *ids) or "[]"):
            for c in ((n.get("IPAM") or {}).get("Config") or []): add(c.get("Subnet", ""))
    for line in run("ip", "-4", "route").splitlines():
        if line.split() and line.split()[0] != "default": add(line.split()[0])
    for line in run("ip", "-4", "-o", "addr").splitlines():
        p = line.split()
        if "inet" in p: add(p[p.index("inet") + 1])
    for second in range(217, 222):
        for third in range(256):
            c = ipaddress.ip_network("10.%d.%d.0/24" % (second, third))
            if not any(c.overlaps(u) for u in used if u.version == 4): print(c); return

def password():
    # Chatwoot wants upper and lower case, a number and a symbol.
    print(secrets.token_urlsafe(18) + "-Aa1!")

def ruby(script, out):
    """A Ruby script with its values (KEY=value lines on stdin) packed inside, so that no password
    shows in the process list."""
    vals = dict(l.rstrip("\n").split("=", 1) for l in sys.stdin if "=" in l)
    packed = base64.b64encode(json.dumps(vals).encode()).decode()
    write_private(out, 'require "json"; require "base64"\ncfg = JSON.parse(Base64.decode64("%s"))\n%s\n' % (packed, open(script).read()))

def result(path, key):
    for line in open(path, errors="replace"):
        m = re.search(r"CWRESULT (\{.*\})", line)
        if m: print(json.loads(m.group(1)).get(key) or ""); return

def names(host):
    """nginx files, from nginx -T on stdin, that already answer for this web address."""
    cur, found = "", set()
    for line in sys.stdin:
        m = re.match(r"^# configuration file (.+):$", line)
        if m: cur = m.group(1); continue
        for n in re.findall(r"\bserver_name\s+([^;]+);", re.sub(r"#.*", "", line)):
            if host in n.split(): found.add(cur)
    print("\n".join(sorted(found)))

def extra(path, url, token):
    lines = open(path).read().splitlines() if os.path.exists(path) else []
    keep = [l for l in lines if not re.match(r"\s*(CHATWOOT_URL|CHATWOOT_WEBSITE_TOKEN)\s*=", l)]
    write_private(path, "\n".join(keep + ["CHATWOOT_URL=" + url, "CHATWOOT_WEBSITE_TOKEN=" + token]) + "\n")

globals()[sys.argv[1]](*sys.argv[2:])
PYEOF
py() { python3 -I "$TMPD/cw.py" "$@"; }

cat >"$TMPD/setup.rb" <<'RBEOF'
created = false
unless SuperAdmin.exists?
  AccountBuilder.new(account_name: "MaxTravel", user_full_name: "MaxTravel admin", email: cfg["email"],
                     user_password: cfg["password"], super_admin: true, confirmed: true).perform
  created = true
end
# Closes the page that lets the first visitor make themselves the admin.
Redis::Alfred.delete(Redis::Alfred::CHATWOOT_INSTALLATION_ONBOARDING)
admin = SuperAdmin.order(:id).first
account = admin.accounts.order(:id).first
site = "https://#{cfg["site"]}"
channel = Channel::WebWidget.where(account_id: account.id).order(:id).first
if channel.nil?
  ActiveRecord::Base.transaction do
    channel = Channel::WebWidget.create!(account: account, website_url: site, widget_color: "#341d85",
      welcome_title: "Talk to our travel desk", welcome_tagline: "Ask us about flights, hotels, cabs, tours or visas.",
      allowed_domains: "#{site},https://www.#{cfg["site"]}")
    inbox = Inbox.create!(account: account, channel: channel, name: "MaxTravel website", timezone: "Asia/Kolkata",
      working_hours_enabled: true, out_of_office_message: "We're open 9 am to 9 pm every day. Leave your message and email address, and we'll reply when we open.")
    inbox.update_working_hours((0..6).map { |d| { "day_of_week" => d, "closed_all_day" => false, "open_all_day" => false, "open_hour" => 9, "open_minutes" => 0, "close_hour" => 21, "close_minutes" => 0 } })
    inbox.add_members([admin.id])
  end
end
puts "CWRESULT " + JSON.generate("created" => (created ? "yes" : ""), "email" => admin.email, "token" => channel.website_token)
RBEOF
cat >"$TMPD/password.rb" <<'RBEOF'
admin = SuperAdmin.order(:id).first
admin.password = admin.password_confirmation = cfg["password"]
admin.save!
puts "CWRESULT " + JSON.generate("email" => admin.email)
RBEOF

# run_ruby SCRIPT OUTFILE : runs it in a throwaway Chatwoot container; values come in on stdin.
run_ruby() {
  py ruby "$TMPD/$1" "$TMPD/run.rb"
  dc run --rm -T --no-deps -v "$TMPD/run.rb:/tmp/run.rb:ro" rails bundle exec rails runner /tmp/run.rb </dev/null >"$2" 2>&1
}

# ---------------------------------------------------------------------------------------------------------
site_ip() { getent ahostsv4 "$SITE" | awk '{print $1; exit}' || true; }
dns_state() {  # ok | none | other <address>
  local got; got="$(getent ahostsv4 "$HOST" | awk '{print $1; exit}' || true)"
  if [[ -z "$got" ]]; then echo none
  elif [[ " $(ip -4 -o addr 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | tr '\n' ' ') $(site_ip) " == *" $got "* ]]; then echo ok
  else echo "other $got"; fi
}

look() {  # fills BLOCKERS; changes nothing
  BLOCKERS=()
  head1 "Server"
  command -v docker >/dev/null || die "Docker isn't installed here."
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 (docker compose) isn't available."
  command -v nginx >/dev/null || die "nginx isn't installed here."
  command -v python3 >/dev/null || die "python3 isn't installed here."
  local arch total avail swap cpus root free
  arch="$(uname -m)"
  total="$(awk '/^MemTotal/{print int($2/1024)}' /proc/meminfo)"; avail="$(awk '/^MemAvailable/{print int($2/1024)}' /proc/meminfo)"
  swap="$(awk '/^SwapFree/{print int($2/1024)}' /proc/meminfo)"; cpus="$(nproc)"
  root="$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || echo /var/lib/docker)"
  free="$(df -Pk "$root" | awk 'NR==2{print int($4/1048576)}')"
  say "  $cpus CPU cores ($arch), $total MB memory in all, $avail MB free to use, $swap MB swap free, $free GB disk free for Docker"
  [[ "$arch" == x86_64 || "$arch" == aarch64 ]] || BLOCKERS+=("Chatwoot has no image for a $arch server")
  if [[ -n "$READY" ]]; then ok "Chatwoot is already installed, so its memory and disk are already in use"
  else
    if [[ $avail -lt $STOP_MB ]]; then
      if [[ $LOW_MEMORY_OK -eq 1 ]]; then warn "only $avail MB of memory is free; going on because of --low-memory-ok"
      else BLOCKERS+=("only $avail MB of memory is free. Chatwoot uses about 2 GB, and the other sites here need theirs. Add memory to the server first"); fi
    elif [[ $avail -lt $WARN_MB ]]; then warn "$avail MB of memory is free. Chatwoot uses about 2 GB, so that would leave little spare"
    else ok "enough free memory (Chatwoot uses about 2 GB)"; fi
    if [[ $free -lt $MIN_FREE_GB ]]; then BLOCKERS+=("only $free GB of disk is free for Docker; it needs $MIN_FREE_GB GB"); else ok "enough free disk"; fi
  fi

  head1 "Anything already here"
  local foreign files f
  foreign="$(docker ps -a --format '{{.Names}}|{{.Image}}|{{.Label "in.maxtravel.deploy"}}' | awk -F'|' '$3 != "chatwoot" && tolower($1 $2) ~ /chatwoot/ {print $1}' | tr '\n' ' ')"
  if [[ -n "${foreign// /}" ]]; then BLOCKERS+=("another Chatwoot is already on this server ($foreign)"); else ok "no other Chatwoot on this server"; fi
  if ! nginx -T >"$TMPD/nginx-T.txt" 2>"$TMPD/nginx-err"; then BLOCKERS+=("nginx's own check fails now, before any change: $(tail -1 "$TMPD/nginx-err")"); fi
  files="$(py names "$HOST" <"$TMPD/nginx-T.txt")"
  while IFS= read -r f; do
    if [[ -n "$f" && "$f" != "$CONF" ]]; then BLOCKERS+=("$f already serves $HOST"); fi
  done <<<"$files"
  if [[ -f "$CONF" ]] && ! grep -qF "$MARK" "$CONF"; then BLOCKERS+=("$CONF exists and isn't this script's"); fi
  grep -qE 'include[[:space:]]+(/etc/nginx/)?conf\.d/\*\.conf' "$TMPD/nginx-T.txt" \
    || BLOCKERS+=("nginx here doesn't read /etc/nginx/conf.d/*.conf, where this script puts its file")
  if [[ -z "$PORT" ]]; then
    local published; published="$(docker ps -a --format '{{.Ports}}')"
    PORT=3310
    while port_busy "$PORT" || [[ "$published" == *":$PORT->"* ]] || grep -qE "[:.]$PORT\b" "$TMPD/nginx-T.txt"; do
      PORT=$((PORT + 1)); [[ $PORT -lt 3400 ]] || die "no free port between 3310 and 3399."
    done
  fi
  ok "port $PORT on 127.0.0.1 for Chatwoot"

  head1 "Web address $HOST"
  DNS="$(dns_state)"
  case "$DNS" in
    ok) ok "$HOST points at this server" ;;
    none) warn "$HOST has no DNS record yet. Where ${HOST#*.}'s DNS is managed, add:  type A, name ${HOST%%.*}, value $(site_ip)" ;;
    *) warn "$HOST points at ${DNS#other }, which isn't this server. If a proxy such as Cloudflare is on for it, turn that off" ;;
  esac
  if [[ -n "$(getent ahostsv6 "$HOST" 2>/dev/null | awk '$1 !~ /^::ffff:/ {print $1}' || true)" ]]; then warn "$HOST also has an IPv6 (AAAA) record. Remove it: this script sets up IPv4 only"; fi
  if has_cert "$HOST"; then ok "HTTPS certificate is here"
  elif command -v certbot >/dev/null; then ok "certbot is here to get the HTTPS certificate"
  else BLOCKERS+=("certbot isn't installed, and Chatwoot needs HTTPS"); fi
}

show_blockers() {
  local b
  if [[ ${#BLOCKERS[@]} -eq 0 ]]; then return 0; fi
  head1 "In the way"
  for b in "${BLOCKERS[@]}"; do bad "$b"; done
  return 1
}

cmd_check() {
  look
  local next="sudo bash $0 install"
  if [[ -n "${CLI_HOST:-}" ]]; then next+=" --host $HOST"; fi
  if show_blockers; then
    say ""
    if [[ "$DNS" == ok ]]; then say "${B}Ready. Next: $next${N}"
    else say "${B}The server is ready. Add the DNS record above, wait a few minutes, then: $next${N}"; fi
  else say ""; say "Nothing was changed."; fi
}

# ---------------------------------------------------------------------------------------------------------
emit_http() {  # emit_http HOST redirect|closed
  echo "server {"
  echo "    listen 80;"
  echo "    server_name $1;"
  echo "    location /.well-known/acme-challenge/ { root $ACME; }"
  if [[ "$2" == redirect ]]; then echo "    location / { return 301 https://\$host\$request_uri; }"; else echo "    location / { return 404; }"; fi
  echo "}"
}

emit_https() {  # emit_https HOST
  # X-Forwarded-For is set, not added to: visitors can't pretend to be someone else to get past Chatwoot's limits.
  local cert="/etc/letsencrypt/live/$(cert_name "$1")" headers="        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto https;"
  cat <<EOF
server {
    listen 443 ssl;
    server_name $1;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    client_max_body_size 45m;
    # First-visitor setup page. The admin already exists, so nobody needs it.
    location ^~ /installation { return 404; }
    location /cable {
$headers
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_buffering off;
    }
    location / {
$headers
        proxy_read_timeout 120s;
    }
}
EOF
}

write_conf() {  # write_conf http|https
  {
    echo "# $MARK: Chatwoot live chat at $HOST"
    if [[ "$1" == https ]]; then emit_http "$HOST" redirect; emit_https "$HOST"; else emit_http "$HOST" closed; fi
    # After a move the earlier address keeps working: the website uses it until its next build.
    if [[ -n "$PREV_HOST" && "$PREV_HOST" != "$HOST" ]] && has_cert "$PREV_HOST"; then emit_http "$PREV_HOST" redirect; emit_https "$PREV_HOST"; fi
  } >"$CONF"
  chmod 644 "$CONF"
}

apply_conf() {  # apply_conf http|https : puts the earlier file back if nginx refuses the new one
  local prev=""
  if [[ -f "$CONF" ]]; then prev="$TMPD/conf.prev"; cp -p "$CONF" "$prev"; fi
  write_conf "$1"
  if ! nginx -t 2>"$TMPD/nt"; then
    sed 's/^/    /' "$TMPD/nt"
    if [[ -n "$prev" ]]; then cp -p "$prev" "$CONF"; else rm -f "$CONF"; fi
    die "nginx refused the file for $HOST, so I took it out again. The other sites weren't affected."
  fi
  reload_nginx; sleep 1
}

answers() { [[ "$(curl --noproxy '*' -s --max-time 10 -H 'X-Forwarded-Proto: https' "http://127.0.0.1:$PORT/health" 2>/dev/null || true)" == *woot* ]]; }
wait_health() {
  local i
  for ((i = 0; i < 90; i++)); do
    if answers; then return 0; fi
    sleep 2
  done
  return 1
}

show_tail() { tail -"${2:-20}" "$1" | sed 's/^/    /'; }

start_app() {
  dc up -d >"$TMPD/up.log" 2>&1 || { show_tail "$TMPD/up.log"; die "Chatwoot's containers didn't start (message above)."; }
  if ! wait_health; then
    dc logs --tail 30 rails 2>&1 | sed 's/^/    /' || true
    die "Chatwoot didn't answer within 3 minutes (its last messages are above). The other sites aren't affected."
  fi
  ok "Chatwoot $INSTALLED_VERSION is running on 127.0.0.1:$PORT"
}

prepare_db() {
  say "  Preparing Chatwoot's database (a minute or two)..."
  # A migration can run longer than the 14 seconds Chatwoot allows a normal query.
  dc run --rm -T --no-deps -e POSTGRES_STATEMENT_TIMEOUT=600s rails bundle exec rails db:chatwoot_prepare </dev/null >"$TMPD/db.log" 2>&1 \
    || { show_tail "$TMPD/db.log"; return 1; }
  ok "database ready"
}

pull_images() {
  say "  Downloading Chatwoot $1 (about 700 MB the first time)..."
  dc pull -q </dev/null >"$TMPD/pull.log" 2>&1 || { show_tail "$TMPD/pull.log"; return 1; }
  ok "downloaded"
}

site_code() { curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 30 --resolve "$HOST:443:127.0.0.1" "https://$HOST$1" || true; }

cmd_install() {
  look
  show_blockers || die "sort out the points above first. Nothing was changed."
  if [[ -z "$READY" ]]; then
    if [[ -z "$ADMIN_EMAIL" ]]; then
      { : >/dev/tty; } 2>/dev/null || die "add --admin-email you@example.com"
      printf '\n  %s>%s Email address for your Chatwoot login: ' "$B" "$N" >/dev/tty; read -r ADMIN_EMAIL </dev/tty || true
    fi
    [[ "$ADMIN_EMAIL" =~ ^[^[:space:]@=]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "\"$ADMIN_EMAIL\" isn't an email address."
    head1 "What this does"
    say "  Installs Chatwoot $VERSION in $BASE_DIR, as four new containers of its own, on 127.0.0.1:$PORT."
    say "  Adds one nginx file, $CONF, and a free Let's Encrypt certificate for $HOST."
    say "  Creates the admin login $ADMIN_EMAIL and a chat inbox for $SITE."
    say "  No other site, container or nginx file is changed."
    confirm "Install Chatwoot?" || die "nothing was changed."

    head1 "Chatwoot"
    if [[ -z "$SUBNET" ]]; then
      SUBNET="$(py pick_subnet)"; [[ -n "$SUBNET" ]] || die "couldn't find a free private address range for Chatwoot's network."
    fi
    INSTALLED_VERSION="${INSTALLED_VERSION:-$VERSION}"
    save_state
    py make_secrets "$SECRETS_FILE"
    local mail pw
    mail="$(py compose "$SECRETS_FILE" "$HOST" "$PORT" "$INSTALLED_VERSION" "$SUBNET" "$SITE_SECRETS/app-env.json" "$COMPOSE")"
    dc config -q >"$TMPD/cfg.log" 2>&1 || { show_tail "$TMPD/cfg.log"; die "Docker Compose refused the settings (message above)."; }
    pull_images "$INSTALLED_VERSION" || die "the download failed (message above). Run install again to retry."
    dc up -d --wait postgres redis >"$TMPD/up.log" 2>&1 || { show_tail "$TMPD/up.log"; die "Chatwoot's database didn't start (message above)."; }
    prepare_db || die "preparing the database failed (message above). Run install again to retry."

    # The admin is made while Chatwoot itself is still off, so no visitor can claim it first.
    pw="$(py password)"
    printf 'email=%s\npassword=%s\nsite=%s\n' "$ADMIN_EMAIL" "$pw" "$SITE" | run_ruby setup.rb "$TMPD/setup.log" \
      || { show_tail "$TMPD/setup.log" 25; die "creating the admin login and inbox failed (message above). Run install again to retry."; }
    TOKEN="$(py result "$TMPD/setup.log" token)"; ADMIN_EMAIL="$(py result "$TMPD/setup.log" email)"
    [[ -n "$TOKEN" ]] || { show_tail "$TMPD/setup.log" 25; die "Chatwoot didn't give a website token (message above)."; }
    READY=1; save_state
    ok "admin login $ADMIN_EMAIL and the $SITE inbox are there"
    if [[ "$(py result "$TMPD/setup.log" created)" == yes ]]; then
      show_secret "
  ${B}Your Chatwoot login. The password is shown only now, so save it:${N}
    Email:    $ADMIN_EMAIL
    Password: $pw
"
    else say "  The admin was made by an earlier run. If you don't have its password: sudo bash $0 admin-password"; fi
    if [[ "$mail" == mail ]]; then ok "email: uses the website's mail account"
    else warn "the website has no mail account set (SMTP_URL), so Chatwoot can't send email: no invitations, no password reset links, no alerts"; fi
  else
    if [[ -n "$MOVING_FROM" ]]; then
      head1 "Change of address"
      [[ "$DNS" == ok ]] || die "$HOST doesn't point at this server yet. Add the DNS record above, wait a few minutes, then run this again. Nothing was changed."
      say "  From $MOVING_FROM to $HOST. All chats, logins and settings stay. Chat is off for about a minute."
      if has_cert "$MOVING_FROM"; then say "  $MOVING_FROM keeps working too, until the next move."; fi
      confirm "Move Chatwoot to $HOST?" || die "nothing was changed."
      if has_cert "$MOVING_FROM"; then PREV_HOST="$MOVING_FROM"; fi
      save_state
    fi
    head1 "Chatwoot"
    # Written again each time, so a change of address or of the website's mail account reaches Chatwoot.
    py compose "$SECRETS_FILE" "$HOST" "$PORT" "$INSTALLED_VERSION" "$SUBNET" "$SITE_SECRETS/app-env.json" "$COMPOSE" >/dev/null
  fi
  start_app

  head1 "Web address"
  DNS="$(dns_state)"
  if [[ "$DNS" != ok ]]; then
    say "  Chatwoot runs, but $HOST doesn't point at this server yet, so it can't be opened."
    say "  Add the DNS record (type A, name ${HOST%%.*}, value $(site_ip)), wait a few minutes, then run this again:"
    say "      sudo bash $0 install"
    return 0
  fi
  if ! has_cert "$HOST"; then
    mkdir -p "$ACME"; chmod 755 "$ACME"
    apply_conf http
    # The hook is remembered, so nginx picks up each renewed certificate by itself.
    certbot certonly --webroot -w "$ACME" -d "$HOST" --cert-name "$(cert_name "$HOST")" --non-interactive --keep-until-expiring \
      --deploy-hook "systemctl reload nginx" || die "certbot couldn't get a certificate (message above), so $HOST isn't open yet. Run install again to retry."
  fi
  apply_conf https
  local code; code="$(site_code /packs/js/sdk.js)"
  if [[ "$code" == 200 ]]; then ok "https://$HOST works"; else die "https://$HOST answers $code instead of 200. The other sites aren't affected. More details: sudo bash $0 status"; fi
  code="$(site_code "/widget?website_token=$TOKEN")"
  if [[ "$code" == 200 ]]; then ok "the chat window loads"; else warn "the chat window answers $code instead of 200"; fi

  cmd_connect
  say ""
  say "${B}Chatwoot: https://$HOST${N}   (sign in as $ADMIN_EMAIL)"
  say "  Nightly backups: sudo bash $0 backup-schedule"
}

cmd_connect() {
  head1 "Chat on $SITE"
  [[ -n "$TOKEN" ]] || die "Chatwoot isn't installed yet. Run: sudo bash $0 install"
  local f="$SITE_SECRETS/extra.env"
  if [[ ! -d "$SITE_SECRETS" ]]; then
    say "  Add these two lines to the website's settings, then restart it:"
    say "      CHATWOOT_URL=https://$HOST"; say "      CHATWOOT_WEBSITE_TOKEN=$TOKEN"
    return 0
  fi
  if grep -qxF "CHATWOOT_URL=https://$HOST" "$f" 2>/dev/null && grep -qxF "CHATWOOT_WEBSITE_TOKEN=$TOKEN" "$f"; then ok "the website already has the chat details"
  elif confirm "Add the chat details (two lines) to $f?"; then
    if [[ -f "$f" ]]; then mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"; cp -p "$f" "$BACKUP_DIR/extra.env.$STAMP"; fi
    py extra "$f" "https://$HOST" "$TOKEN"
    ok "added"
  else say "  Left as it is. Later: sudo bash $0 connect"; return 0; fi
  say "  The chat button appears after the next website build: sudo bash maxtravel-docker.sh build"
}

# ---------------------------------------------------------------------------------------------------------
need_installed() { [[ -n "$READY" && -f "$COMPOSE" ]] || die "Chatwoot isn't installed yet. Run: sudo bash $0 install"; }

cmd_status() {
  head1 "Chatwoot"
  if [[ ! -f "$COMPOSE" ]]; then say "  Not installed. Start with: sudo bash $0 check"; return 0; fi
  say "  Version $INSTALLED_VERSION, https://$HOST, 127.0.0.1:$PORT"
  dc ps -a --format 'table {{.Service}}\t{{.Status}}' | sed 's/^/  /'
  local ids; ids="$(dc ps -q)"
  # shellcheck disable=SC2086
  if [[ -n "$ids" ]]; then docker stats --no-stream --format '  {{.Name}}: {{.MemUsage}}' $ids; fi
  if answers; then ok "Chatwoot answers"
  else bad "Chatwoot doesn't answer. Its last messages:"; dc logs --tail 20 rails 2>&1 | sed 's/^/    /'; fi
  say "  DNS for $HOST: $(dns_state)"
  if [[ -n "$PREV_HOST" && "$PREV_HOST" != "$HOST" ]] && has_cert "$PREV_HOST"; then say "  The earlier address $PREV_HOST still works too"; fi
  if has_cert "$HOST"; then say "  HTTPS certificate valid until $(openssl x509 -enddate -noout -in "/etc/letsencrypt/live/$(cert_name "$HOST")/fullchain.pem" | cut -d= -f2)"
  else say "  No HTTPS certificate yet"; fi
  if grep -qxF "CHATWOOT_URL=https://$HOST" "$SITE_SECRETS/extra.env" 2>/dev/null; then say "  The website's settings have the chat details"; else say "  The website doesn't have these chat details yet: sudo bash $0 connect"; fi
  local last; last="$(find "$BACKUP_DIR" -maxdepth 1 -name 'chatwoot-*.tar' 2>/dev/null | sort | tail -1 || true)"
  say "  Last backup: ${last:-none}"
}

cmd_admin_password() {
  need_installed
  confirm "Set a new password for the Chatwoot admin $ADMIN_EMAIL?" || die "nothing was changed."
  local pw; pw="$(py password)"
  printf 'password=%s\n' "$pw" | run_ruby password.rb "$TMPD/pw.log" || { show_tail "$TMPD/pw.log"; die "the password wasn't changed (message above)."; }
  show_secret "
  Email:    $(py result "$TMPD/pw.log" email)
  Password: $pw   (shown only now)
"
  ok "password changed"
}

cmd_backup() {
  need_installed
  local work="$BACKUP_DIR/.part" file="$BACKUP_DIR/chatwoot-$STAMP.tar" items
  mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
  rm -rf "$work"; mkdir "$work"
  dc exec -T postgres pg_dump -U chatwoot -d chatwoot -Fc </dev/null >"$work/database.dump" || die "the database backup failed."
  items="$(dc exec -T postgres pg_restore -l <"$work/database.dump" 2>/dev/null | grep -vc '^;' || true)"
  [[ "${items:-0}" -gt 0 ]] || die "the database backup looked empty or broken."
  dc run --rm -T --no-deps --entrypoint tar rails cf - -C /app storage </dev/null >"$work/files.tar" 2>"$TMPD/tar.log" || { show_tail "$TMPD/tar.log"; die "backing up the chat attachments failed."; }
  # The keys go along: without them a restored database can't read its saved phone codes.
  cp -p "$SECRETS_FILE" "$work/secrets.json"
  tar cf "$file.part" -C "$work" database.dump files.tar secrets.json
  mv "$file.part" "$file"; rm -rf "$work"
  ok "saved: $file ($(du -h "$file" | cut -f1), $items database items, checked)"
  find "$BACKUP_DIR" -maxdepth 1 -name 'chatwoot-*.tar' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/  removed old backup: /'
}

cmd_backup_schedule() {
  need_installed
  local bin="$BASE_DIR/chatwoot.sh" cron="/etc/cron.d/chatwoot-backup"
  say "  Copies this script to $bin and adds $cron: a backup every night at 03:00 IST, kept $KEEP_DAYS days in $BACKUP_DIR."
  confirm "Set up the nightly backup?" || die "nothing was changed."
  if [[ ! "${BASH_SOURCE[0]}" -ef "$bin" ]]; then install -m 700 "${BASH_SOURCE[0]}" "$bin"; fi
  printf '%s\n' "# Chatwoot: nightly backup (added by chatwoot.sh backup-schedule)" "SHELL=/bin/bash" \
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" "30 21 * * * root $bin backup >/dev/null 2>&1" >"$cron"
  chmod 644 "$cron"
  ok "scheduled (21:30 UTC is 03:00 IST). Running one now to check it:"
  cmd_backup
}

cmd_update() {
  need_installed
  if [[ "$VERSION" == "$INSTALLED_VERSION" ]]; then ok "Chatwoot is already on $VERSION"; return 0; fi
  [[ "$(printf '%s\n' "$INSTALLED_VERSION" "$VERSION" | sort -V | tail -1)" == "$VERSION" ]] || die "$VERSION is older than $INSTALLED_VERSION. Chatwoot can't go back a version without restoring a backup."
  say "  From $INSTALLED_VERSION to $VERSION. Chat is off for a few minutes; the website itself stays up."
  confirm "Back up and update Chatwoot?" || die "nothing was changed."
  cmd_backup
  cp -p "$COMPOSE" "$COMPOSE.prev"
  py compose "$SECRETS_FILE" "$HOST" "$PORT" "$VERSION" "$SUBNET" "$SITE_SECRETS/app-env.json" "$COMPOSE" >/dev/null
  pull_images "$VERSION" || { mv "$COMPOSE.prev" "$COMPOSE"; die "the download failed (message above). Chatwoot still runs $INSTALLED_VERSION."; }
  dc stop rails sidekiq >/dev/null 2>&1 || true
  prepare_db || die "updating the database failed (message above), and Chatwoot is off. The backup from just now is in $BACKUP_DIR."
  INSTALLED_VERSION="$VERSION"; save_state
  start_app
}

load_state
case "$MODE" in
  check) cmd_check ;;
  install) start_log; cmd_install ;;
  connect) cmd_connect ;;
  status) cmd_status ;;
  admin-password) cmd_admin_password ;;
  backup) start_log; cmd_backup ;;
  backup-schedule) start_log; cmd_backup_schedule ;;
  update) start_log; cmd_update ;;
  stop) need_installed; confirm "Stop Chatwoot? The chat button on the website stops working until you start it again." || die "nothing was changed."; dc stop; ok "stopped; its data is kept" ;;
  start) need_installed; start_app ;;
  *) usage; exit 2 ;;
esac
