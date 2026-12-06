# Deployment Design and Runbook

| | |
|---|---|
| **Owner** | Md Farhad Hossain (Deployment). Accountable: Abduraimboy Murodullaev. Consulted: Sayem (containers) |
| **Version / date** | 1.1, 7 December 2026 (1.0: 19 November 2026) |
| **Code** | `.github/workflows/deploy.yml`, `4-Implementation/.env.example`, `core/dashboard.py`, `core/admin_site.py`, `core/admin_apps.py`, `core/netutil.py`, `nginx/default.conf` |
| **RTM** | OPS-02, OPS-03, OPS-06, FR-10, NFR-18, NFR-19; gaps GAP-07, GAP-09, GAP-12 |

> **Keep this file free of secrets.** Server addresses, e-mail addresses, passwords and keys are **not** written in the
> repository. Keep the real values in the team's private notes or in GitHub secrets.

## 1. Environments

| Environment | How it runs | Used for |
|---|---|---|
| Laptop, in-process | `python manage.py runserver` (`SERVICES_MODE=inprocess`) | development, tests |
| Laptop, containers | `docker compose up -d --build` from `4-Implementation/` (tested on Windows with Docker Desktop, 5 Dec 2026) | trying the real stack |
| Live server | Docker Compose on a DigitalOcean droplet behind the host nginx with HTTPS | the public site |

## 2. The live system (since 5 December 2026)

- **Provider and size:** a **DigitalOcean droplet** (not Azure), Ubuntu 24.04, **1 GB RAM plus 2 GB swap**. The droplet **also hosts two other sites** of another project, so TerraRisk must never take ports 80 or 443 and must never touch their folders, containers or nginx files.
- **What runs:** the full **microservices version** (website + 8 services, 11 containers), compose project **`terrarisk-ms`**, folder `~/terrarisk-ms`.
- **Traffic:** host nginx (shared, one site file for TerraRisk) → `127.0.0.1:8081` → TerraRisk `proxy` container → `web` (gunicorn) → `db` (its own PostgreSQL 16) and the 8 services on the private `backend` network.
- **HTTPS:** a Let's Encrypt certificate from `certbot --nginx`, with an http to https redirect. Certbot's timer renews it automatically.
- **Code:** uploaded with WinSCP from the package that was first tested on Windows. There is **no Git clone on the server yet**, so the deploy job is switched off (section 4, GAP-09).
- **Server-only files (never in Git):**
  - `.env`: `DJANGO_DEBUG=False`, `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS=https://<domain>`, `USE_HTTPS=True`, `WEB_WORKERS=1`, `CLIENT_IP_HEADERS=X-Forwarded-For,X-Real-IP`, `USE_FAKE_DATA=False`, `GEE_PROJECT=<own Earth Engine project>`;
  - `docker-compose.override.yml`: the proxy port `127.0.0.1:8081:80` (with `!override`); `./media` bind-mounted into `web` and `proxy`; the Earth Engine login for `satellite` (`HOME=/tmp/home` and `./secrets/earthengine` mounted at `/tmp/home/.config/earthengine`);
  - `secrets/earthengine/credentials`: Earth Engine user login made with `earthengine authenticate --auth_mode=notebook` inside a `python:3.12-slim` container. **It must be readable (`chmod 644`)**, because the satellite service runs as the non-root user `app` (uid 10001); with mode 600 every analysis failed with "Please authorize access to your Earth Engine account".
- **Data:** the database and the billing ledger of the tested Windows stack were moved on 5 Dec 2026: `pg_dump -f` inside the db container + `docker compose cp`, restored with `psql` before the web container first started; `billing.sqlite3` copied into the billing volume and `chown app:app`. Result checked: same user and parcel counts as on Windows.
- **Health after the switch:** TerraRisk and the other sites answer HTTPS 200, all 11 containers are up and the 8 services are healthy.
- **Memory is tight:** about 270 MB available and 1.1 GB swap in use. Recommended: resize the droplet to 2 GB or more before demos.

## 3. Environment variables (names only; values live in `.env`, never in Git)

| Variable | Purpose | Needed |
|---|---|---|
| `INTERNAL_TOKEN` | shared secret between website and services; compose refuses to start without it | **yes** |
| `DJANGO_SECRET_KEY` | Django signing key (long random text) | **yes in production** |
| `POSTGRES_PASSWORD` (`POSTGRES_USER`, `POSTGRES_DB`...) | database login | **yes in production** |
| `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `USE_HTTPS` | production web settings | yes |
| `USE_FAKE_DATA` | `True` demo data, `False` real Earth Engine data | yes |
| `GEE_PROJECT`, `GEE_SERVICE_ACCOUNT`, `GEE_KEY_FILE` | Earth Engine: a service-account key, or (live server) a user login in `secrets/earthengine/` | for live data |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | written advice and chatbot fallback | optional |
| `GOOGLE_MAPS_API_KEY` | Google tiles instead of Esri labels | optional |
| `PAYMENTS_DEMO` | `True` = checkout records a purchase and charges nobody | yes |
| `CLIENT_IP_HEADERS` | where the visitor's real IP is read from; behind the host nginx: `X-Forwarded-For,X-Real-IP` | live server |
| `AZURE_ACCOUNT_NAME`, `AZURE_ACCOUNT_KEY`, `AZURE_CONTAINER` | PDF storage in Azure Blob | optional, not used live |
| `SUPPORT_EMAIL`, `INSTAGRAM_URL`, `TWITTER_URL`, `GITHUB_URL` | footer and support page | optional |
| `WEB_WORKERS`, `WEB_THREADS` | gunicorn workers and threads of the website (defaults 2 and 4) | small servers: 1 and 4 |
| `COMPOSE_PROJECT_NAME` | keeps the Docker volumes when the folder changes (section 5) | live server: `terrarisk-ms` |

## 4. CI/CD (`.github/workflows/deploy.yml`)

```
pull request or push to main
 └─ test job (working directory 4-Implementation/)
      1  python -m unittest discover -s services/tests -t services -v        65 service tests
      2  python manage.py test                                                105 website tests
      3  python manage.py makemigrations --check --dry-run                    migrations up to date
      4  cp .env.example .env  +  INTERNAL_TOKEN=ci docker compose config -q   compose file valid
push to main only, after a green test job, and only when the variable DEPLOY_ENABLED=true
 └─ deploy job (SSH): cd ~/terrarisk-repo, git pull --ff-only, cd 4-Implementation,
                      check COMPOSE_PROJECT_NAME, build the 9 images one at a time, docker compose up -d,
                      health check on http://127.0.0.1:8081/healthz/ (red if no answer in ~2.5 min)
```

- **DEF-03 fix:** step 4 copies `.env.example` to `.env` first. Without a `.env`, `docker compose config` exits 1.
- **Secrets** (*Settings → Secrets and variables → Actions*): `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY`. These were named `AZURE_VM_*` in version 1.0; renamed because the live server is on DigitalOcean (GAP-09). Use a **separate SSH key pair only for deploys**, not a personal key.
- **Switch:** the deploy job runs only when the repository variable `DEPLOY_ENABLED` is `true`. It stays off until section 5 is done, so pushes to `main` do not fail against a server that has no Git clone yet.
- **Why one image at a time:** building all nine at once on a 1 GB server runs out of memory. Sequential builds took about 20–40 minutes on 5 Dec, and the running site stayed up the whole time.

## 5. Moving the live server to the Git repository (one time, closes GAP-09 and GAP-12)

Docker Compose names the project after the folder that holds `docker-compose.yml`. From `4-Implementation/` that name would be `4-implementation`, and the live volumes (`terrarisk-ms_pg_data`, `terrarisk-ms_billing_data`, ...) would not be found, so the site would start with an **empty database**. The fix is one line in the server's `.env`:

```
COMPOSE_PROJECT_NAME=terrarisk-ms
```

Steps:
1. **Back up** (section 7): a PostgreSQL dump and the billing volume.
2. `git clone <repository-url> ~/terrarisk-repo`. Use a deploy key or a token, and never put it in the repository.
3. Copy the server-only files from `~/terrarisk-ms` into `~/terrarisk-repo/4-Implementation/`: `.env` (then add `COMPOSE_PROJECT_NAME=terrarisk-ms`), `docker-compose.override.yml`, `secrets/` and `media/`. Do **not** commit them.
4. Stop the running stack **without** `-v`: `cd ~/terrarisk-ms && docker compose down`. The volumes, and so the data, are kept.
5. `cd ~/terrarisk-repo/4-Implementation`, build one image at a time (section 4), then `docker compose up -d`. Check that `docker compose ps` shows the services healthy, `curl -s http://127.0.0.1:8081/healthz/` answers, and the user and parcel counts are the same as before.
6. Add the three Actions secrets and the variable `DEPLOY_ENABLED=true`. From then on, a push to `main` deploys.

## 6. Everyday commands (in the folder that holds `docker-compose.yml`)

| Task | Command |
|---|---|
| status | `docker compose ps` |
| logs of one service | `docker compose logs -f web` (replace `web`) |
| follow one user action through all services | `docker compose logs \| grep <request-id>` |
| health | `curl -s http://127.0.0.1:8081/healthz/` |
| apply a changed `.env` | `docker compose up -d` |
| restart everything, data kept | `docker compose down && docker compose up -d` |
| new password for an account | `docker compose exec web python manage.py changepassword <username>` |
| create an administrator | `docker compose exec web python manage.py createsuperuser` |
| **never** | `docker compose down -v`: it deletes the database and billing volumes |

## 7. Backups (risk R-10)

What must be saved together: PostgreSQL (`pg_data`) and the billing database (`billing_data`). The geocode and satellite caches can be deleted at any time.

```
docker compose exec -T db pg_dump -U terrarisk -d terrarisk > terrarisk-$(date +%F).sql
docker run --rm -v terrarisk-ms_billing_data:/data -v "$PWD":/backup alpine tar czf /backup/billing-$(date +%F).tgz -C /data .
```

On Windows PowerShell 5.1 do **not** use `>` (it writes UTF-16). Use `pg_dump -f /tmp/x.sql` inside the container, then `docker compose cp db:/tmp/x.sql .`.
A dump and a restore of the whole database were done on 5 Dec 2026 (Windows → live server) and checked by counting users and parcels.

## 8. Admin dashboard back end (`core/dashboard.py`)

- **Functions:** `kpis()`, `growth()`, `analyses_by_day()`, `logins_by_day()`, `activity_heatmap()`, `risk_mix()`, `persona_mix()`, `login_geo()`, `places()`, `revenue()`, `storage()`, `events()`, `system_metrics()` (server CPU and memory) and `live()` (health of the eight services, polled by the page at `/admin/dashboard/live/`).
- **Page:** `templates/admin/terra_index.html` (Anvarjon). `admin_site.py` makes the dashboard the home page of the real Django admin, and only staff users can open it.
- **Visitor IP:** comes from the first header in `CLIENT_IP_HEADERS` that is present (`netutil.py`).
  - On the live server this is `X-Forwarded-For`, set by the host nginx.
  - A visitor can add his own value to that header, so treat the sign-in map as informational, never as security.

## 9. Cloudflare option for HTTPS

Put the domain on Cloudflare, add an A record to the server, set SSL/TLS mode to **Full**, and set `USE_HTTPS=True` in `.env`. The live site uses Let's Encrypt on the host nginx instead.

## 10. Lessons from the 5 December deployment

- **Test the exact package on a laptop first:** the Windows Docker run found the Earth Engine file-permission problem before the live switch.
- **Keep data and code apart:** the user data lived in the Windows Docker volumes, not in the project files. It had to be exported (dump and billing file); otherwise the live site would have received older data.
- **A rollback only works if the old setup is complete:** the previous live folder had been deleted on the server, so the old containers could not restart (their nginx config was gone). The new stack was brought back with `docker compose up -d`, and no data was lost because `down` was used without `-v`. Keep a recent dump instead of relying on old containers.

## 11. Open items

- **GAP-09 / GAP-12:** do section 5, then set `DEPLOY_ENABLED=true`.
- **More memory:** resize the droplet to 2 GB or more.
- **Health checks** for `web` and `proxy` (with Sayem, GAP-01).
- **Planned:** metrics beyond the dashboard (NFR-18) and service-to-service TLS (NFR-19).
- **Tests still to run:** a load test (GAP-07) and a scheduled backup with a restore test (R-10).
