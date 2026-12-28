# Client Maintenance Billing Integration Guide

This guide explains how an external client web app (hosted on Vercel or any server-capable runtime) connects to **Bosque Restauración** to accept recurring card payments (default **Q250 every 30 days**) via Recurrente.

All billing logic, Recurrente API keys, webhooks, receivable tracking, and income ledger updates live in **Bosque**. The client app only renders a thin "Pay maintenance" UI and talks to two token-protected server endpoints.

---

## 1. Environment Variables (Client App — Server-Only)

Add these two variables in the client app's Vercel project settings (and `.env.local` for development).

> **Security rule:** NEVER prefix `BOSQUE_MAINTENANCE_TOKEN` with `NEXT_PUBLIC_`, `VITE_`, or expose it in client-side code. All calls to Bosque must go through a server Route Handler or Server Action in the client app.

```env
BOSQUE_MAINTENANCE_API_URL=https://plan-restauraci-n.vercel.app
BOSQUE_MAINTENANCE_TOKEN=bm_REEMPLAZAR_CON_EL_TOKEN_DEL_PANEL
```

To generate the token:
1. Open `/suscriptores` in Bosque (owner account) → **Mantenimientos** tab.
2. Click **Nuevo contrato**, enter the client's name, project name, amount (`250`), cycle (`30` days), currency (`GTQ`), and the exact HTTPS origin of the client app (e.g. `https://app-del-cliente.vercel.app`).
3. Copy the one-time token shown after creation (or rotate it later from the same panel).

---

## 2. Public API Contract

Base URL: `${BOSQUE_MAINTENANCE_API_URL}`  
Authentication header on both endpoints:

```http
Authorization: Bearer <BOSQUE_MAINTENANCE_TOKEN>
```

### `GET /api/maintenance/public/status`

Returns the current contract state so the client app can show whether maintenance is pending, active, past due, or cancelled.

**200 OK**
```json
{
  "client_name": "Cliente Demo",
  "project_name": "App Demo",
  "status": "pending_activation",
  "amount": 250,
  "billing_interval_days": 30,
  "currency": "GTQ",
  "next_due_date": "2026-12-28",
  "last_payment_at": null
}
```

Possible `status` values:
- `pending_activation`: waiting for the client's first card payment.
- `active`: recurring subscription is active and up to date.
- `past_due`: the latest automatic charge failed; show the "Pay / Retry" button.
- `cancelled`: contract cancelled; hide checkout button.

### `POST /api/maintenance/public/checkout`

Creates a hosted Recurrente recurring checkout session (credit/debit card, charged automatically every N days starting on the payment date).

**Request body**
```json
{
  "success_url": "https://app-del-cliente.vercel.app/mantenimiento/exito",
  "cancel_url": "https://app-del-cliente.vercel.app/mantenimiento/cancelado"
}
```

> Both URLs must be HTTPS and match the exact `allowed_return_origin` configured on the contract in Bosque.

**200 OK**
```json
{
  "checkout_url": "https://app.recurrente.com/c/...",
  "checkout_id": "chk_..."
}
```

**Error codes**
- `400`: invalid or disallowed return URLs.
- `401`: missing or invalid bearer token.
- `409`: contract is already `active` or `cancelled`.

---

## 3. Ready-to-Paste Prompt for the Client App

Copy and paste the prompt below into your coding agent inside the **client app repository**:

```text
Implement a "Mantenimiento" billing page in this Next.js / Vercel app connected to my central billing backend (Bosque).

### Architecture & Security Constraints (STRICT)
1. Never put Recurrente keys or billing logic in this repo.
2. Read `BOSQUE_MAINTENANCE_API_URL` and `BOSQUE_MAINTENANCE_TOKEN` strictly on the server (Route Handlers / Server Components). Never expose `BOSQUE_MAINTENANCE_TOKEN` to the browser or prefix it with `NEXT_PUBLIC_`.
3. Every response from our proxy routes must include `Cache-Control: no-store`.

### Backend Proxy Routes to Create
1. `GET /api/mantenimiento/status`
   - Calls `GET ${BOSQUE_MAINTENANCE_API_URL}/api/maintenance/public/status` with `Authorization: Bearer ${BOSQUE_MAINTENANCE_TOKEN}` and `cache: "no-store"`.
   - Returns the JSON payload as-is (status, amount, billing_interval_days, currency, next_due_date, last_payment_at, client_name, project_name).
   - Returns a clean 503 if the env vars are not configured.

2. `POST /api/mantenimiento/checkout`
   - Derives the canonical HTTPS origin of this app from `NEXT_PUBLIC_APP_URL` or `VERCEL_PROJECT_PRODUCTION_URL` (falling back to the request origin in local dev).
   - Calls `POST ${BOSQUE_MAINTENANCE_API_URL}/api/maintenance/public/checkout` with:
     - `Authorization: Bearer ${BOSQUE_MAINTENANCE_TOKEN}`
     - JSON body:
       ```json
       {
         "success_url": "<ORIGIN>/mantenimiento/exito",
         "cancel_url": "<ORIGIN>/mantenimiento/cancelado"
       }
       ```
   - Returns `{ checkout_url }` to the client so the browser redirects to Recurrente's hosted card checkout.

### Pages / UI to Create (neutral Spanish UI copy, matching this app's existing design system)
1. `/mantenimiento` (protected for admin/owner of this client app if auth exists):
   - Loads status from `/api/mantenimiento/status`.
   - Displays a clear status card:
     - Project name & plan price (e.g. `Q250.00 cada 30 días`).
     - Status badge:
       - `active`: "Al día" (green), next charge date, last payment date. Hide pay button.
       - `pending_activation`: "Pendiente de activar" (blue/info). Show primary CTA button **"Activar pago automático con tarjeta"** that calls `POST /api/mantenimiento/checkout` and redirects to `checkout_url`.
       - `past_due`: "Pago pendiente / atrasado" (red/warning). Show clear message that the automatic charge could not be processed and a primary CTA **"Reintentar pago con tarjeta"**.
       - `cancelled`: "Cancelado" (muted). Show contact notice.
   - Include a small "Actualizar estado" button and loading/error states.

2. `/mantenimiento/exito`:
   - Confirmation screen thanking the client for their payment.
   - Polls `/api/mantenimiento/status` a few times (e.g. every 2s up to 5 attempts) until `status === "active"` so the user sees live confirmation once the webhook finishes, with a button to return to `/mantenimiento`.

3. `/mantenimiento/cancelado`:
   - Friendly message that no charge was made, with a button to return to `/mantenimiento` and try again.

### Verification
- Run `npm run lint` and `npm run build` (and existing tests if present) to ensure zero TypeScript or build errors.
```
