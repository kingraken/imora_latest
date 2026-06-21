PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL UNIQUE,
  "city" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'CUSTOMER',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "UserSession" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "userAgent" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" DATETIME NOT NULL,
  CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Project" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "userId" TEXT,
  "title" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "area" REAL NOT NULL,
  "floors" INTEGER NOT NULL,
  "rooms" INTEGER NOT NULL,
  "style" TEXT NOT NULL,
  "wallType" TEXT NOT NULL,
  "roofType" TEXT NOT NULL,
  "inputJson" JSONB NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Report" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "projectId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "datasetVersion" TEXT,
  "priceVersion" TEXT,
  "readinessScore" INTEGER,
  "totalCostAmount" REAL NOT NULL,
  "totalCostCurrency" TEXT NOT NULL DEFAULT 'UZS',
  "durationValue" INTEGER,
  "durationUnit" TEXT,
  "requestJson" JSONB NOT NULL,
  "responseJson" JSONB NOT NULL,
  "stagesJson" JSONB NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Report_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Supplier" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "phone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'Moderation',
  "rating" REAL,
  "trust" INTEGER,
  "delivery" TEXT,
  "stockJson" JSONB,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Material" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "key" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "type" TEXT,
  "defaultUnit" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "PriceHistory" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "materialId" TEXT NOT NULL,
  "listingId" TEXT,
  "region" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "amount" REAL NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UZS',
  "source" TEXT,
  "validFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "validTo" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PriceHistory_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PriceHistory_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Listing" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "ownerId" TEXT,
  "supplierId" TEXT,
  "type" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'MODERATION',
  "business" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "materialKey" TEXT,
  "marketKey" TEXT,
  "price" REAL NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'UZS',
  "unit" TEXT NOT NULL,
  "stock" REAL NOT NULL,
  "phone" TEXT NOT NULL,
  "ownerPhone" TEXT,
  "city" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Listing_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Listing_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Order" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "userId" TEXT,
  "listingId" TEXT,
  "item" TEXT NOT NULL,
  "qty" TEXT,
  "supplier" TEXT,
  "price" REAL NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UZS',
  "phone" TEXT,
  "providerPhone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Order_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Booking" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "userId" TEXT,
  "kind" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "role" TEXT,
  "days" INTEGER NOT NULL DEFAULT 0,
  "total" REAL NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'UZS',
  "phone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "Project_userId_idx" ON "Project" ("userId");
CREATE INDEX IF NOT EXISTS "UserSession_userId_idx" ON "UserSession" ("userId");
CREATE INDEX IF NOT EXISTS "UserSession_tokenHash_idx" ON "UserSession" ("tokenHash");
CREATE INDEX IF NOT EXISTS "Report_projectId_idx" ON "Report" ("projectId");
CREATE INDEX IF NOT EXISTS "PriceHistory_listingId_idx" ON "PriceHistory" ("listingId");
CREATE INDEX IF NOT EXISTS "Listing_ownerPhone_idx" ON "Listing" ("ownerPhone");
CREATE INDEX IF NOT EXISTS "Listing_city_type_idx" ON "Listing" ("city", "type");
CREATE INDEX IF NOT EXISTS "Listing_materialKey_idx" ON "Listing" ("materialKey");
CREATE INDEX IF NOT EXISTS "Listing_marketKey_idx" ON "Listing" ("marketKey");
CREATE INDEX IF NOT EXISTS "Order_phone_idx" ON "Order" ("phone");
CREATE INDEX IF NOT EXISTS "Order_providerPhone_idx" ON "Order" ("providerPhone");
CREATE INDEX IF NOT EXISTS "Booking_phone_idx" ON "Booking" ("phone");
