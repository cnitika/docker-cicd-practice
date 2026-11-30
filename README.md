# docker-cicd-practice

A small Node.js + PostgreSQL app that I took step by step from "runs on my laptop" to a production-style setup: Docker, Compose, backups, CI, database migration, replication and failover, file sync, Jenkins, a CDN and an end-to-end deploy flow.

I used Claude as a guide and ran and tested every step on my own laptop (Windows, Docker Desktop, Git Bash).
See `FINAL_REPORT.md` for the status table and screenshots, and `notes/` for what I did, how, and what went wrong.

## What the app does
`app/index.js` is a tiny HTTP server (port 3000). Each request inserts a row into a `visits` table and returns the count, for example `Visits (v2): 18`. DB settings come from environment variables (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).

## Flow

```
git push (main)
  -> GitHub Actions: install, build, test + coverage      (job: build-test)
  -> if green: build Docker image, push to GHCR            (job: docker-image)
  -> deploy: docker compose pull app && docker compose up -d app
  -> app talks to PostgreSQL on the host (primary :5432, replica :5433)
Jenkins runs the same build and test from the Jenkinsfile (manual trigger).
```

## Folder map

| Path | What it is |
|---|---|
| `app/` | Node app, Jest tests |
| `Dockerfile`, `.dockerignore` | Image for the app |
| `docker-compose.yml` | App (image from GHCR) + a PostgreSQL service with healthcheck and volume |
| `docker-compose.bundled-db.yml` | Override that points the app to the bundled `db` service |
| `backup.sh` | Timestamped `pg_dump` backup, keeps the last 7 |
| `transfer.sh` | Copies backups to another host with scp |
| `build.sh` | Local build: `npm ci`, build, tests, `npx` |
| `sync.sh`, `docker-compose.sync.yml` | rsync + cron file sync (Alpine container) |
| `.github/workflows/ci.yml` | CI: build, test, coverage artifact, Docker image to GHCR |
| `Jenkinsfile`, `jenkins/`, `docker-compose.jenkins.yml` | Jenkins in Docker and its pipeline |
| `site/` | Static test site used for the Cloudflare CDN test |
| `notes/` | Notes per topic, plus `notes/screenshots/` |

## How to run

1. Copy the env file: `cp .env.example .env` and set `DB_PASSWORD`.

**Option A: app in Docker with its own database (easiest)**
```bash
docker compose -f docker-compose.yml -f docker-compose.bundled-db.yml up -d
curl localhost:3000
```

**Option B: app in Docker, PostgreSQL installed on the host (my Phase 2 setup)**
- Needs PostgreSQL 16 on the host with user `appuser` and database `appdb` (see `notes/migration.md`), and the host must accept connections from Docker.
```bash
docker compose up -d app
curl localhost:3000
```

**Other commands**
```bash
bash build.sh                              # build and test locally
bash backup.sh                             # backup from the Docker db container
BACKUP_FROM=host bash backup.sh            # backup from PostgreSQL on the host
docker compose -f docker-compose.sync.yml up -d     # file sync demo
docker compose -f docker-compose.jenkins.yml up -d --build   # Jenkins on http://localhost:8081
```

## What is proven and what is partial

| Area | Status |
|---|---|
| Docker + Compose + volume (data survives down/up) | Done |
| Backup + restore test (13 rows = 13 rows) | Done |
| GitHub Actions CI, failing run fixed, coverage artifact | Done |
| PostgreSQL on the host, app connected to it | Done |
| Streaming replica, failover by promote (manual, about 2 minutes) | Done (see notes) |
| rsync + cron file sync | Done, tested between two folders on one machine |
| Jenkins pipeline + artifacts | Done (triggered manually) |
| Cloudflare CDN test | Done (`CF-Cache-Status: HIT`) |
| Image build and push to GHCR, deploy by pull | Done (deploy step is manual) |
| `transfer.sh` on a remote host | Partial: script written, not tested remotely |
| Replica insert/count output | Partial: output not saved, can be re-run live |

## Known limitations (honest list)
- Primary and replica run on one laptop, so there is no zone-level protection.
- Failover is manual. Production would use Patroni/repmgr or RDS Multi-AZ.
- `pg_hba.conf` allowed `0.0.0.0/0` for the lab only.
- Tests cover only the sample `sum.js`, not the DB code in `app/index.js`.
- No `/health` endpoint yet.
- The 2 MB `site/big.jpg` is random test data for the CDN test.
- See `notes/ha.md` for the single points of failure and the fixes I would make on AWS.
