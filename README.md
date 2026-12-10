# Cilenic.uz

Toshkentdagi klinika sayti: React (Vite) frontend + Express backend, Gemini AI maslahatchi, admin panel.

## Lokal ishga tushirish

```bash
npm install
npm run dev
```

Sayt: http://127.0.0.1:5174 — admin panel: http://127.0.0.1:5174/admin

`.env` faylini `.env.example` asosida to‘ldiring (GEMINI_API_KEY, OWNER_* va h.k.).
`.env` hech qachon repoga commit qilinmaydi.

## Production build

```bash
npm run build   # dist/ yaratadi
npm start       # dist/ va API'ni bitta processda beradi
```

`--prod` rejimida server `0.0.0.0`ga bog‘lanadi va `PORT` muhit o‘zgaruvchisini oladi.

## Render'ga deploy

1. Reponi GitHub'ga push qiling.
2. Render → **New → Web Service** → repo'ni tanlang.
3. Sozlamalar:
   - Runtime: **Node**
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Health Check Path: `/`
   - Region: Frankfurt (O‘zbekistonga eng yaqin)
4. **Environment** bo‘limiga `.env` dagi kalitlarni qo‘shing:
   `GEMINI_API_KEY`, `GEMINI_MODEL` (ixtiyoriy), `MISTRAL_API_KEY` (ixtiyoriy),
   `OWNER_USERNAME`, `OWNER_PASSWORD`, `OWNER_SECRET`,
   `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (ixtiyoriy),
   `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (doimiy saqlash uchun, pastga qarang).
5. Deploy tugagach sayt `https://<servis-nomi>.onrender.com` da ochiladi.

`render.yaml` fayli shu sozlamalarni avtomatik taklif qiladi (Blueprint).

### Ma’lumotlarni doimiy saqlash (Turso)

`TURSO_DATABASE_URL` va `TURSO_AUTH_TOKEN` berilsa, akkauntlar, bronlar, chatlar va
jurnal Turso (libSQL) bazasida saqlanadi — qayta deploy yoki servis uxlaganda yo‘qolmaydi.
Bu ikki o‘zgaruvchi berilmasa, loyiha avvalgidek `data/` papkasidagi JSON fayllarda ishlaydi (dev uchun qulay).

1. https://turso.tech da bepul akkaunt oching (karta kerak emas).
2. `turso db create cilinic` — baza yaratadi.
3. `turso db show cilinic --url` — `libsql://...` manzilni beradi.
4. `turso db tokens create cilinic` — token beradi.
5. Ikkala qiymatni Render → Environment bo‘limiga `TURSO_DATABASE_URL` va `TURSO_AUTH_TOKEN` sifatida qo‘shing.
6. Redeploy qiling. `npm start` logida `[store] Turso` xabari chiqadi.
