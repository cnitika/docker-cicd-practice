# Migration: PostgreSQL from Docker to the host

## Why
A container is easy to delete and the database is the most valuable part. On the host it is easier to back up, tune and replicate, and it behaves like a real DB server. Replication also needed it.

## Steps I did (Windows, Git Bash)
1. Installed PostgreSQL 16 with the EDB installer (`winget` was not available). Port 5432, password for the `postgres` user. Checked with `SELECT version();` (PostgreSQL 16.16).
2. Created the same role and database the app already used:
   ```bash
   psql -U postgres -h localhost -c "CREATE USER appuser WITH PASSWORD '<DB_PASSWORD>';" -c "CREATE DATABASE appdb OWNER appuser;"
   ```
3. Dumped from the container and restored on the host (in Git Bash, not PowerShell, to avoid encoding problems):
   ```bash
   docker compose up -d db
   docker compose exec -T db pg_dump -U appuser appdb > migrate.sql
   PGPASSWORD=<DB_PASSWORD> psql -U appuser -h localhost -d appdb -f migrate.sql
   PGPASSWORD=<DB_PASSWORD> psql -U appuser -h localhost -d appdb -c "SELECT count(*) FROM visits;"
   ```
   Row counts matched the container.
4. Allowed Docker to connect (admin PowerShell):
   ```powershell
   Add-Content "C:\Program Files\PostgreSQL\16\data\pg_hba.conf" "host all all 0.0.0.0/0 scram-sha-256"
   psql -U postgres -h localhost -c "ALTER SYSTEM SET listen_addresses = '*';"
   Restart-Service postgresql-x64-16
   ```
   - `listen_addresses` = which addresses the server listens on. `pg_hba.conf` = who may connect, from where, how.
   - `0.0.0.0/0` is for the lab only. In production I would allow only the app subnet.
5. In `docker-compose.yml` set `DB_HOST: host.docker.internal` (inside a container `localhost` is the container itself) and removed `depends_on`. Then:
   ```bash
   docker compose stop db
   docker compose up -d app
   curl localhost:3000
   ```
   The `db` container was stopped and the app still worked, and the counter continued from the migrated data.

## Problems and fixes
- PowerShell commands typed in Git Bash. They must run in an admin PowerShell.
- Wrong `postgres` password typed (hidden input), and a leftover `PGPASSWORD` variable sent the wrong password silently. Fix: `set PGPASSWORD=` to clear it.
- After the migration `backup.sh` still pointed to the Docker container. Fixed with `BACKUP_FROM=host`.

## On AWS
RDS (or Aurora) in private subnets, security group allowing 5432 only from the app's security group. `pg_dump`/`pg_restore` for small data, AWS DMS for large or low-downtime moves. Test first, keep the old DB for a rollback window.
