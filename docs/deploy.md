# Deploy to a DonWeb Cloud Server

Everything runs on **a single server** with Docker Compose (`docker/compose.prod.yml`):

| Service    | What it is                                         | Exposed                           |
| ---------- | -------------------------------------------------- | --------------------------------- |
| `postgres` | Postgres 18: the production DB                     | No: compose internal network only |
| `migrate`  | Runs `prisma migrate deploy` once and exits        | No                                |
| `app`      | Next.js, the system (:3001)                        | Only through Caddy                |
| `landing`  | Next.js, public site (:3000)                       | Only through Caddy                |
| `worker`   | pg-boss queue and headless Chromium                | No                                |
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
records, change both variables (and the `NEXT_PUBLIC_*` / `BETTER_AUTH_URL`
URLs), and redeploy with `--build`. Sessions from the old domain end, so users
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
sudo mkdir -p /opt/gestion-arca && sudo chown deploy:deploy /opt/gestion-arca
git clone <repo-url> /opt/gestion-arca && cd /opt/gestion-arca
cp docker/prod.env.example docker/prod.env
chmod 600 docker/prod.env
```

Fill in `docker/prod.env`. Each variable is documented in the template, and the
file is in `.gitignore`.

| Variable                                          | Value                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `DOMAIN_APP` / `DOMAIN_LANDING`                   | The domains from step 2                                                        |
| `ACME_EMAIL`                                      | Email for Let's Encrypt                                                        |
| `NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_LANDING_URL` | `https://` + each domain                                                       |
| `BETTER_AUTH_URL`                                 | Same as `NEXT_PUBLIC_APP_URL`                                                  |
| `POSTGRES_USER` / `POSTGRES_DB`                   | For example, `gestion_arca`                                                    |
| `POSTGRES_PASSWORD`                               | `openssl rand -hex 32`. Must be URL-safe because it goes inside `DATABASE_URL` |
| `BETTER_AUTH_SECRET`                              | `openssl rand -base64 32`                                                      |
| `CREDENTIALS_ENCRYPTION_KEY`                      | `openssl rand -base64 32`                                                      |
| `WORKER_CONCURRENCY`                              | `1`: one ARCA session at a time (see `arca-automation-research.md`)            |
| `HEADLESS`                                        | `false`: headful Chromium inside Xvfb, without the headless marker             |

> ⚠️ **`CREDENTIALS_ENCRYPTION_KEY` must not be lost or changed lightly.**
> Without that key, all stored claves fiscales (ARCA tax passwords) become
> unreadable. Keep it in a password manager, **separate** from the DB backups.

## 5. First deploy

```bash
cd /opt/gestion-arca
docker compose -f docker/compose.prod.yml --env-file docker/prod.env up -d --build
docker compose -f docker/compose.prod.yml --env-file docker/prod.env ps
docker compose -f docker/compose.prod.yml --env-file docker/prod.env logs -f migrate app worker caddy
```

Verify:

- `https://<DOMAIN_LANDING>` shows the landing page.
- `https://<DOMAIN_APP>/login` shows the login. There is no public sign-up: the
  first account is created with the `user-create` service (see Operations), and
  then you log in with that username and password.

To avoid repeating the flags:
`alias dc='docker compose -f /opt/gestion-arca/docker/compose.prod.yml --env-file /opt/gestion-arca/docker/prod.env'`.

## 6. Update (every deploy)

The server runs a release tag (`vX.Y.Z`, see
[`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)), checked out as a detached
HEAD, so update by checking out the new tag (`git pull` does not work there):

```bash
cd /opt/gestion-arca
git fetch --tags origin
git checkout vX.Y.Z       # the release to deploy
dc up -d --build          # rebuilds, runs migrate, and restarts app, landing and worker
dc restart caddy          # only if docker/Caddyfile changed in this release
docker image prune -f     # cleans up old images (a docker command, not a compose one)
```

`up -d --build` does not restart Caddy when only `docker/Caddyfile` changed:
the file is bind-mounted, so the running container keeps the old version until
`dc restart caddy`. Check with `git diff --stat <old-tag> <new-tag> -- docker/Caddyfile`.

`NEXT_PUBLIC_*` values are baked in when the image is built: if they change,
`--build` is required. **Rollback:** `git checkout <previous-tag> && dc up -d --build`.
Migrations are not reverted automatically, so a destructive schema change
needs a backup first.

## 7. Backups

```bash
docker/scripts/backup.sh                      # gzip dump in ./backups, 14-day retention
docker/scripts/restore.sh backups/<file>      # asks for confirmation; restores into a temporary DB and only then replaces the current one
```

Daily cron as `deploy` (`crontab -e`):

```
15 3 * * * /opt/gestion-arca/docker/scripts/backup.sh >> /opt/gestion-arca/backup.log 2>&1
```

Copy `./backups` **off the server** (for example, with `rsync` to another
machine or to S3-compatible storage). A backup that lives on the same VPS does
not help if the VPS is lost.

Files downloaded by bulk operations live in the `worker_storage` volume. The worker
writes them; the app mounts the same volume read-only (`STORAGE_DIR=/data/storage`) to
serve downloads (use an absolute path; a relative one is read relative to the worker's folder).

### Stored files: retention and cleanup

**The `worker_storage` volume is not part of the database backups** (`backup.sh` dumps only
Postgres). If the files must survive losing the VPS, back the volume up separately. Everything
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

| Task               | Command                                                               |
| ------------------ | --------------------------------------------------------------------- |
| Check status       | `dc ps`                                                               |
| Logs               | `dc logs -f --tail=200 <service>`                                     |
| SQL console        | `dc exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'` |
| One-off dump       | `docker/scripts/backup.sh`, then download it with `scp`               |
| Restart the worker | `dc restart worker`                                                   |
| Create an account  | `dc run --rm user-create --username <username> [--name "<name>"]`     |
| Scale parallelism  | Raise `WORKER_CONCURRENCY` in `prod.env` and run `dc up -d worker`    |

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
2. Merge to `development`, release it to `main` with a `vX.Y.Z` tag ([`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)), and deploy that tag on the server (step 6).
3. The `migrate` service applies that migration to the production DB before starting `app` and `worker`.
