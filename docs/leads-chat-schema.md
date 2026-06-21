# Leads + Chat Schema

## Goal

Seller dashboarddagi AI leadlar va tezkor chatlar endi fallback emas, DB modelga ega.

## Models

### Lead

Buyer yoki report/material need asosidagi real so‘rov.

Muhim fieldlar:

- `buyerId`: so‘rov egasi
- `providerId`: agar lead aniq sellerga biriktirilsa
- `listingId`: matching listing
- `reportId`: qaysi construction reportdan chiqqani
- `materialKey` / `marketKey`
- `type`: MATERIAL / EQUIPMENT / SERVICE
- `quantity`, `unit`, `region`, `budgetAmount`
- `matchScore`
- `status`: OPEN, OFFERED, ACCEPTED, CLOSED, EXPIRED

### LeadOffer

Provider leadga taklif yuboradi.

- `leadId`
- `providerId`
- `listingId`
- `priceAmount`, `unit`
- `message`
- `status`

### Conversation

Buyer-provider muloqoti.

- `buyerId`
- `providerId`
- `listingId`
- `orderId`
- `leadId`
- `status`

### Message

Conversation ichidagi xabar.

- `conversationId`
- `senderId`
- `body`
- `readAt`

## API skeleton

- `GET /api/leads`
- `POST /api/leads`
- `POST /api/leads/:id/offers`
- `GET /api/conversations`
- `POST /api/conversations`
- `POST /api/conversations/:id/messages`

## Next integration

1. `construction/analyze` tugaganda missing/needed materiallardan buyer lead yaratish.
2. Provider listinglari bilan `materialKey`, `marketKey`, `region` bo‘yicha matchScore hisoblash.
3. Seller dashboardda `leads` va `messages` real DBdan render qilinadi.
