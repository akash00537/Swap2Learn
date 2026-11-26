# Always-on VPS deployment

This deployment runs the website/API, PostgreSQL, and HTTPS reverse proxy on
one Linux VPS. Once migration and DNS cutover are verified, the app no longer
depends on Render or Neon. The VPS itself must remain paid for and running;
stopping it will stop the site.

## Requirements

- An Ubuntu VPS with a public IPv4 address and Docker Engine plus the Docker
  Compose plugin installed.
- A domain name whose DNS `A` record points to the VPS. Allow inbound TCP ports
  80 and 443 (and UDP 443 for HTTP/3) in the VPS firewall/provider firewall.
- Production email delivery configured with Resend or SMTP credentials.

The existing Render-generated URL cannot be used after Render is shut down.
Point a custom domain to the VPS and use that domain as `SITE_ADDRESS`.

## Configure and start

1. Copy the project to the VPS and enter its project directory.
2. Create the production environment file:

   ```sh
   cp .env.vps.example .env
   ```

3. Generate separate secrets and edit `.env`. Hex values avoid special
   characters that would need URL-encoding in the PostgreSQL connection URL:

   ```sh
   openssl rand -hex 32
   openssl rand -hex 32
   chmod 600 .env
   ```

   Put the first value in `POSTGRES_PASSWORD`, the second in `JWT_SECRET`, set
   `SITE_ADDRESS` to the domain, and configure `SMTP_HOST`, `SMTP_USER`,
   `SMTP_PASS`, and `SMTP_FROM`, or set `RESEND_API_KEY` and a verified
   `EMAIL_FROM` sender. Do not enable `DEV_EMAIL_OTP` in production.
   Keep this same `JWT_SECRET` across restarts and deployments.

4. Create the persistent uploads directory and retain the default avatar:

   ```sh
   mkdir -p data/uploads/profile
   cp public/uploads/profile/default-avatar.svg data/uploads/profile/
   sudo chown -R 1000:1000 data/uploads
   ```

   The app container runs as UID 1000 and needs write access to this directory
   for profile photo uploads.

5. After importing the Neon database as described below, start the services:

   ```sh
   docker compose up -d --build
   docker compose ps
   ```

   The app runs migrations before starting. Docker restart policies bring the
   containers back after a VPS or Docker restart. Confirm
   `https://YOUR_DOMAIN/api/health` reports a connected database.

## Preserve and migrate the Neon database

Do not stop or delete Neon or Render until the migration and verification are
complete. Make a Neon backup with `pg_dump` from a trusted machine that can
reach Neon. Use a PostgreSQL client version at least as new as the Neon server.
Keep the Neon connection string out of source control and chat:

```sh
pg_dump "$NEON_DATABASE_URL" --format=custom --no-owner --no-acl --file=swap2learn-neon.dump
```

Copy `swap2learn-neon.dump` to the project directory on the VPS using a secure
file transfer method. Start only the new database and restore into its empty
database:

```sh
docker compose up -d db
docker compose exec -T db sh -c \
  'pg_restore --no-owner --no-acl --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < swap2learn-neon.dump
```

Treat the dump as sensitive data. After verifying the import, move it to
encrypted/off-site backup storage rather than leaving an unprotected copy in
the application directory.

Also copy the current Render persistent-disk contents at
`public/uploads/profile` into `data/uploads/profile` on the VPS. The database
backup does not contain profile image files. Keep Render running until those
files and the migrated records are verified on the new site.

After the import, start the full stack and verify registration, login, existing
profiles/images, and `/api/health`. Then point the domain DNS at the VPS, allow
DNS/TLS to settle, and only then stop Render and Neon.

## Backups and operations

Create a database and uploads backup with:

```sh
sh scripts/backup-vps.sh
```

The script writes private backups under `backups/` by default; set
`BACKUP_DIR` to a separate mounted disk if available. Schedule it daily with
cron, for example:

```cron
0 3 * * * cd /opt/swap2learn && BACKUP_DIR=/var/backups/swap2learn /bin/sh scripts/backup-vps.sh >> /var/log/swap2learn-backup.log 2>&1
```

Copy backups off the VPS. A backup stored only on the same VPS will not protect
against VPS or disk loss. Test restoring a backup before relying on it.
Avoid `docker compose down -v`; it deletes the persistent PostgreSQL volume.

Useful commands:

```sh
docker compose logs -f app
docker compose restart app
docker compose pull
docker compose up -d --build
```

Opening or closing the hosting dashboard/browser does not control uptime.
Containers continue running while the VPS is on; manually stopping the VPS,
Docker, or the Compose stack will make the site unavailable. A single VPS is
still one failure point, so this is not a guarantee of zero downtime.
