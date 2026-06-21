# Production Auth + Online Database

## Database provider

App endi Prisma PostgreSQL provider bilan ishlaydi. Online DB uchun Neon yoki Supabase Postgres ishlatish mumkin.

Recommended env:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require"
ADMIN_SECRET="long-random-admin-secret"
ACCESS_TOKEN_HOURS=24
REFRESH_TOKEN_DAYS=30
```

Neon ishlatilsa runtime uchun pooled URL, migration uchun direct URL ishlatish yaxshi. Agar alohida direct URL qo‘shmoqchi bo‘lsak, keyingi qadamda `prisma.config.ts` qo‘shamiz.

## First deploy

```bash
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

`db:deploy` `prisma/migrations` ichidagi migrationlarni online Postgres databasega qo‘llaydi.

## Auth behavior

- User phone + password bilan session oladi.
- Password `crypto.scrypt` bilan hash qilinadi.
- Access token DB’da hash holatda saqlanadi.
- Refresh token DB’da hash holatda saqlanadi.
- CSRF token unsafe requestlarda `X-CSRF-Token` header orqali tekshiriladi.
- Login/register endpointida rate limit bor.
- Admin user yaratish uchun `ADMIN_SECRET` talab qilinadi.

## Frontend behavior

Frontend `localStorage`da quyidagilarni saqlaydi:

- user
- access token
- refresh token
- csrf token

Access token muddati tugasa, frontend `/api/auth/refresh` orqali yangilaydi.

## Migration note

Old local SQLite data avtomatik cloud Postgresga ko‘chirilmaydi. Agar eski `prisma/dev.db` ichidagi real data kerak bo‘lsa, alohida export/import script yozish kerak.
