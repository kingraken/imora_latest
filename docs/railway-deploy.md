# Railway Deploy

## 1. Rotate Exposed R2 Keys

The current R2 keys were shared in chat, so rotate them before the final public deploy:

1. Open Cloudflare Dashboard.
2. Go to **R2**.
3. Open **Manage R2 API Tokens**.
4. Create a new token with read/write access to the `imora` bucket.
5. Copy the generated **Access Key ID** and **Secret Access Key**.
6. Replace these values in Railway Variables:

```text
S3_ACCESS_KEY_ID=<new-r2-access-key-id>
S3_SECRET_ACCESS_KEY=<new-r2-secret-access-key>
```

7. Revoke/delete the old R2 token.

## 2. Create Railway Service

1. Push this repository to GitHub.
2. In Railway, create a new project.
3. Choose **Deploy from GitHub repo**.
4. Select this repository.
5. Railway will use `railway.json` and the root `Dockerfile`.

## 3. Add Variables

Copy values from local `.env.production` into Railway Variables.
Do not upload `.env.production` to GitHub.

Required variables:

```text
NODE_ENV=production
HOST=0.0.0.0
DATABASE_URL=<production-postgres-url>
ADMIN_SECRET=<long-random-secret>
ADMIN_PERMISSIONS=moderation:read,listing:approve,listing:reject,listing:archive,seller:verify,audit:read,bulk:moderate
ACCESS_TOKEN_HOURS=24
REFRESH_TOKEN_DAYS=30
IMAGE_GENERATION_ENABLED=false
AI_PROVIDER=rule_fallback
OLLAMA_TIMEOUT_MS=8000
PDF_STORAGE_DRIVER=s3
PDF_STORAGE_REQUIRE_REMOTE=true
PDF_STORAGE_PROBE=true
S3_ENDPOINT=<cloudflare-r2-endpoint>
S3_REGION=auto
S3_BUCKET=imora
S3_ACCESS_KEY_ID=<new-r2-access-key-id>
S3_SECRET_ACCESS_KEY=<new-r2-secret-access-key>
S3_PUBLIC_BASE_URL=<r2-public-base-url>
S3_FORCE_PATH_STYLE=false
```

Railway provides `PORT`, so it does not need to be added manually.

## 4. Migration

Before the first production release, run:

```bash
npm run deploy:migrate
```

If Railway offers a predeploy command for the service, use:

```bash
npm run deploy:migrate
```

## 5. Verify

After deploy:

```bash
curl https://YOUR-RAILWAY-DOMAIN/healthz
curl https://YOUR-RAILWAY-DOMAIN/readyz
```

Expected:

```json
{"ok":true}
```

`/healthz` checks the app process. `/readyz` checks database connectivity.
