# Deployment

J;DE's server side (API and teacher app) runs on one Uberspace account, next to other projects. Nothing about the deployment is hard-coded: domain, sender address and server are configuration, and `<placeholders>` below stand for your values. The repository is public, so never put real values into commits, issues or pull requests.

| Placeholder | Meaning | Where it is configured |
|---|---|---|
| `<user>@<host>` | SSH login of the Uberspace server | `DEPLOY_TARGET` |
| `<domain>` | Public (sub)domain for the API (`/api`) and the teacher app, e.g. `jide.example.org` | `DEPLOY_DOMAIN`, `PUBLIC_TEACHER_URL`, `ALLOWED_ORIGINS` |
| `<sender>` | Address sign-in mails come from | `SMTP_FROM` and `SMTP_USER` |

| Part | Where | How it gets there |
|---|---|---|
| API (`backend/`) | `<domain>/api`, service `jide-backend`, **port 3001** | `scripts/deploy-backend.sh` |
| Teacher app (`teacher/`) | document root of `<domain>` | `scripts/deploy-teacher.sh` |
| Student app (`app/`) | GitHub Releases, installed on the students' laptops | see [release.md](release.md) |

Port 3001 is used because another service on the same account already listens on 3000. The backend reads its port from the `PORT` variable.

## Keeping the server out of the repo

The scripts read the SSH login and the domain from outside:

```bash
cp .deploy.env.example .deploy.env          # gitignored; edit DEPLOY_TARGET and DEPLOY_DOMAIN
# or export DEPLOY_TARGET=user@host DEPLOY_DOMAIN=jide.example.org in your shell
./scripts/deploy-backend.sh                 # the target may also be passed as the first argument
```

Secrets (the server's `.env`) are never committed either.

## One-time server setup

Run these over SSH on the server. Nothing here is done by the scripts.

### 1. Node version

```bash
uberspace tools version use node 22
```

### 2. Domain

```bash
uberspace web domain add <domain>
uberspace web domain list        # shows the IP addresses to point DNS at
```

Create the DNS records for `<domain>` (A and AAAA, or a CNAME to the host name) at your DNS provider, then wait until `https://<domain>` answers.

### 3. API route

The API keeps its `/api` prefix, so the backend is registered for that path without stripping it:

```bash
uberspace web backend set <domain>/api --http --port 3001
uberspace web backend list
```

### 4. Database

```bash
mysql -e "CREATE DATABASE ${USER}_jide CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
```

The MariaDB login is in `~/.my.cnf`. Tables are created by the migrations when the backend starts.

### 5. Mailbox

Sign-in links are sent from `<sender>` (`SMTP_FROM`; the SMTP login must be allowed to send as it). If the sender's domain is not yet an Uberspace mail domain, add it and set the SPF/DKIM records Uberspace shows you.

```bash
uberspace mail domain add <sender domain>        # skip if it already exists
uberspace mail user add <local part of sender>   # asks for a password
```

### 6. Backend directory and `.env`

```bash
mkdir -p ~/jide-backend
nano ~/jide-backend/.env
chmod 600 ~/jide-backend/.env
```

```ini
NODE_ENV=production
PORT=3001
DATABASE_URL=mysql://<user>:<mysql password>@localhost:3306/<user>_jide
PUBLIC_TEACHER_URL=https://<domain>
ALLOWED_ORIGINS=https://<domain>
SMTP_HOST=<mail host name of your Uberspace server>
SMTP_PORT=587
SMTP_USER=<sender>
SMTP_PASS=<mailbox password>
SMTP_FROM=<sender>
# optional, shown with their defaults:
TRUSTED_PROXY_HOPS=1
LOGIN_PROVIDERS=email
AUDIT_RETENTION_DAYS=180
```

- `PUBLIC_TEACHER_URL` is where the sign-in link points to (the teacher app at the domain root).
- `ALLOWED_ORIGINS` is a comma-separated list of browser origins that may call the API (CORS). The teacher app is served from the same origin as the API, so `https://<domain>` is enough for it. Restart the service after changing it.
- `SMTP_HOST` is the host name of the Uberspace server (the one you SSH into). Leaving it empty makes the backend print mails to its log instead of sending them: development only.
- `NODE_ENV=production` makes the backend refuse to start (with a message naming the missing variables) unless `DATABASE_URL`, `ALLOWED_ORIGINS`, `PUBLIC_TEACHER_URL`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` are all set; without it, development fallbacks apply (and an empty `SMTP_HOST` prints mails to the log). Set it on the server.
- `TRUSTED_PROXY_HOPS` is the number of reverse proxies between the internet and Node (default `1`). The backend takes the client address from `X-Forwarded-For`, counting that many entries from the right; it is used by the rate limits and the audit log. `0` ignores the header and uses the socket address. A value that is too low makes every client look like the proxy (the rate limits then count everyone together); one that is too high takes an entry the client may have forged (the limits can be bypassed). Check it as described under "Deploy checklist". Must be an integer >= 0.
- `LOGIN_PROVIDERS` is a comma-separated list of teacher login methods (default `email`, the sign-in link). Only `email` exists in this repository; an unknown or duplicated id stops the backend at startup. See `backend/README.md` for adding a provider.
- `AUDIT_RETENTION_DAYS` is how many days audit rows are kept (default `180`, integer >= 1). Older rows are deleted at startup and then hourly. See "Audit log" below.
- `TEST_DATABASE_ADMIN_URL` is only for the tests and is not set on the server.

### 7. Service

Create `~/etc/services.d/jide-backend.ini`:

```ini
[program:jide-backend]
directory=%(ENV_HOME)s/jide-backend
command=node --env-file=.env dist/index.js
autostart=yes
autorestart=yes
startsecs=5
```

Do not start it yet: `dist/` does not exist until the first deploy. Register it with:

```bash
supervisorctl reread && supervisorctl update
```

`update` will try to start it and fail until the first backend deploy has run. That is expected; the deploy script restarts it.

### 8. GitHub repository variable

The student app has to know the server; the URL is fixed at build time (see [release.md](release.md)). In the GitHub repository, under **Settings, Secrets and variables, Actions, Variables**, set `JIDE_API_URL` = `https://<domain>` (no trailing path; the app appends `/api/...`). It must match the domain configured above, or released apps will talk to the wrong server. Releases and the installer job of CI fail while it is empty.

## Deploying

From the repo root, on a machine that has SSH access:

```bash
./scripts/deploy-backend.sh      # typecheck + tests, esbuild bundle, rsync dist/, restart service, health check
./scripts/deploy-teacher.sh      # typecheck + tests, vite build, rsync build/ into the domain's document root
```

Both scripts stop at the first failing check. The backend tests need the local MariaDB (`docker compose up -d`). The backend bundle is self-contained (`dist/index.js`, `dist/add_teacher.js`), so the server needs no `node_modules`. Migrations run when the service starts; 0014 (`teacher_identities`, every existing teacher gets an `email` identity) and 0015 (`audit_log`) need no manual step.

Add the first teacher after the first backend deploy (accounts are created by hand, there is no sign-up):

```bash
ssh <user>@<host>
cd ~/jide-backend
node --env-file=.env dist/add_teacher.js you@example.org "Your Name"
```

## Deploy checklist: proxy hops

The default `TRUSTED_PROXY_HOPS=1` is only right if exactly one proxy sits in front of Node and appends the client address to `X-Forwarded-For`. Confirm this on your server before relying on it; do not assume it. One way:

1. Temporarily add a line to the request handling that logs `c.req.header('x-forwarded-for')` and the socket address (a local, uncommitted change), or log the header in a throwaway proxy in front of a test port.
2. Call the API from a machine whose public address you know, once plain and once with a forged header: `curl -H 'X-Forwarded-For: 1.2.3.4' https://<domain>/api/health`.
3. With exactly one proxy hop, the logged header ends with your real address (a forged `1.2.3.4` stands further left). If the header is missing, `TRUSTED_PROXY_HOPS` must be `0`; if your address is followed by another entry, there are more hops and the value must match their number.
4. Remove the logging again and set `TRUSTED_PROXY_HOPS` accordingly.

Afterwards the `ip` column of the audit log should show real client addresses, not the proxy's.

## Verifying a deployment

1. `curl https://<domain>/api/health` returns `{"status":"ok","db":"ok",...}`.
2. `https://<domain>` shows the teacher login; reloading a deep link still works (the `.htaccess` rewrite).
3. Request a sign-in link for the teacher you added. The mail arrives from `<sender>` and the link signs you in.
4. If something fails: `supervisorctl status jide-backend` and `supervisorctl tail jide-backend`, or `tail ~/logs/supervisord.log`.

## Audit log

The backend writes security events (teacher sign-in link requests, logins, failed logins, logouts, rate-limit hits, student code resets, API key creation and revocation) to the table `audit_log`. Only the operator reads it, with SQL; there is no route and no UI. Tokens, codes, keys and link URLs are never stored. Example, failed teacher logins of the last 7 days:

```bash
mysql ${USER}_jide -e "SELECT created_at, ip, detail FROM audit_log WHERE event = 'teacher.login_failed' AND created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY ORDER BY id DESC"
```

The list of events is in `backend/README.md`. The table holds IP addresses, so it is covered by the backup note below; it shrinks by itself after `AUDIT_RETENTION_DAYS`.

## Update

Pull the new commit and run the deploy script(s) again. They replace files in place; to go back, check out the previous commit and deploy again. Migrations only add, so an older backend keeps working against a newer schema (check the migration folder before relying on that).

## Backup

The database contains the hand-ins and the exercise zips, so it is the only thing worth backing up (the code is in git, `.env` is small and can be kept in your password manager):

```bash
ssh <user>@<host> 'mysqldump --single-transaction ${USER}_jide' | gzip > jide-$(date +%F).sql.gz
```

Restore into an empty database with `gunzip -c jide-<date>.sql.gz | mysql ${USER}_jide`. The dump contains student data: keep it private and delete old copies.

## Troubleshooting

- **Browser shows a CORS error:** `ALLOWED_ORIGINS` must contain the origin exactly (scheme and host, no path, no trailing slash). Restart the service afterwards.
- **Health check fails right after a deploy:** the service needs a few seconds to start and run migrations; look at `supervisorctl tail jide-backend`.
- **Backend does not start, log says `Invalid configuration`:** the message names the problem (missing production variables, bad `TRUSTED_PROXY_HOPS`, `AUDIT_RETENTION_DAYS` or `LOGIN_PROVIDERS`). Fix `.env` and restart.
- **Mail does not arrive:** check spam, then the service log for SMTP errors. The mailbox user and `SMTP_FROM` must be the same address.
