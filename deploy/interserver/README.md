# Move the Emby API to InterServer

The frontend stays on Vercel. The VPS runs Caddy, Django ASGI, one Celery worker and one Beat scheduler. PostgreSQL, private media, Redis and external API services stay at their existing destinations. This procedure assumes those services can be reached independently of the old server. If any data or queue lives only on the old VM, keep it running and migrate that state separately before any cutover.

## Prepare the destination

Use an x86-64 Ubuntu VPS with Docker Engine and the Compose plugin (2.30 or later for raw env files). Use a dedicated API hostname pointing to the new IP. The existing IP-based sslip.io hostname follows the old server. Expose TCP 80 and 443 for Caddy. Restrict administration to trusted access. The web container has no public port. Keep the old API available during staging.

On the existing production runtime, take and verify a database backup. Save the output of `python manage.py persistence_report` privately with restricted permissions. Record the old API URL and the working Vercel deployment for rollback. Confirm the old scheduler and worker can be stopped independently or schedule a maintenance window.

Transfer the existing runtime configuration directly through a secure administrative channel to `/etc/emby/runtime.env` on the VPS. Restrict the file to the deploy operator (mode 0600). Keep it outside the checkout. Use unquoted `KEY=value` lines, as Compose reads values literally. Never print the environment, commit it or use it as a Docker build argument.

- Preserve the exact database, Django secret, media provider keys, Redis and Celery broker, Google, email, AI, VAPID, YouTube and payment configuration. If the provider restricts source IPs, allow only the new server's necessary address.
- Include the new hostname in `ALLOWED_HOSTS`. Set `FRONTEND_URL` to `https://emby-sigma.vercel.app` and include that origin in `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`.
- Set `EMBY_API_HOST` in the operator shell to the new API hostname without scheme or path. Check out the reviewed release on the VPS and run the following from this directory. Use the same revision tag for all steps.

```sh
export EMBY_RELEASE="$(git rev-parse --short=12 HEAD)"
: "${EMBY_API_HOST:?Export the new API hostname first}"
umask 077
docker compose --profile jobs config --quiet
docker compose build web
docker compose run --rm --no-deps web python manage.py persistence_report > /etc/emby/staged.json
docker compose run --rm --no-deps web python manage.py check_persistence_migrations --require-existing-database
docker compose run --rm --no-deps web python manage.py check_private_media
docker compose run --rm --no-deps web python manage.py migrate --plan
```

Compare database and storage target hashes, model counts and migration history with the source report. Investigate mismatches before writing. For the study-path release the only expected change from the previous schema is `accounts.0004_study_pathway`, which adds three profile fields. If it is already applied there may be no pending changes.

## Release and verify

Run the existing guarded release once after confirming the backup and targets. Web startup refuses unapplied migrations. The default service set leaves the worker and scheduler off.

```sh
docker compose run --rm --no-deps web bash render_release.sh
docker compose up -d --wait web proxy
docker compose exec -T web python manage.py migrate --check
docker compose exec -T web python manage.py persistence_report > /etc/emby/after.json
curl --fail --silent --show-error "https://$EMBY_API_HOST/health/"
curl -sS -o /dev/null -D - "https://$EMBY_API_HOST/api/ai/integrated-case/"
```

Confirm the same data targets and expected record counts. Require a healthy response, and HTTP 401 with POST in Allow for the unauthenticated case route. Test login, token refresh, class file isolation, topic selection, private downloads and WebSocket connections using test users. Check the frontend origin and any provider webhook or OAuth settings that point to the old host.

Drain the old worker and stop the old scheduler before starting jobs here. Verify the dedicated broker and Redis are still shared. Keep the old web service available for rollback.

```sh
docker compose --profile jobs up -d --wait
docker compose exec -T web celery -A backend inspect ping
docker compose --profile jobs ps
docker stats --no-stream
```

On the 2 GB plan, test a representative large PDF and slide deck through OCR, semantic indexing and question generation while another test user reads a document. Check memory, disk space, queue delays and restart counts. A single worker limits concurrent rendering. It cannot guarantee that every document fits in memory. Do not cut over if the VM runs out of memory, jobs time out or the queue keeps growing.

Set the Vercel production `NEXT_PUBLIC_API_URL` to `https://` plus the new hostname, then redeploy the reviewed frontend. The repository's Vercel check holds an incompatible build. Changing an environment value alone will not update existing JavaScript bundles. Check the production URL, API origin, login, practice, uploads, notifications, battles and payment callbacks again. Keep the source VM and backup until the new deployment has been verified.

## Roll back

Stop the new scheduler and worker with `docker compose --profile jobs stop beat worker`. Confirm they exited before restoring the previous worker and scheduler. Restore the previous API origin and any callback settings and promote the prior working Vercel deployment. Keep the shared database and the additive profile fields intact. Never remove persistent volumes or replace live data with the rehearsal database.

The separate `ci.yaml` is exclusively for GitHub's disposable rehearsal. It has no production credentials and is never part of the server's normal Compose invocation.
