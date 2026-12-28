# Infrastructure roadmap

Staged plan to take the project to production on a **DonWeb Cloud Server**. Each
stage leaves something working. The step-by-step operational guide is in
[`deploy.md`](deploy.md); this document says what to do, in what order, and why.

## Why DonWeb

Chosen in December 2026, over Railway and Vercel.

- **Vercel is ruled out.** The worker is an always-running process (pg-boss plus
  headless Chromium), and Vercel only runs serverless functions.
- **Railway** solved environments, backups, and automatic deploys, but it bills
  by usage in dollars, has no South American region, and left two open
  questions: whether ARCA restricts foreign datacenter IPs, and what Law 25.326
  implies for storing claves fiscales (ARCA tax passwords) outside the country.
- **DonWeb** is cheaper, bills in pesos, has an Argentine IP, and is a good way
  to learn infrastructure, security, and server administration. The trade-off is
  that maintenance is on us.

## Current setup

Decided in December 2026, with one client:

- **One production server, no staging yet.** 4 vCPU, 4 GB RAM, 40 GB disk,
  **Debian 13**. The IP is geolocated in Argentina (DonWeb does not let you
  choose; `deploy.md` step 1 shows how to check it).
- **Debian 13 over Ubuntu:** everything runs in Docker, so the host OS matters
  little; Debian uses less RAM at idle (no snap) and changes little between
  updates.
- **Domain `arquita.com.ar`** (December 2026), DNS hosted on DonWeb: the
  landing on `arquita.com.ar` (`www` redirects to it) and the app on
  `app.arquita.com.ar`. The `sslip.io` hostnames were only for testing
  (`deploy.md` step 2).
- **Local testing uses test data entered by hand.** The local database starts empty: there is no
  seed script. Production data never leaves the server: its database holds the clients' claves fiscales.

## Stage 0: Foundations (local, no cost)

- [ ] SSH: public and private keys, `~/.ssh/config`.
- [ ] DNS: A records, TTL, propagation.
- [ ] Basic Linux: users, permissions, `systemctl`, `journalctl`, `df -h`,
      `free -h`, `htop`.
- [ ] Bring up `docker/compose.prod.yml` locally to practice.

## Stage 1: Secure server

Steps 1 to 3 of [`deploy.md`](deploy.md), which cover:

- [ ] DonWeb firewall with only 22, 80 and 443 open.
- [ ] `deploy` user, access only by SSH key, no root login and no passwords.
- [ ] `ufw` with only 22, 80 and 443 open.
- [ ] `unattended-upgrades` so security patches install automatically.
- [ ] Docker log rotation (`max-size` and `max-file` in
      `/etc/docker/daemon.json`), so logs do not fill the disk.

> ⚠️ **Docker bypasses `ufw`.** Any port published with `ports:` is open even if
> the firewall says otherwise. That is why Postgres uses `expose:` and only
> Caddy publishes ports. Never add `ports:` to Postgres in production.

## Stage 2: First manual deploy

- [x] Follow [`deploy.md`](deploy.md) exactly, understanding each command before
      running it (`v0.1.0`, issue #128).
- [x] Repeat it by hand a couple of times before automating it (up to `v0.5.0`).

## Stage 3: Backups

Three layers. A backup that lives on the same server as the database does not
protect you. The owner confirmed on 2026-12-28 that the ticked items run in production.

- [ ] **DonWeb snapshots.** Always take one before any risky change.
- [x] **`docker/scripts/backup.sh` via cron** every night, and
      `backup.sh --predeploy <label>` before every deploy.
- [x] **Off-server copy** with restic, encrypted, in Cloudflare R2 (`docker/backup.env`, setup in
      [`deploy.md`](deploy.md#off-site-setup-cloudflare-r2-once)).
- [x] **Weekly restore drill** with `docker/scripts/restore-drill.sh` via cron.
- [x] **Alerts** for failed or missing runs with healthchecks.io (`HC_BACKUP_URL`,
      `HC_DRILL_URL`).
- [ ] `CREDENTIALS_ENCRYPTION_KEY` stored in a password manager, **separate**
      from the backups.

## Stage 4: Automatic deploy with GitHub Actions

Pushing a release tag builds the images and deploys them over SSH. The steps, in order, are in
[`deploy.md`](deploy.md#automatic-deploy).

- [ ] Merge to `main` → deploy to **staging** (when it exists, [Stage 5](#stage-5-staging)).
- [x] Tag `v*` (for example `v1.2.0`) → deploy to **production** (`deploy` job
      in `release.yml`, `docker/scripts/deploy.sh`; see `docs/deploy.md`).
- [x] SSH key dedicated to deploys, restricted to the deploy command, stored in
      the `production` environment secrets; host and user are environment
      variables; the host key is pinned.
- [x] `concurrency:` in the workflow, so two deploys never run at once.
- [x] `pnpm check` before deploying: covered by the tag check. The tag must be
      on `main`, which only receives code through PRs with a green `ci`.
- [x] Images are built in GitHub Actions and published to GHCR (`release.yml`);
      the server only pulls them. Rollback: [`deploy.md`](deploy.md#rollback).

## Stage 5: Staging

Postponed: with one client, production plus local (test data) is enough. When
we add it:

- [ ] A second Cloud Server (2 vCPU and 4 GB: 2 GB is not enough to run
      Chromium), separate from production.
      That way Chromium does not compete for RAM, and it also lets us test Debian,
      Docker or Postgres upgrades before applying them in production.
- [ ] Staging **never** uses real data: no client claves fiscales and no copies
      of the production database.
- [ ] Each environment has its own `CREDENTIALS_ENCRYPTION_KEY`.

```
working branch ──PR──► development ──release PR──► main ──auto──► STAGING (postponed)
                                                    │
                                                    └── tag vX.Y.Z ──► PRODUCTION
```

Today there is no staging: a tag on `main` deploys straight to production.

## Stage 6: Monitoring

- [ ] Uptime monitor (UptimeRobot free tier, or Uptime Kuma self-hosted).
- [ ] Disk and RAM alerts (for example, a light agent such as Beszel). With
      Chromium, memory is the first thing to run out. The DonWeb statistics
      screen has graphs but no alerts; see "Resource usage" in
      [`deploy.md`](deploy.md).
- [ ] Memory limit per container (`mem_limit` in `compose.prod.yml`), so a
      runaway Chromium cannot take Postgres down.

## Estimated cost

DonWeb prices in December 2026, with promotional discount. Check the list price
for when the promo ends.

| Item                              | ARS per month         |
| --------------------------------- | --------------------- |
| Production (4 vCPU, 4 GB, 40 GB)  | approx. 12,200        |
| DonWeb daily backup               | check in the panel    |
| Staging (2 vCPU, 4 GB), postponed | check when needed     |
| Backup storage                    | 0 on the free tier    |
| Domain                            | annual cost, separate |
