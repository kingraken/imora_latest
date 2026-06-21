# BuildAI Backend Structure

## Core API

`POST /api/construction/analyze`

Frontend 3D construction report uchun asosiy endpoint. Response har doim data-driven bo'lishi kerak: stage, material, narx, supplier, actionItems va standards frontendda static yozilmaydi.

`POST /api/plan`

Eski AI smeta flow uchun endpoint. Shu endpoint materiallar, ustalar, texnika, supplierlar, readiness score va AI xulosani qaytaradi.

`GET /api/knowledge`

Construction datasetni qaytaradi.

## Database Instrument

MVP uchun database instrument:

```text
SQLite + Prisma schema
```

Sabab:

- lokal hackathon/dev uchun yengil;
- alohida DB server kerak emas;
- Prisma schema productionda PostgreSQLga ko'chirishni osonlashtiradi;
- `listings`, `orders`, `bookings` endi memory array emas, SQLite orqali saqlanadi.

Productionga o'tganda:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

## Database Commands

Prisma client:

```bash
npm run db:generate
```

SQLite schema apply:

```bash
npm run db:apply-sql
```

Prisma migrate script ham bor:

```bash
npm run db:migrate
```

Lekin hozirgi muhitda Prisma schema engine migration uchun blank error berdi, shuning uchun amaliy fallback sifatida `db/schema.sql` qo'shildi.

## Folders

`routes/constructionRoutes.js`

Construction API route layer. Request/response va error handling shu yerda.

`routes/marketplaceRoutes.js`

Listings, orders va bookings endpointlari. SQLite/Prisma repository orqali ishlaydi.

`routes/imageRoutes.js`

OpenAI image generation endpointi.

`services/constructionCalculator.js`

Project input normalization, material calculation, equipment rental, master labor, supplier matching va total costs.

`services/knowledgeMatcher.js`

Datasetdan readiness score, risklar, required documents, engineering systems, stage actionItems va standards chiqaradi.

`services/stageBuilder.js`

Frontend uchun `Interactive 3D Construction Report` schema yaratadi. Har stage uchun `modelPart`, `materials`, `cost`, `supplier`, `actionItems`, `standards`, `risks`, `recommendations` beradi.

`services/aiAdviceService.js`

Local AI advice fallback va OpenAI response integration.

`utils/validation.js`

Shared validation helpers.

`data/buildaiCatalog.js`

Demo supplier, price, rent, master catalog va listing labels.

`server.js`

Faqat Express setup, middleware, static public folder va route ulash. Hisob-kitob yoki route business logic bu faylda turmaydi.

`repositories/prismaClient.js`

Prisma client singleton.

`repositories/marketplaceRepository.js`

Listings, orders va bookings uchun database access layer.

`prisma/schema.prisma`

Main Prisma data model.

`db/schema.sql`

SQLite fallback schema. `npm run db:apply-sql` shu faylni ishlatadi.

`data/constructionKnowledge.js`

Main dataset export. Hozir `constructionKnowledge_FULL.js`ni re-export qiladi.

## Stage Model Parts

Frontend 3D highlight uchun backend `modelPart` quyidagilardan birini qaytaradi:

```text
foundation
walls
roof
electrical
plumbing
finishing
```

## Stable Response Shape

`/api/construction/analyze` response:

```json
{
  "project": {},
  "houseSummary": {},
  "totalEstimatedCost": {},
  "durationEstimate": {},
  "stages": []
}
```

Har bir stage:

```json
{
  "id": "foundation",
  "name": "Fundament",
  "description": "...",
  "modelPart": "foundation",
  "order": 1,
  "materials": [],
  "laborCost": {},
  "equipmentCost": {},
  "stageTotalCost": {},
  "supplier": {},
  "actionItems": [],
  "standards": [],
  "risks": [],
  "recommendations": []
}
```
