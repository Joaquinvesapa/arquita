# Deploy to a DonWeb Cloud Server

Everything runs on **a single server** with Docker Compose (`docker/compose.prod.yml`). The
server builds nothing: GitHub Actions builds the images of each release tag (`release.yml`) and
publishes them to GHCR as `ghcr.io/joaquinvesapa/arquita-<service>:vX.Y.Z`; the server pulls the
version set in `ARQUITA_VERSION` (`docker/prod.env`).

| Service    | What it is                                         | Exposed                           |
| ---------- | -------------------------------------------------- | --------------------------------- |
| `postgres` | Postgres 18: the production DB                     | No: compose internal network only |
| `migrate`  | GHCR image: runs `prisma migrate deploy` and exits | No                                |
| `app`      | GHCR image: Next.js, the system (:3001)            | Only through Caddy                |
| `landing`  | GHCR image: Next.js, public site (:3000)           | Only through Caddy                |
| `worker`   | GHCR image: pg-boss queue and Chromium             | No                                |
| `caddy`    | Reverse proxy with automatic HTTPS (Let's Encrypt) | 80 / 443                          |

`app` and `worker` start only after `migrate` finishes successfully, so every
deploy applies pending migrations before serving traffic.

## 1. Create the server

In DonWeb, create a **Cloud Server** with these settings:

| Setting  | Value                                                                      |
| -------- | -------------------------------------------------------------------------- |
| Image    | **Debian 13 (trixie)**, minimal install (not the marketplace Docker image) |
| vCPU/RAM | **4 vCPU / 4 GB** (at least 2 vCPU / 4 GB: Next.js builds and Chromium)    |
| Storage  | **40 GB**. It can grow later but never shrink, so do not over-buy          |
| Backup   | Daily, since the server holds real client data                             |
| Licenses | None                                                                       |
| SSL      | The free option: Caddy issues Let's Encrypt certificates itself            |
| SSH key  | Add your public key when creating it                                       |

Then:

- **Check the IP location.** DonWeb assigns an IP geolocated in Argentina or
  the US and you cannot choose it. Run `curl -s https://ipinfo.io/<IP>/json`:
  `country` must be `AR`. If it is not, ask DonWeb support to change it.
- **DonWeb firewall** (client area → the server → Firewall): allow only 22/tcp,
  80/tcp, 443/tcp and 443/udp. This firewall sits outside the VM, so unlike
  `ufw` it also covers ports that Docker publishes.

## 2. DNS

Create three **A** records pointing to the server IP:

```
<your-domain>          A   <IP>     → DOMAIN_LANDING
www.<your-domain>      A   <IP>     → redirects to DOMAIN_LANDING
app.<your-domain>      A   <IP>     → DOMAIN_APP
```

`www` can also be a **CNAME** to `<your-domain>`. In panels that ask for a
record name (DonWeb), use `@` for the root domain and only `www` or `app` for
the others: writing the full domain can end up as `app.<your-domain>.<your-domain>`.

Caddy needs DNS to already resolve before it can issue certificates. Check it
against a public resolver before deploying (`dig` comes with the `bind` package
on Arch, `dnsutils` on Debian):

```bash
dig +short <your-domain> @1.1.1.1        # repeat for www. and app.: each must print the server IP
```

Production uses `arquita.com.ar` (landing), `www.arquita.com.ar` (redirect)
and `app.arquita.com.ar` (app), with DNS hosted on DonWeb
(`ns1.donweb.com`, `ns2.donweb.com`).

**No domain yet?** Use [sslip.io](https://sslip.io), which resolves any name
that contains an IP to that IP, with no setup. With dashes instead of dots:

```
DOMAIN_APP=app.<ip-with-dashes>.sslip.io        # e.g. app.203-0-113-7.sslip.io
DOMAIN_LANDING=www.<ip-with-dashes>.sslip.io
```

Caddy gets real certificates for them. **Only for your own tests:** some
resolvers, including Argentine mobile carriers, block `sslip.io`, so other
people get `DNS_PROBE_FINISHED_NXDOMAIN`. Buy the domain before giving the URL
to a client. When you buy the domain, create its A
records, change both variables and `BETTER_AUTH_URL` in `docker/prod.env`, change the
`NEXT_PUBLIC_*` variables of the GitHub environment `production` ([One-time GitHub
setup](#one-time-github-setup)), and cut and deploy a new release. Sessions from the old domain end, so users
log in again.

## 3. Prepare the server (once)

```bash
ssh root@<IP>

# base packages (a minimal Debian may lack sudo, ufw and rsync)
apt update && apt full-upgrade -y
apt install -y sudo ufw rsync curl ca-certificates git unattended-upgrades

# automatic security patches
dpkg-reconfigure -plow unattended-upgrades

# non-root user with docker access
adduser deploy && usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# firewall: only SSH and web (second layer after the DonWeb firewall)
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw enable

# Docker Engine + Compose plugin from Docker's apt repository
# (Docker recommends its get.docker.com script only for dev and test machines)
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$(. /etc/os-release && echo "$VERSION_CODENAME")" > /etc/apt/sources.list.d/docker.sources
cat /etc/apt/sources.list.d/docker.sources   # five lines, Suites: trixie
apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
usermod -aG docker deploy

# Docker log rotation, so container logs cannot fill the disk
echo '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' > /etc/docker/daemon.json
systemctl restart docker

# 2 GB swap, as a cushion for Chromium
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

The commands avoid heredocs (`<<EOF`) on purpose: pasting from a rendered page
often adds leading spaces, the closing `EOF` no longer matches, and the shell
waits forever at `>` (Ctrl+C gets out).

Check the result: `docker run --rm hello-world`, `ufw status` and `free -h`
(a `Swap:` line of about 2 GB).

**Close root and password access.** Keep the root session open. In a **second
terminal**, check that `ssh deploy@<IP>` works, `sudo -v` accepts the `deploy`
password, and `docker ps` runs without `sudo`. Then, back as root:

```bash
printf 'PermitRootLogin no\nPasswordAuthentication no\n' > /etc/ssh/sshd_config.d/00-hardening.conf
sshd -t && systemctl restart ssh
sshd -T | grep -E '^(permitrootlogin|passwordauthentication)'   # both: no
```

The drop-in file wins over `sshd_config` and over any provider drop-in, because
sshd keeps the first value it reads and `00-` sorts first. Open one more new
`ssh deploy@<IP>` session before closing root. From here on, work as `deploy`.
If you get locked out, the DonWeb web console (VNC) still works.

## 4. Code and variables

```bash
sudo mkdir -p /opt/arquita && sudo chown deploy:deploy /opt/arquita
git clone <repo-url> /opt/arquita && cd /opt/arquita
cp docker/prod.env.example docker/prod.env
chmod 600 docker/prod.env
```

Fill in `docker/prod.env`. Each variable is documented in the template, and the
file is in `.gitignore`.

| Variable                                          | Value                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `DOMAIN_APP` / `DOMAIN_LANDING`                   | The domains from step 2                                                        |
| `ACME_EMAIL`                                      | Email for Let's Encrypt                                                        |
| `ARQUITA_VERSION`                                 | The release tag to run, for example `v0.5.0` (every deploy updates it)         |
| `NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_LANDING_URL` | `https://` + each domain (runtime only; images bake in the GitHub variables)   |
| `BETTER_AUTH_URL`                                 | Same as `NEXT_PUBLIC_APP_URL`                                                  |
| `POSTGRES_USER` / `POSTGRES_DB`                   | For example, `arquita`                                                         |
| `POSTGRES_PASSWORD`                               | `openssl rand -hex 32`. Must be URL-safe because it goes inside `DATABASE_URL` |
| `BETTER_AUTH_SECRET`                              | `openssl rand -base64 32`                                                      |
| `CREDENTIALS_ENCRYPTION_KEY`                      | `openssl rand -base64 32`                                                      |
| `WORKER_CONCURRENCY`                              | `1`: one ARCA session at a time (see `arca-automation-research.md`)            |
| `HEADLESS`                                        | `false`: headful Chromium inside Xvfb, without the headless marker             |

> ⚠️ **`CREDENTIALS_ENCRYPTION_KEY` must not be lost or changed lightly.**
> Without that key, all stored claves fiscales (ARCA tax passwords) become
> unreadable. Keep it in a password manager, **separate** from the DB backups.

### One-time GitHub setup

The `release` workflow needs this before the first tag push:

1. **Environment `production`:** repo **Settings → Environments → New environment** →
   `production`.
   - **Deployment branches and tags** → **Selected branches and tags** → **Add deployment branch
     or tag rule** → type **Tag**, pattern `v*`.
   - **Environment variables** (variables, not secrets: they end up in the public bundle):

     | Variable                  | Value                        |
     | ------------------------- | ---------------------------- |
     | `NEXT_PUBLIC_APP_URL`     | `https://app.arquita.com.ar` |
     | `NEXT_PUBLIC_LANDING_URL` | `https://arquita.com.ar`     |

   The image build fails if either is empty. Changing them needs a new release.

2. **Public packages, after the first release push.** GHCR creates the five packages as private.
   For each `<name>` in `app`, `landing`, `worker`, `migrate`, `user-create`, open
   `https://github.com/users/joaquinvesapa/packages/container/arquita-<name>/settings` →
   **Change visibility** → **Public**. Once public, the server pulls without logging in.

## 5. First deploy

Needs a published release ([One-time GitHub setup](#one-time-github-setup)) and
`ARQUITA_VERSION` set to its tag in `docker/prod.env`.

```bash
cd /opt/arquita
git fetch --tags origin && git checkout vX.Y.Z      # same tag as ARQUITA_VERSION
docker compose -f docker/compose.prod.yml --env-file docker/prod.env pull migrate app landing worker
docker compose -f docker/compose.prod.yml --env-file docker/prod.env up -d
docker compose -f docker/compose.prod.yml --env-file docker/prod.env ps
docker compose -f docker/compose.prod.yml --env-file docker/prod.env logs -f migrate app worker caddy
```

Verify:

- `https://<DOMAIN_LANDING>` shows the landing page.
- `https://<DOMAIN_APP>/login` shows the login. There is no public sign-up: the
  first account is created with the `user-create` service (see Operations), and
  then you log in with that username and password.

To avoid repeating the flags:
`alias dc='docker compose -f /opt/arquita/docker/compose.prod.yml --env-file /opt/arquita/docker/prod.env'`.

## 6. Update (every deploy)

The server runs a release tag (`vX.Y.Z`, see
[`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)) whose images the `release` workflow already
published. The checkout is a detached HEAD (`git pull` does not work there), and the checked-out
tag must match `ARQUITA_VERSION`: compose, Caddyfile and scripts come from git, images from GHCR.

```bash
cd /opt/arquita
docker/scripts/backup.sh --predeploy vOLD-to-vX.Y.Z &&       # e.g. v0.4.0-to-v0.5.0
  git fetch --tags origin && git checkout vX.Y.Z &&
  sed -i 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=vX.Y.Z/' docker/prod.env &&
  dc pull migrate app landing worker && dc up -d   # runs migrate, restarts app, landing and worker
dc restart caddy          # only if docker/Caddyfile changed in this release
docker image prune -f     # cleans up old images (a docker command, not a compose one)
```

The chain stops at the first failed step. Pull only the four release images: `postgres:18-alpine`
and `caddy:2` are moving tags, and pulling them would upgrade and restart Postgres and Caddy in the
middle of a deploy.

`up -d` does not restart Caddy when only `docker/Caddyfile` changed: the file is bind-mounted,
so the running container keeps the old version until `dc restart caddy`. Check with
`git diff --stat <old-tag> <new-tag> -- docker/Caddyfile`.

The `NEXT_PUBLIC_*` URLs are baked into the images in GitHub Actions: to change them, change the
environment variables ([One-time GitHub setup](#one-time-github-setup)) and cut a new release.

### Rollback

The same steps with the previous tag. Nothing is built, so it takes seconds:

```bash
git checkout vPREVIOUS &&
  sed -i 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=vPREVIOUS/' docker/prod.env &&
  dc pull migrate app landing worker && dc up -d
```

This only reaches releases published to GHCR, from the first release after v0.4.0. Older tags
have no images: they still need the old flow, building on the server from that tag's compose file
(`git checkout <old-tag> && dc up -d --build`).

Migrations are not reverted. The older code usually runs fine on a schema with extra columns or
tables; restore the pre-deploy dump only if the newer release migrated destructively (dropped or
rewrote data the old code needs). See the [Restore runbook](#restore-runbook).

### One-off: moving from v0.4.0 (images built on the server)

The first deploy with GHCR images, once. `ARQUITA_VERSION` must be in `docker/prod.env` before
any compose command, `backup.sh` included: without it every compose command fails with
`set ARQUITA_VERSION in docker/prod.env`.

```bash
cd /opt/arquita
printf '\nARQUITA_VERSION=v0.4.0\n' >> docker/prod.env   # current release; the sed below moves it
docker/scripts/backup.sh --predeploy v0.4.0-to-vX.Y.Z &&
  git fetch --tags origin && git checkout vX.Y.Z &&
  sed -i 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=vX.Y.Z/' docker/prod.env &&
  dc pull migrate app landing worker && dc up -d
# old local builds; any that never existed are skipped
docker image rm arquita-app arquita-landing arquita-worker arquita-migrate arquita-user-create 2>/dev/null || true
docker image prune -f
```

## 7. Backups

The database is dumped locally every night and before every deploy. With `docker/backup.env`
present, each dump is also copied off-site, encrypted by [restic](https://restic.net) into a
Cloudflare R2 bucket; the daily run also backs up the `worker_storage` and `caddy_data` volumes.
A weekly restore drill proves the off-site copy can be restored, and healthchecks.io emails you
when a run fails or does not happen.

| Command                                                 | What it does                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `docker/scripts/backup.sh`                              | Daily: `backups/arquita-<YYYYmmdd-HHMMSS>.sql.gz`, then off-site copy and prune  |
| `docker/scripts/backup.sh --predeploy v0.3.0-to-v0.4.0` | Pre-deploy: `backups/arquita-predeploy-<stamp>-<label>.sql.gz`, then off-site    |
| `docker/scripts/restore-drill.sh`                       | Weekly: restores the latest off-site daily dump into a scratch DB, then drops it |
| `docker/scripts/restore.sh backups/<file>`              | Manual restore (see [Restore runbook](#restore-runbook))                         |

Run `backup.sh --predeploy <label>` before every deploy (the automatic deploy workflow, still to
be built, will call it). The label must match
`^[A-Za-z0-9._-]+$`; any other argument exits 2 with a `Usage:` line. A dump that is not valid
gzip or has no `_prisma_migrations` data fails the run and leaves no file and no snapshot.
Without `docker/backup.env` the run stays local only, warns `Off-site copy disabled: ...` and
exits 0. If the off-site copy fails, the run exits 1 and keeps the local dump. Runs are
serialized with a lock (cron vs deploy); a run that waits more than 600 s exits 1 with
`Another backup is running`.

**Retention:**

| Copy                                            | Kept                                            |
| ----------------------------------------------- | ----------------------------------------------- |
| Local daily dumps                               | 14 days                                         |
| Local pre-deploy dumps                          | Last 10, regardless of age                      |
| Off-site daily DB snapshots                     | 7 daily, 4 weekly, 6 monthly                    |
| Off-site pre-deploy DB snapshots                | Last 10                                         |
| Off-site files (`worker_storage`, `caddy_data`) | 7 daily, 4 weekly, 6 monthly (same as DB daily) |

Knobs (environment variables, rarely needed): `BACKUP_DIR` (default `backups/`),
`RETENTION_DAYS` (14), `PREDEPLOY_KEEP` (10, local and off-site), `COMPOSE_ENV_FILE`
(`docker/prod.env`), `BACKUP_ENV_FILE` (`docker/backup.env`), `BACKUP_LOCK_TIMEOUT` (600).

### Off-site setup: Cloudflare R2 (once)

restic runs as the compose `restic` service (profile `backup`), so nothing is installed on the
host. Commands use the `dc` alias from [First deploy](#5-first-deploy).

1. **Cloudflare account and R2.**
   - Create an account at [dash.cloudflare.com](https://dash.cloudflare.com).
   - Add a payment method: R2 cannot be enabled without one, even on the free tier (10 GB-month
     of storage, no egress fees).
   - Enable R2: **Storage & databases → R2 → Overview**.
2. **Bucket.** R2 → **Create bucket**:
   - Name `arquita-backups`, location **Automatic**.
   - Storage class **Standard** (the free tier only covers Standard).
   - Public access stays **off**.
3. **API token.** R2 → Overview → **Manage API tokens** → **Create Account API token**:
   - Permission **Object Read & Write**.
   - Apply to **specific bucket** `arquita-backups` only.
   - TTL **Forever**.
   - Copy the **Access Key ID**, the **Secret Access Key** and the S3 endpoint
     `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`. They are shown once; the secret cannot be
     viewed again.
4. **restic password.** Generate it with `openssl rand -base64 32` and store it in the password
   manager next to `CREDENTIALS_ENCRYPTION_KEY`, as a **separate** entry. Losing it makes every
   off-site backup unreadable.
5. **`docker/backup.env` on the server.** Create it, then fill it with an editor (`nano`); never
   paste secrets on the command line or in chat:

   ```bash
   cd /opt/arquita
   cp docker/backup.env.example docker/backup.env && chmod 600 docker/backup.env
   nano docker/backup.env
   ```

   | Key                     | Value                                                                     |
   | ----------------------- | ------------------------------------------------------------------------- |
   | `RESTIC_REPOSITORY`     | `s3:https://<ACCOUNT_ID>.r2.cloudflarestorage.com/arquita-backups`        |
   | `RESTIC_PASSWORD`       | The password from step 4                                                  |
   | `AWS_ACCESS_KEY_ID`     | Access Key ID from step 3                                                 |
   | `AWS_SECRET_ACCESS_KEY` | Secret Access Key from step 3                                             |
   | `AWS_DEFAULT_REGION`    | `auto`                                                                    |
   | `HC_BACKUP_URL`         | Ping URL of the `arquita backup` check ([alerts](#alerts-healthchecksio)) |
   | `HC_DRILL_URL`          | Ping URL of the `arquita restore drill` check                             |

6. **Initialize the repository and take the first backup:**

   ```bash
   dc run --rm restic init          # once
   docker/scripts/backup.sh         # first backup: local dump + off-site
   dc run --rm restic snapshots     # lists the db and files snapshots
   ```

### Alerts: healthchecks.io

Create a free account at [healthchecks.io](https://healthchecks.io) with two checks and email
alerts, then paste each ping URL into `docker/backup.env`:

| Check                   | Period | Grace   | Goes in         |
| ----------------------- | ------ | ------- | --------------- |
| `arquita backup`        | 1 day  | 2 hours | `HC_BACKUP_URL` |
| `arquita restore drill` | 7 days | 1 day   | `HC_DRILL_URL`  |

The scripts ping start, success and `/fail`. Both URLs are optional: an empty one sends no ping,
and a failed ping only warns. Pre-deploy runs never ping.

### Cron

As `deploy` (`crontab -e`):

```
15 3 * * * /opt/arquita/docker/scripts/backup.sh >> /opt/arquita/backup.log 2>&1
30 4 * * 0 /opt/arquita/docker/scripts/restore-drill.sh >> /opt/arquita/backup.log 2>&1
```

### Restore runbook

Restoring is **manual on purpose**: it loses every write made since the backup was taken.

**Restore or fix forward?** Prisma 7 has no down migrations. A release with only a code bug: roll
the app back ([Rollback](#rollback)) or fix forward. A migration that
broke the schema: prefer a new migration that fixes it. Restore a dump only when data was lost or
corrupted, or the schema cannot be repaired by a new migration; use that release's pre-deploy dump.

**From a local dump:**

```bash
ls -lt backups/                                # pick the file (arquita-predeploy-* before a deploy)
docker/scripts/restore.sh backups/<file>       # asks for confirmation; restores into a temporary DB and only then replaces the current one
```

**From off-site** (the local dumps are gone):

```bash
dc run --rm restic snapshots --tag db           # find the snapshot id (tags db + daily|predeploy)
dc run --rm -T restic dump --host arquita --tag db <snapshot-id|latest> /arquita.sql | gzip > backups/<name>.sql.gz
docker/scripts/restore.sh backups/<name>.sql.gz
```

Keep `--tag db`: without it, `latest` is the newest snapshot of any kind, usually the `files` one,
and the dump comes out empty. `restore.sh` refuses a dump with no `_prisma_migrations` data, so an
empty file never replaces the live database.

**Files volume** (`worker_storage`; same pattern for `caddy_data`), with app and worker stopped:

```bash
dc stop app worker
dc run --rm -T -v arquita_worker_storage:/restore restic restore latest:/data/worker_storage --host arquita --tag files --target /restore
dc start app worker
```

### Known limits

- The server holds R2 credentials that can delete: a compromised server can erase the off-site
  copies. Later mitigation: R2 bucket lock or an append-only setup.
- Off-site data leaves Argentina (Ley 25.326), but restic encrypts it on the server before upload.
- DonWeb daily backups and snapshots remain the extra layer.

Files downloaded by bulk operations live in the `worker_storage` volume. The worker
writes them; the app mounts the same volume read-only (`STORAGE_DIR=/data/storage`) to
serve downloads (use an absolute path; a relative one is read relative to the worker's folder).

### Stored files: retention and cleanup

**The `worker_storage` volume is not part of the database dumps**, but the daily off-site run
backs it up (with `caddy_data`) to R2, so the files survive losing the VPS. Everything
stored can be downloaded again from ARCA, which is why files are not kept forever.

Each operation declares how long it keeps every kind of file it saves
(`retention` in `packages/arca/src/operation.ts`, rules in `packages/arca/src/retention.ts`).
The worker fixes the deletion date (`artifact.deleteAfter`) when it saves the file:

| Files                                       | Kept until                                          |
| ------------------------------------------- | --------------------------------------------------- |
| Constancia de inscripción PDFs (both kinds) | 90 days after the vencimiento (end of the vigencia) |
| Same, when ARCA showed no vigencia          | 120 days after it was saved                         |
| Mis Comprobantes Excel and CSV              | 6 months (183 days) after it was downloaded         |
| Datos registrales PDFs                      | 183 days after it was downloaded                    |
| CCMA Excel and PDF                          | 183 days after it was downloaded                    |

A new operation or document type joins the cleanup by declaring its retention; saving a kind
without one fails the job (there is no "keep forever"). Files saved before this existed got their
date from the same rules when the `artifact_retention` migration ran.

A worker task scheduled with pg-boss runs **every day at 03:00 (Buenos Aires time)**. In batches,
for each artifact past its `deleteAfter` it deletes the file (a missing file is fine), then the
row, and marks the job's `filesDeletedAt` once it has no file left. A stored path that resolves
outside `STORAGE_DIR` is skipped and never touched. The log line is counts only:
`cleanup: deleted=<n> skipped=<n> failed=<n>`; a non-zero `skipped` or `failed` needs a look.

After the cleanup the gestión keeps its jobs and statuses and shows «Archivos eliminados» with no
downloads (and no ZIP when nothing is left); a constancia keeps its vigencia and verificador in
the client view, and the accountant can ask for a new one.

## 8. Operations

| Task               | Command                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| Check status       | `dc ps`                                                                                                  |
| Logs               | `dc logs -f --tail=200 <service>`                                                                        |
| SQL console        | `dc exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`                                    |
| One-off dump       | `docker/scripts/backup.sh` (also copies off-site), `scp` to download                                     |
| Restart the worker | `dc restart worker`                                                                                      |
| Create an account  | `dc run --rm user-create --username <username> [--name "<name>"]` (pulls the image of `ARQUITA_VERSION`) |
| Scale parallelism  | Raise `WORKER_CONCURRENCY` in `prod.env` and run `dc up -d worker`                                       |

### Resource usage

DonWeb bills a fixed monthly price (only transfer above 1 TB/month costs
extra), so watching resources is about not running out of RAM or disk, not
about the bill. With Chromium, RAM runs out first.

| Where               | What it shows                                                                   |
| ------------------- | ------------------------------------------------------------------------------- |
| DonWeb client area  | My Services → Cloud & IaaS → Manage → **Statistics**: CPU, RAM, traffic, disk   |
| `docker stats`      | CPU and RAM per container (the worker is the one to watch)                      |
| `free -h` / `df -h` | Server RAM and swap / disk                                                      |
| `docker system df`  | Space used by images, build cache and volumes (`docker builder prune` frees it) |

The DonWeb statistics have no alerts. If they show RAM or CPU constantly near
the limit, scale the server in the client area: CPU and RAM can go up or down
(about 5 minutes of downtime), disk can only grow. Alerts are Stage 6 of
[`infra-roadmap.md`](infra-roadmap.md).

## From local to production, in short

1. Locally: `pnpm db:up`, then `pnpm db:migrate --name <change>`. This creates the migration in `packages/db/prisma/migrations`, which is committed.
2. Merge to `development`, release it to `main` with a `vX.Y.Z` tag ([`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)); the tag push publishes the images to GHCR. Deploy that tag on the server (step 6).
3. The `migrate` service applies that migration to the production DB before starting `app` and `worker`.
