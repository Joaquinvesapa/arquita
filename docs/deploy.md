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

Packages pushed from this public repo are public: the server pulls without logging in. If a pull
is denied, check the package at
`https://github.com/users/joaquinvesapa/packages/container/arquita-<name>/settings`.

Automatic deploy needs more setup: [One-time setup for automatic deploy](#one-time-setup-for-automatic-deploy).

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

**Push the release tag** ([`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)): the `release`
workflow publishes the images and deploys them ([Automatic deploy](#automatic-deploy)). Watch the
run with `gh run watch`.

The manual equivalent, on the server (same script, same checks, same backup):

```bash
cd /opt/arquita
docker/scripts/deploy.sh vX.Y.Z
```

The server runs a release tag as a detached HEAD (`git pull` does not work there), and the
checked-out tag matches `ARQUITA_VERSION` in `docker/prod.env`: compose, Caddyfile and scripts
come from git, images from GHCR. `deploy.sh` keeps both in sync; never change one by hand.

The `NEXT_PUBLIC_*` URLs are baked into the images in GitHub Actions: to change them, change the
environment variables ([One-time GitHub setup](#one-time-github-setup)) and cut a new release.

### Automatic deploy

Release procedure (issue, PR, tag, watching the run): [`docs/releasing.md`](releasing.md).

When `AUTO_DEPLOY` is `true`, a pushed `vX.Y.Z` tag runs, in order:

1. `tag`: the tag is `vX.Y.Z` and its commit is on `main`.
2. `publish`: the five images are built and pushed to GHCR.
3. `deploy` (environment `production`, one at a time: concurrency `deploy-production`): the runner connects over SSH as `deploy` with the dedicated key and a pinned host
   key, and sends `deploy vX.Y.Z`. The key can only run `docker/scripts/deploy-ssh.sh`, which runs
   `docker/scripts/deploy.sh vX.Y.Z` on the server.

A running deploy is never cancelled. If two tags are pushed while one deploys, only the newest
waiting one runs after it (GitHub keeps one pending job per concurrency group).

The deploy runs detached on the server: cancelling the Actions run, a timeout or a dropped
connection does not stop it. The run streams the log; read `/opt/arquita/deploy.log` for the
outcome.

`deploy.sh` then:

| Step | What it does                                                                                                                    | Changes anything |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1    | Takes the lock `/opt/arquita/.deploy.lock` (`Another deploy is running (lock ...)` if held)                                     | no               |
| 2    | Reads the current version from `ARQUITA_VERSION` in `docker/prod.env`                                                           | no               |
| 3    | `git fetch --tags --force origin`; the tag must exist, be on `origin/main` and contain `docker/scripts/deploy.sh`               | no               |
| 4    | Preflight: free disk ≥ 3 GB; every key of the tag's `docker/prod.env.example` is in `prod.env`                                  | no               |
| 5    | Compares migrations; refuses a version that lacks migrations the current one has                                                | no               |
| 6    | Pulls `migrate app landing worker` for the tag                                                                                  | no               |
| 7    | Waits for running operation jobs (up to 15 min, then continues: the worker requeues them)                                       | no               |
| 8    | `docker/scripts/backup.sh --predeploy vOLD-to-vX.Y.Z`                                                                           | no               |
| 9    | Checks out the tag, sets `ARQUITA_VERSION`, `up -d`; restarts Caddy only if `docker/Caddyfile` changed                          | yes              |
| 10   | Checks: app and landing healthy, worker stable, migrate exited 0, public URLs answer                                            | no               |
| 11   | On failure: rolls back to the previous version and checks again, unless `up -d` already ran a release with new migrations       | yes              |
| 12   | On success: records the version, removes images not among the last 3 deployed versions (the previous version's are always kept) | yes              |

Any failure up to step 8 stops with nothing changed.

| Exit | Meaning                                                                                    |
| ---- | ------------------------------------------------------------------------------------------ |
| `0`  | Deployed (`Deployed vX (previous vY)`)                                                     |
| `1`  | Failed: nothing changed, or failed without a working rollback (read the message)           |
| `2`  | Usage error, or the SSH command was rejected (`Rejected command.`)                         |
| `3`  | Checks failed and production was rolled back to the previous version (`Rolled back to vY`) |

Logs: the Actions run streams the output; the server keeps it in `/opt/arquita/deploy.log`.
Deployed versions, one `<UTC timestamp> <tag>` per line: `/opt/arquita/.deploy-history`.

### One-time setup for automatic deploy

Once, by the maintainer. Steps 1-4 on the laptop unless they say "on the server".

1. **Dedicated key** (never reuse a personal key):

   ```bash
   ssh-keygen -t ed25519 -N '' -C github-actions-deploy -f ~/.ssh/arquita_deploy
   echo "restrict,command=\"/opt/arquita/docker/scripts/deploy-ssh.sh\" $(cat ~/.ssh/arquita_deploy.pub)"
   ```

   On the server, append the printed line (the public key only, never the private key) to
   `/home/deploy/.ssh/authorized_keys`. It must look like:

   ```text
   restrict,command="/opt/arquita/docker/scripts/deploy-ssh.sh" ssh-ed25519 <key> github-actions-deploy
   ```

2. **Pin the host key.** On the server:

   ```bash
   ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
   ```

   On the laptop:

   ```bash
   ssh-keyscan -t ed25519 149.50.155.238 > /tmp/arquita_known_hosts && ssh-keygen -lf /tmp/arquita_known_hosts
   ```

   The two `SHA256:` fingerprints must match. If they do not, stop: do not upload the file.

3. **Environment `production`** secrets and variables:

   ```bash
   gh secret set DEPLOY_SSH_KEY --env production < ~/.ssh/arquita_deploy
   gh secret set DEPLOY_KNOWN_HOSTS --env production < /tmp/arquita_known_hosts
   gh variable set DEPLOY_HOST --env production --body 149.50.155.238
   gh variable set DEPLOY_USER --env production --body deploy
   ```

4. **Test the forced command:**

   ```bash
   ssh -i ~/.ssh/arquita_deploy deploy@149.50.155.238 ls   # → Rejected command.
   ```

5. **Tag ruleset**, so only the maintainer can create release tags: **Settings → Rules →
   Rulesets → New ruleset → New tag ruleset**:

   | Field       | Value                                                    |
   | ----------- | -------------------------------------------------------- |
   | Name        | `release tags`                                           |
   | Enforcement | Active                                                   |
   | Bypass list | Repository admin                                         |
   | Target      | Include by pattern `v*`                                  |
   | Rules       | Restrict creations, Restrict updates, Restrict deletions |

6. **Bootstrap.** The first release that contains `deploy.sh` is deployed by hand on the server
   (the scripts are not there yet):

   ```bash
   cd /opt/arquita
   git fetch --tags origin && git checkout vX.Y.Z && docker/scripts/deploy.sh vX.Y.Z
   ```

   If it stops in preflight, the checkout is on the new tag while the old version keeps running:
   `git checkout vOLD` to return the files.

   Then turn automatic deploy on (repository variable, not environment: the job's `if` only sees
   repository variables):

   ```bash
   gh variable set AUTO_DEPLOY --body true
   ```

**Kill switch:** `gh variable set AUTO_DEPLOY --body false` (anything but `true`). Tags still
publish images; nothing deploys until it is `true` again.

### Rollback

Deploy the previous release again. Nothing is built, so it takes about a minute.

From GitHub Actions (needs `AUTO_DEPLOY=true`):

```bash
gh workflow run release.yml --ref vPREVIOUS
```

On the server:

```bash
cd /opt/arquita
docker/scripts/deploy.sh vPREVIOUS
```

Both only work for releases from the first one with automatic deploy on: they need
`workflow_dispatch` and the deploy scripts inside the tag. `deploy.sh` refuses an older tag with
`vX predates automatic deploy: deploy it by hand (docs/deploy.md#rollback)`.

If the current release added migrations, `deploy.sh` refuses (`vPREVIOUS lacks migrations that
vX has: <names>`). Force it only when expand/contract makes it safe (the older code works on the
newer schema, usually with extra columns or tables):

```bash
gh workflow run release.yml --ref vPREVIOUS -f across_migrations=true
docker/scripts/deploy.sh vPREVIOUS --across-migrations       # or, on the server
```

> ⚠️ `--across-migrations` does not revert the database. If the newer release migrated
> destructively (dropped or rewrote data the old code needs), restore the pre-deploy dump
> instead: [Restore runbook](#restore-runbook).

A failed automatic deploy without new migrations already rolled back by itself (exit `3`). With
new migrations it stops (`Checks failed and vX applied new migrations: not rolling back
automatically (docs/deploy.md#rollback)`): decide between fixing forward with a new release, the
forced rollback above, or the restore runbook.

**Tags older than automatic deploy (v0.5.0 and before)** are rolled back by hand on the server:

```bash
cd /opt/arquita
docker/scripts/backup.sh --predeploy vCURRENT-to-vOLD &&
  git checkout vOLD &&
  sed -i 's/^ARQUITA_VERSION=.*/ARQUITA_VERSION=vOLD/' docker/prod.env &&
  dc pull migrate app landing worker && dc up -d
```

v0.4.0 and older have no images in GHCR: build on the server from that tag
(`git checkout <old-tag> && dc up -d --build`). Such a tag has no deploy scripts, so the forced
command stops working: deploy the next release by hand, as in
[Bootstrap](#one-time-setup-for-automatic-deploy) (step 6). An automatic rollback to one of these
versions prints `Note: vY predates automatic deploy; deploy the next release by hand.`

### Troubleshooting

`deploy.sh` messages are exact; `vX` is the target, `vY` the previous version.

| Message                                                                                                                               | Exit | Cause and fix                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Job `deploy` skipped                                                                                                                  | -    | `AUTO_DEPLOY` is not `true`, or `tag`/`publish` failed                                                        |
| `DEPLOY_... is empty: set it in the production environment.`                                                                          | 1    | Set it ([setup](#one-time-setup-for-automatic-deploy))                                                        |
| `Host key verification failed`                                                                                                        | 255  | Host key changed or `DEPLOY_KNOWN_HOSTS` is wrong: repeat setup step 2                                        |
| `Permission denied (publickey)`                                                                                                       | 255  | `authorized_keys` line missing or `DEPLOY_SSH_KEY` is not its private key                                     |
| `Rejected command.`                                                                                                                   | 2    | The SSH command was not `deploy vX.Y.Z [--across-migrations]`                                                 |
| `Usage: deploy.sh vX.Y.Z [--across-migrations]`                                                                                       | 2    | Wrong arguments to `deploy.sh`                                                                                |
| `Another deploy is running (lock ...)`                                                                                                | 1    | Wait for it; follow `/opt/arquita/deploy.log`                                                                 |
| `docker/prod.env not found`                                                                                                           | 1    | Run from `/opt/arquita` with `docker/prod.env` in place                                                       |
| `ARQUITA_VERSION is not set in ...`                                                                                                   | 1    | Add `ARQUITA_VERSION=<running tag>` to `docker/prod.env`                                                      |
| `git fetch from origin failed`                                                                                                        | 1    | Network or GitHub down on the server; retry                                                                   |
| `Tag vX not found on origin`                                                                                                          | 1    | Push the tag                                                                                                  |
| `Tag vX is not on origin/main`                                                                                                        | 1    | Tag only merge commits of `main`                                                                              |
| `Previous version vY (ARQUITA_VERSION in docker/prod.env) is not a tag on origin`                                                     | 1    | `ARQUITA_VERSION` in `docker/prod.env` is wrong: set the tag that is running                                  |
| `vX predates automatic deploy: deploy it by hand (docs/deploy.md#rollback)`                                                           | 1    | See [Rollback](#rollback), older tags                                                                         |
| `Not enough disk space: ...`                                                                                                          | 1    | Free disk (`docker system df`, old backups, old images)                                                       |
| `Missing keys in docker/prod.env (from vX docker/prod.env.example): A B`                                                              | 1    | Add those keys to `docker/prod.env`, then deploy again                                                        |
| `vX lacks migrations that vY has: <names>`                                                                                            | 1    | Use `--across-migrations` only if expand/contract makes it safe; else [restore](#restore-runbook)             |
| `Images for vX are not published`                                                                                                     | 1    | Wait for `publish` or rerun it                                                                                |
| `Warning: vX lacks migrations that vY has: <names>; continuing (--across-migrations)`                                                 | -    | Info: you forced a downgrade across migrations                                                                |
| `Warning: could not count running operation jobs; continuing`                                                                         | -    | Info: the database did not answer the count; the backup that follows checks it                                |
| `Waiting for N running operation job(s)...`                                                                                           | -    | Info: waits up to 15 min                                                                                      |
| `Warning: N operation job(s) still running after S s; continuing`                                                                     | -    | Info: the worker's shutdown requeues them                                                                     |
| `Pre-deploy backup failed: nothing was changed`                                                                                       | 1    | Fix the backup ([Backups](#7-backups)) and deploy again                                                       |
| `Switching to vX failed: <step>` (`git checkout`, `setting ARQUITA_VERSION in docker/prod.env`, `docker compose up`, `caddy restart`) | -    | The rollback rule applies (next rows)                                                                         |
| `Check failed: app is <status> after 240 s` (also `landing`)                                                                          | -    | The container did not become healthy: `dc logs app`; the rollback rule applies                                |
| `Check failed: worker not stable over 20 s (...)` / `Check failed: worker container not found`                                        | -    | The worker crashed or restarts: `dc logs worker`; the rollback rule applies                                   |
| `Check failed: migrate is '<state>', expected 'exited 0'`                                                                             | -    | A migration failed: `dc logs migrate`; see [Rollback](#rollback)                                              |
| `Check failed: <url> answered '<code>'`                                                                                               | -    | A public URL failed; the rollback rule applies                                                                |
| `Deploy of vX failed: rolling back to vY`                                                                                             | -    | Automatic rollback started                                                                                    |
| `Rolled back to vY`                                                                                                                   | 3    | vX failed its checks; production runs vY. Read `/opt/arquita/deploy.log`                                      |
| `Rollback to vY also failed`                                                                                                          | 1    | Production is down: `dc ps`, `dc logs`, then [Rollback](#rollback) or the [Restore runbook](#restore-runbook) |
| `Checks failed and vX applied new migrations: not rolling back automatically (docs/deploy.md#rollback)`                               | 1    | See [Rollback](#rollback)                                                                                     |
| `Checks failed for vX, which was already the running version: nothing to roll back to`                                                | 1    | Redeploy of the same version failed: `dc ps`, `dc logs`                                                       |
| `Note: vY predates automatic deploy; deploy the next release by hand.`                                                                | -    | After rolling back to an old tag: bootstrap the next release                                                  |
| `Warning: could not remove image <ref>`                                                                                               | -    | Info: remove it by hand with `docker image rm`                                                                |
| `Deployed vX (previous vY)`                                                                                                           | 0    | Done                                                                                                          |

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

`docker/scripts/deploy.sh` runs `backup.sh --predeploy <label>` before every deploy. The label must match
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
2. Merge to `development`, release it to `main` with a `vX.Y.Z` tag ([`CONTRIBUTING.md`](../CONTRIBUTING.md#releases)); the tag push publishes the images to GHCR and deploys them (step 6).
3. The `migrate` service applies that migration to the production DB before starting `app` and `worker`.
