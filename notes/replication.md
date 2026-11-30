# Replication and failover (PostgreSQL 16, one laptop)

## Concepts
- Primary takes reads and writes. Replica (standby) copies it and takes reads only.
- WAL (write-ahead log): every change is written to a log before the data files change. In streaming replication the replica receives this log and replays it.
- Asynchronous (default): fast, but the last commits can be lost if the primary dies (RPO). RTO is how long I am down.
- A replica is not a backup: a wrong delete is copied too.

## Setup
Primary: port 5432. Replica: port 5433, data folder `C:\pgreplica` (same machine, so a different port and folder).
1. Replication role (on the primary):
   ```
   psql -U postgres -h localhost -c "CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD '<REPL_PASSWORD>';"
   ```
2. Base backup into the replica folder:
   ```
   set PGPASSWORD=<REPL_PASSWORD>
   pg_basebackup -h localhost -p 5432 -U replicator -D C:\pgreplica -Fp -Xs -P -R
   ```
   `-Xs` streams WAL during the backup, `-P` shows progress, `-R` writes `standby.signal` and the primary connection info.
3. Start the replica on port 5433 (normal terminal, `pg_ctl` refuses admin shells):
   ```
   pg_ctl -D C:\pgreplica -o "-p 5433" -l C:\pgreplica\log.txt start
   ```

## Verify (run before the failover)
```
psql -U postgres -h localhost -p 5433 -c "SELECT pg_is_in_recovery();"          -- t
psql -U postgres -h localhost -p 5432 -c "SELECT client_addr, state, sync_state FROM pg_stat_replication;"   -- streaming, async
psql -U appuser -h localhost -p 5432 -d appdb -c "INSERT INTO visits DEFAULT VALUES;"
psql -U appuser -h localhost -p 5432 -d appdb -c "SELECT count(*) FROM visits;"
psql -U appuser -h localhost -p 5433 -d appdb -c "SELECT count(*) FROM visits;"   -- same count
psql -U appuser -h localhost -p 5433 -d appdb -c "INSERT INTO visits DEFAULT VALUES;"   -- fails: read-only
```
Status: `pg_is_in_recovery()` and the promote result below are what I saw. I did not save the output of the insert/count check, so I re-run it live when demonstrating.

## Failover test
1. Stop the primary (admin PowerShell): `Stop-Service postgresql-x64-16`
2. Promote the replica: `pg_ctl -D C:\pgreplica promote` (prints "server promoting").
3. Check: `SELECT pg_is_in_recovery();` on port 5433 returned `f`, and writes worked.
Manual failover took about 2 minutes (my RTO).

## After failover
- The old primary has a different history and cannot simply rejoin. It must be rebuilt as a replica with `pg_rewind` or a new `pg_basebackup`.
- Two servers that both accept writes is split brain. Production uses Patroni or repmgr with a quorum.
- To demo again I delete `C:\pgreplica` and run `pg_basebackup` again.

## Problems and fixes
- `password authentication failed`: mistyped password and a stale `PGPASSWORD`. The first `CREATE ROLE` failed, so `pg_basebackup` failed too. Fix the first error first.
- After the failover test the primary service was still stopped, so the app returned an empty reply. Fix: `Start-Service postgresql-x64-16`.

## Limits and AWS
Both servers were on one machine, so this does not protect against machine or zone failure. On AWS: RDS Multi-AZ (standby in another zone, automatic failover) and read replicas.
