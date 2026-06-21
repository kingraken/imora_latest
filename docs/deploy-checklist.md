# BuildAI Deploy Checklist

## Runtime

- Node.js 20+
- HTTPS domain for camera AR and WebXR
- PostgreSQL database with `DATABASE_URL`
- Chromium installed for PDF export: `npm run playwright:install`
- Docker is recommended for this app because PDF export uses Playwright/Chromium.

## Required Environment

```text
NODE_ENV=production
PORT=<platform port>
HOST=0.0.0.0
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require
ADMIN_SECRET=<long random secret>
ACCESS_TOKEN_HOURS=24
REFRESH_TOKEN_DAYS=30
```

## Optional Environment

```text
# Optional image generation. Keep disabled unless you want /api/generate-image.
IMAGE_GENERATION_ENABLED=false
OPENAI_API_KEY=<required only when IMAGE_GENERATION_ENABLED=true>
OPENAI_MODEL=gpt-4.1-mini
AI_PROVIDER=ollama
OLLAMA_API_URL=http://ollama-host:11434
OLLAMA_MODEL=llama3.1
OLLAMA_TIMEOUT_MS=8000
ADMIN_PERMISSIONS=moderation:read,listing:approve,listing:reject,listing:archive,seller:verify,audit:read,bulk:moderate
```

## PDF Storage

Local storage is fine for a single VM with persistent disk:

```text
PDF_STORAGE_DRIVER=local
PDF_STORAGE_DIR=storage/reports
PDF_STORAGE_REQUIRE_REMOTE=false
PDF_STORAGE_PROBE=false
PDF_PUBLIC_BASE_URL=https://your-domain.example/reports
```

For stateless deploys use S3/R2 or Supabase Storage. See `.env.example` for the required keys.
Set `PDF_STORAGE_REQUIRE_REMOTE=true` in production so preflight fails if local storage is accidentally used.
Set `PDF_STORAGE_PROBE=true` after credentials are added to test real bucket put/get/delete access before deploy.

Recommended for Render/Railway/Fly:

```text
PDF_STORAGE_DRIVER=s3
PDF_STORAGE_REQUIRE_REMOTE=true
PDF_STORAGE_PROBE=true
S3_ENDPOINT=https://ACCOUNT_ID.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=buildai-reports
S3_ACCESS_KEY_ID=<r2-access-key>
S3_SECRET_ACCESS_KEY=<r2-secret-key>
S3_PUBLIC_BASE_URL=https://files.example.uz
S3_FORCE_PATH_STYLE=false
```

Use `.env.production.example` as the production template.
Never commit `.env.production`; it is ignored by Git and should contain real deploy secrets only on your machine or in the platform secret manager.
For Cloudflare R2, create credentials from **R2 > Manage R2 API Tokens**. The Access Key ID is a long generated key, not the short bucket name/password; preflight validates the R2 key shape before running the upload probe.

## Deploy Commands

Build/check locally before release:

```bash
npm ci
npm run db:cleanup:e2e -- --apply
npm run build
npm run deploy:check
npm run deploy:preflight
npm run deploy:preflight:prod
npm run deploy:migration-status
```

Release/predeploy command:

```bash
npm run deploy:migrate
```

Production start command:

```bash
npm run playwright:install
npm run start:prod
```

`deploy:preflight` checks environment variables, PostgreSQL connectivity, PDF storage configuration, Playwright availability, and local 3D assets.
`deploy:migration-status` shows whether the target database has pending migrations.
`deploy:migrate` applies pending migrations and should run once before the new release starts.
Use `DEPLOY_ENV_FILE=.env.production npm run deploy:preflight` to verify a local production env file before pushing.
`deploy:preflight:prod` is the shortcut for that production env check.
`db:cleanup:e2e` removes only E2E test users/listings/reports/orders created with the `+998-e2e-*` and `E2E *` markers.

After the app starts:

```bash
curl https://your-domain.example/healthz
curl https://your-domain.example/readyz
```

`/healthz` checks the Node server. `/readyz` checks PostgreSQL connectivity.

## Docker

```bash
npm run docker:build
npm run docker:run
```

For production, use the platform's secret manager instead of copying env files into the image.
The Docker image installs Chromium during build, so `npm run playwright:install` is not needed at container startup.
Docker healthcheck calls `/healthz`; configure platform health checks to `/healthz` and use `/readyz` for manual DB readiness checks.

On managed platforms, run database migrations as a release/predeploy command:

```bash
npm run deploy:migration-status
npm run deploy:migrate
```

## Railway

This repo includes `railway.json`, so Railway should build with the root `Dockerfile` and use `/healthz` for health checks.
Use `docs/railway-deploy.md` for the step-by-step deploy flow.

## Notes

- 3D/AR assets are served locally from `public/vendor/three`, so production does not depend on a Three.js CDN.
- Real WebXR AR requires a compatible browser/device. Unsupported devices use the camera overlay fallback.
- Camera access works only on HTTPS, except `localhost` during development.
