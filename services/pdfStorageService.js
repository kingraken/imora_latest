import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const defaultLocalRoot = "storage/reports";

export function currentPdfStorageDriver() {
  return String(process.env.PDF_STORAGE_DRIVER || "local").trim().toLowerCase();
}

export async function uploadReportPdf(storageKey, buffer, { fileName, checksum } = {}) {
  const driver = currentPdfStorageDriver();
  if (driver === "s3" || driver === "r2") {
    return uploadS3Pdf(storageKey, buffer, { fileName, checksum, driver });
  }
  if (driver === "supabase") {
    return uploadSupabasePdf(storageKey, buffer, { fileName, checksum });
  }
  return saveLocalPdf(storageKey, buffer);
}

export async function openReportPdfStream(pdf) {
  const driver = String(pdf.storageDriver || currentPdfStorageDriver()).toLowerCase();
  if (driver === "s3" || driver === "r2") {
    return openS3PdfStream(pdf.storageKey);
  }
  if (driver === "supabase") {
    return openSupabasePdfStream(pdf.storageKey);
  }
  const absolutePath = localPathFor(pdf.storageKey);
  await fs.access(absolutePath);
  return {
    stream: createReadStream(absolutePath),
    contentLength: pdf.sizeBytes || null,
    publicUrl: publicUrlFor(pdf.storageKey)
  };
}

export function pdfPublicUrl(storageKey, driver = currentPdfStorageDriver()) {
  if (driver === "s3" || driver === "r2") {
    return s3PublicUrl(storageKey);
  }
  if (driver === "supabase") {
    return supabasePublicUrl(storageKey);
  }
  return publicUrlFor(storageKey);
}

async function saveLocalPdf(storageKey, buffer) {
  const filePath = localPathFor(storageKey);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
  return {
    driver: "local",
    storageKey,
    publicUrl: publicUrlFor(storageKey)
  };
}

function localPathFor(storageKey) {
  const root = process.env.PDF_STORAGE_DIR || defaultLocalRoot;
  return path.resolve(process.cwd(), root, storageKey);
}

function publicUrlFor(storageKey) {
  const base = String(process.env.PDF_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  return base ? `${base}/${encodeURIComponentPath(storageKey)}` : null;
}

async function uploadS3Pdf(storageKey, buffer, { fileName, checksum, driver }) {
  const client = s3Client();
  const bucket = requiredEnv("S3_BUCKET");
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: storageKey,
    Body: buffer,
    ContentType: "application/pdf",
    ContentDisposition: `attachment; filename="${fileName || path.basename(storageKey)}"`,
    ChecksumSHA256: undefined,
    Metadata: {
      checksum: checksum || "",
      app: "buildai"
    }
  }));
  return {
    driver,
    storageKey,
    publicUrl: s3PublicUrl(storageKey)
  };
}

async function openS3PdfStream(storageKey) {
  const client = s3Client();
  const bucket = requiredEnv("S3_BUCKET");
  const result = await client.send(new GetObjectCommand({
    Bucket: bucket,
    Key: storageKey
  }));
  return {
    stream: result.Body,
    contentLength: result.ContentLength || null,
    publicUrl: s3PublicUrl(storageKey)
  };
}

function s3Client() {
  return new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials: {
      accessKeyId: requiredEnv("S3_ACCESS_KEY_ID"),
      secretAccessKey: requiredEnv("S3_SECRET_ACCESS_KEY")
    }
  });
}

function s3PublicUrl(storageKey) {
  const base = String(process.env.S3_PUBLIC_BASE_URL || process.env.PDF_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  return base ? `${base}/${encodeURIComponentPath(storageKey)}` : null;
}

async function uploadSupabasePdf(storageKey, buffer, { fileName, checksum }) {
  const url = supabaseObjectUrl(storageKey);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${requiredEnv("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/pdf",
      "Cache-Control": process.env.SUPABASE_STORAGE_CACHE_CONTROL || "3600",
      "x-upsert": "true",
      ...(checksum ? { "x-buildai-checksum": checksum } : {}),
      ...(fileName ? { "x-buildai-file-name": fileName } : {})
    },
    body: buffer
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const error = new Error(`Supabase Storage upload failed: ${response.status} ${text}`.trim());
    error.status = 500;
    throw error;
  }
  return {
    driver: "supabase",
    storageKey,
    publicUrl: supabasePublicUrl(storageKey)
  };
}

async function openSupabasePdfStream(storageKey) {
  const response = await fetch(supabaseObjectUrl(storageKey), {
    headers: {
      Authorization: `Bearer ${requiredEnv("SUPABASE_SERVICE_ROLE_KEY")}`
    }
  });
  if (!response.ok) {
    const error = new Error(`Supabase Storage download failed: ${response.status}`);
    error.status = 404;
    throw error;
  }
  return {
    stream: Readable.fromWeb(response.body),
    contentLength: Number(response.headers.get("content-length")) || null,
    publicUrl: supabasePublicUrl(storageKey)
  };
}

function supabaseObjectUrl(storageKey) {
  const base = requiredEnv("SUPABASE_URL").replace(/\/+$/, "");
  const bucket = requiredEnv("SUPABASE_STORAGE_BUCKET");
  return `${base}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponentPath(storageKey)}`;
}

function supabasePublicUrl(storageKey) {
  const explicit = String(process.env.SUPABASE_PUBLIC_BASE_URL || process.env.PDF_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
  if (explicit) return `${explicit}/${encodeURIComponentPath(storageKey)}`;
  if (process.env.SUPABASE_STORAGE_PUBLIC === "true") {
    const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    const bucket = process.env.SUPABASE_STORAGE_BUCKET;
    return base && bucket ? `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeURIComponentPath(storageKey)}` : null;
  }
  return null;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    const error = new Error(`${name} .env ichida to‘ldirilmagan`);
    error.status = 500;
    throw error;
  }
  return value;
}

function encodeURIComponentPath(value) {
  return String(value || "")
    .split("/")
    .map(part => encodeURIComponent(part))
    .join("/");
}
