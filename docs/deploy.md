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

- In DonWeb, create a **Cloud Server** with **Ubuntu 24.04 LTS**, at least **2
  vCPU and 4 GB of RAM** (Chromium uses a lot of memory), and 40 GB of disk or
  more.
- Add your public SSH key when creating it.
- Note the public IP.

## 2. DNS

Create two **A** records pointing to the server IP:

```
app.<your-domain>      A   <IP>     → DOMAIN_APP
www.<your-domain>      A   <IP>     → DOMAIN_LANDING (or the root domain)
```

Caddy needs DNS to already resolve before it can issue certificates.

## 3. Prepare the server (once)

```bash
ssh root@<IP>

# non-root user with docker access
adduser deploy && usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# firewall: only SSH and web
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw enable

# Docker (official script) + Compose plugin
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

# 2 GB swap, as a cushion for Chromium
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Then, in `/etc/ssh/sshd_config`, set `PermitRootLogin no` and
`PasswordAuthentication no`, and restart with `systemctl restart ssh`. From here
on, work as `deploy`.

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

```bash
cd /opt/gestion-arca
git pull
dc up -d --build          # rebuilds, runs migrate, and restarts app, landing and worker
dc image prune -f         # cleans up old images
```

`NEXT_PUBLIC_*` values are baked in when the image is built: if they change,
`--build` is required. **Rollback:** `git checkout <previous-commit> && dc up -d --build`.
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

## From local to production, in short

1. Locally: `pnpm db:up`, then `pnpm db:migrate --name <change>`. This creates the migration in `packages/db/prisma/migrations`, which is committed.
2. Push and, on the server, `git pull && dc up -d --build`.
3. The `migrate` service applies that migration to the production DB before starting `app` and `worker`.
