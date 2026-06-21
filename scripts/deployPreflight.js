import dotenv from "dotenv";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const envFile = process.env.DEPLOY_ENV_FILE || ".env";
const envResult = dotenv.config({ path: envFile, override: true });
const envFileOk = !process.env.DEPLOY_ENV_FILE || (!envResult.error && existsSync(envFile));
let requiredEnvOk = true;

const checks = [];
let prisma = null;
let currentPdfStorageDriver = null;

function pass(name, detail = "") {
  checks.push({ status: "PASS", name, detail });
}

function warn(name, detail = "") {
  checks.push({ status: "WARN", name, detail });
}

function fail(name, detail = "") {
  checks.push({ status: "FAIL", name, detail });
}

function hasEnv(name) {
  return Boolean(String(process.env[name] || "").trim());
}

function envValue(name) {
  return String(process.env[name] || "").trim();
}

function envFlag(name) {
  return String(process.env[name] || "").trim().toLowerCase() === "true";
}

function masked(value = "") {
  const text = String(value || "");
  if (!text) return "";
  if (text.length <= 10) return "***";
  return `${text.slice(0, 6)}...${text.slice(-4)}`;
}

async function checkRequiredEnv() {
  checkEnvFile();

  const required = ["DATABASE_URL", "ADMIN_SECRET", "ACCESS_TOKEN_HOURS", "REFRESH_TOKEN_DAYS"];
  for (const name of required) {
    if (!hasEnv(name)) {
      fail(`env:${name}`, "missing");
      requiredEnvOk = false;
    } else if (isPlaceholderEnv(name, envValue(name))) {
      fail(`env:${name}`, "placeholder value must be replaced");
      requiredEnvOk = false;
    } else {
      pass(`env:${name}`, name === "DATABASE_URL" || name === "ADMIN_SECRET" ? masked(process.env[name]) : process.env[name]);
    }
  }

  if (isPlaceholderEnv("ADMIN_SECRET", envValue("ADMIN_SECRET"))) {
    fail("env:ADMIN_SECRET strength", "default secret is not safe for production");
  } else if ((process.env.ADMIN_SECRET || "").length < 24) {
    warn("env:ADMIN_SECRET strength", "use a longer random value in production");
  } else {
    pass("env:ADMIN_SECRET strength", "looks non-default");
  }

  if (process.env.IMAGE_GENERATION_ENABLED === "true") {
    if (!hasEnv("OPENAI_API_KEY")) {
      fail("env:OPENAI_API_KEY", "required when IMAGE_GENERATION_ENABLED=true");
      requiredEnvOk = false;
    } else if (isPlaceholderEnv("OPENAI_API_KEY", envValue("OPENAI_API_KEY"))) {
      fail("env:OPENAI_API_KEY", "placeholder value must be replaced");
      requiredEnvOk = false;
    } else {
      pass("env:OPENAI_API_KEY", masked(process.env.OPENAI_API_KEY));
    }
  } else {
    pass("image generation", "disabled intentionally");
  }
}

function checkEnvFile() {
  if (process.env.DEPLOY_ENV_FILE) {
    if (envResult.error || !existsSync(envFile)) {
      fail("env file", `${envFile} not found`);
      requiredEnvOk = false;
    } else {
      pass("env file", envFile);
    }
    return;
  }

  if (envResult.error) {
    warn("env file", ".env not found; relying on process environment");
  } else {
    pass("env file", envFile);
  }
}

async function checkDatabase() {
  if (!requiredEnvOk) {
    warn("database checks", "skipped because required env is invalid");
    return;
  }

  if (!prisma) {
    ({ prisma } = await import("../repositories/prismaClient.js"));
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    pass("database connection", "SELECT 1 ok");
  } catch (error) {
    fail("database connection", summarizeError(error));
    return;
  }

  try {
    const [users, reports, listings, orders] = await Promise.all([
      prisma.user.count(),
      prisma.report.count(),
      prisma.listing.count(),
      prisma.order.count()
    ]);
    pass("database tables", `users=${users}, reports=${reports}, listings=${listings}, orders=${orders}`);
  } catch (error) {
    fail("database tables", summarizeError(error));
  }
}

async function checkPrismaMigrations() {
  if (!requiredEnvOk) return;

  const result = spawnSync("npx", ["prisma", "migrate", "status"], { encoding: "utf8" });
  const output = `${result.stdout || ""}\n${result.stderr || ""}`.trim();
  if (result.status === 0) {
    const lines = output
      .split("\n")
      .map(item => item.trim())
      .filter(Boolean);
    const line = lines.find(item => /database schema is up to date/i.test(item)) ||
      lines.find(item => /following migration/i.test(item)) ||
      lines.find(item => /migrations found/i.test(item));
    pass("prisma migrations", line || "status ok");
    return;
  }

  fail("prisma migrations", summarizeError(output || `exit ${result.status}`));
}

async function checkPdfStorage() {
  if (!envFileOk) {
    warn("pdf storage", "skipped because env file is missing");
    return;
  }

  if (!currentPdfStorageDriver) {
    ({ currentPdfStorageDriver } = await import("../services/pdfStorageService.js"));
  }
  const driver = currentPdfStorageDriver();
  if (!["local", "s3", "r2", "supabase"].includes(driver)) {
    fail("pdf storage driver", `${driver} is unsupported`);
    return;
  }
  pass("pdf storage driver", driver);

  if (driver === "local") {
    const dir = process.env.PDF_STORAGE_DIR || "storage/reports";
    if (envFlag("PDF_STORAGE_REQUIRE_REMOTE")) {
      fail("pdf remote storage", "PDF_STORAGE_REQUIRE_REMOTE=true but PDF_STORAGE_DRIVER=local");
    }
    try {
      await fs.mkdir(path.resolve(process.cwd(), dir), { recursive: true });
      await fs.access(path.resolve(process.cwd(), dir));
      pass("pdf local storage", dir);
      if (process.env.NODE_ENV === "production") {
        warn("pdf local storage persistence", "local storage needs a persistent disk on production");
      }
    } catch (error) {
      fail("pdf local storage", error.message);
    }
    return;
  }

  if (driver === "s3" || driver === "r2") {
    let s3ConfigOk = true;
    ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].forEach(name => {
      if (!hasEnv(name)) fail(`env:${name}`, "missing");
      else if (isPlaceholderEnv(name, envValue(name))) fail(`env:${name}`, "placeholder value must be replaced");
      else pass(`env:${name}`, masked(process.env[name]));
    });
    if (hasEnv("S3_ENDPOINT")) {
      isPlaceholderEnv("S3_ENDPOINT", envValue("S3_ENDPOINT"))
        ? fail("env:S3_ENDPOINT", "placeholder value must be replaced")
        : pass("env:S3_ENDPOINT", masked(process.env.S3_ENDPOINT));
    }
    if (hasEnv("S3_REGION")) pass("env:S3_REGION", process.env.S3_REGION);
    if (!hasEnv("S3_PUBLIC_BASE_URL") && !hasEnv("PDF_PUBLIC_BASE_URL")) {
      warn("pdf public url", "downloads still work through API, but public URLs will be null");
    }
    s3ConfigOk = validateS3CredentialShape() && s3ConfigOk;
    if (!s3ConfigOk) {
      warn("pdf storage probe", "skipped because S3/R2 credential format is invalid");
    } else if (envFlag("PDF_STORAGE_PROBE")) {
      await checkS3Probe(driver);
    } else {
      pass("pdf storage probe", "skipped; set PDF_STORAGE_PROBE=true to verify bucket access");
    }
  }

  if (driver === "supabase") {
    ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_STORAGE_BUCKET"].forEach(name => {
      if (!hasEnv(name)) fail(`env:${name}`, "missing");
      else if (isPlaceholderEnv(name, envValue(name))) fail(`env:${name}`, "placeholder value must be replaced");
      else pass(`env:${name}`, masked(process.env[name]));
    });
  }
}

function validateS3CredentialShape() {
  if (!/\.r2\.cloudflarestorage\.com\/?$/i.test(envValue("S3_ENDPOINT"))) return true;

  let ok = true;
  if (envValue("S3_ACCESS_KEY_ID").length !== 32) {
    fail("env:S3_ACCESS_KEY_ID format", "Cloudflare R2 access key id should be 32 characters");
    ok = false;
  }
  if (envValue("S3_SECRET_ACCESS_KEY").length < 20) {
    fail("env:S3_SECRET_ACCESS_KEY format", "Cloudflare R2 secret access key looks too short");
    ok = false;
  }
  return ok;
}

async function checkS3Probe(driver) {
  const required = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  if (required.some(name => !hasEnv(name))) {
    fail("pdf storage probe", "missing S3 env prevents probe");
    return;
  }
  const key = `deploy-probes/${Date.now()}-${Math.random().toString(36).slice(2)}.txt`;
  const body = Buffer.from(`buildai ${driver} deploy probe\n`);
  const client = new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY
    }
  });

  try {
    await client.send(new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: "text/plain",
      Metadata: { app: "buildai", purpose: "deploy-preflight" }
    }));
    const result = await client.send(new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key
    }));
    const text = await result.Body?.transformToString?.();
    if (text !== body.toString()) {
      fail("pdf storage probe", "uploaded object content did not round-trip");
      return;
    }
    pass("pdf storage probe", `put/get ok in ${process.env.S3_BUCKET}`);
  } catch (error) {
    fail("pdf storage probe", summarizeError(error));
  } finally {
    await client.send(new DeleteObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key
    })).catch(() => null);
  }
}

async function checkPlaywright() {
  const version = spawnSync("npx", ["playwright", "--version"], { encoding: "utf8" });
  if (version.status === 0) pass("playwright package", version.stdout.trim());
  else {
    fail("playwright package", version.stderr.trim() || "not available");
    return;
  }

  const chromium = spawnSync("node", ["-e", "const { chromium } = require('playwright'); chromium.executablePath();"], { encoding: "utf8" });
  if (chromium.status === 0) pass("playwright chromium path", "available");
  else warn("playwright chromium path", "run npm run playwright:install on the deploy host");
}

async function checkStaticAssets() {
  const files = [
    "public/vendor/three/three-global.js",
    "public/vendor/three/three.module.min.js",
    "public/vendor/three/three.core.min.js",
    "public/vendor/three/OrbitControls.js"
  ];
  for (const file of files) {
    try {
      const stat = await fs.stat(path.resolve(process.cwd(), file));
      pass(`asset:${file}`, `${stat.size} bytes`);
    } catch {
      fail(`asset:${file}`, "missing");
    }
  }
}

function printSummary() {
  for (const item of checks) {
    const detail = item.detail ? ` - ${item.detail}` : "";
    console.log(`[${item.status}] ${item.name}${detail}`);
  }
  const failed = checks.filter(item => item.status === "FAIL").length;
  const warned = checks.filter(item => item.status === "WARN").length;
  console.log(`\nSummary: ${failed} failed, ${warned} warnings, ${checks.length} checks`);
  if (failed) process.exitCode = 1;
}

function summarizeError(error) {
  const lines = String(error?.message || error || "unknown error")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
  return lines.find(line => /can't reach|connect|timeout|authentication|permission|database server|P10\d+/i.test(line)) ||
    lines.find(line => !/^Invalid `/.test(line)) ||
    lines[0] ||
    "unknown error";
}

function isPlaceholderEnv(name, value) {
  const text = String(value || "");
  if (!text) return false;
  if (/<[^>]+>/.test(text)) return true;
  if (/USER:PASSWORD@HOST|ACCOUNT_ID|PROJECT\.supabase\.co|files\.example|your-domain\.example/i.test(text)) return true;
  if (/replace-with|change-this|long-random-admin-secret|r2-access-key|r2-secret-key/i.test(text)) return true;
  if (name === "DATABASE_URL" && /USER|PASSWORD|HOST|DATABASE/.test(text)) return true;
  return false;
}

try {
  await checkRequiredEnv();
  await checkDatabase();
  await checkPrismaMigrations();
  await checkPdfStorage();
  await checkPlaywright();
  await checkStaticAssets();
} finally {
  await prisma?.$disconnect?.().catch(() => null);
  printSummary();
}
