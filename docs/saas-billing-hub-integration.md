# Multi-Tenant SaaS Billing Hub Integration (Bosque → External SaaS Apps)

This guide documents how an external **multi-tenant SaaS app** (such as **Granja La Bendición**) delegates recurring card billing (**Q250 every 30 days**, anchored to each tenant's first payment) to **Bosque Restauración** using **one single App API Key (`bapp_...`)** for all tenants.

Every registered tenant (e.g. each `farm_id`) automatically receives its own independent contract, Recurrente recurring checkout, receivable in *Finanzas → Cobrar*, and *Cuenta Recurrente* income entry in Bosque.

---

## 1. Environment Variables (SaaS App — Server-Only)

Configure these in the SaaS app's Vercel project (**Settings → Environment Variables**) for Production, Preview, and Development:

> **Security rule:** NEVER prefix `BOSQUE_BILLING_APP_KEY` with `NEXT_PUBLIC_`. All calls to Bosque must happen strictly on the server.

```env
BOSQUE_MAINTENANCE_API_URL=https://plan-restauraci-n.vercel.app
BOSQUE_BILLING_APP_KEY=bapp_REEMPLAZAR_CON_LA_LLAVE_DE_LA_APP
```

To generate `BOSQUE_BILLING_APP_KEY`:
1. In Bosque, open `/suscriptores` → **Mantenimientos** → click **Conectar App SaaS**.
2. Set:
   - **Nombre:** `Granja La Bendición` (slug: `granja-la-bendicion`)
   - **Monto / Ciclo:** `250` `GTQ`, cada `30` días
   - **Prueba (días):** `14` (or `0` to require card payment immediately)
   - **Origen HTTPS:** the exact production origin of the SaaS app (no trailing slash)
3. Copy the one-time `BOSQUE_BILLING_APP_KEY` shown on creation.

---

## 2. Server-to-Server API Contract

Base URL: `${BOSQUE_MAINTENANCE_API_URL}`  
Authentication header on all endpoints:

```http
Authorization: Bearer <BOSQUE_BILLING_APP_KEY>
```

### `POST /api/billing-hub/tenants/ensure`
Idempotently provisions (or updates name/email for) a tenant under this SaaS app. Call this right after onboarding creates a farm, and safely re-call if a tenant was never provisioned.

**Request**
```json
{
  "external_tenant_id": "42",
  "client_name": "Granja El Amanecer",
  "client_email": "dueno@amanecer.gt",
  "start_trial": true
}
```

**200 / 201 Response**
```json
{
  "created": true,
  "tenant": {
    "external_tenant_id": "42",
    "client_name": "Granja El Amanecer",
    "project_name": "Granja La Bendición",
    "status": "trialing",
    "amount": 250,
    "billing_interval_days": 30,
    "currency": "GTQ",
    "next_due_date": "2027-01-11",
    "trial_ends_at": "2027-01-11T20:00:00.000Z",
    "last_payment_at": null,
    "access_allowed": true
  }
}
```

### `GET /api/billing-hub/tenants/:tenantId/status`
Returns the tenant's live billing status and `access_allowed` boolean (`true` if `active` or unexpired `trialing`; `false` if trial expired, `pending_activation`, `past_due`, or `cancelled`).

### `POST /api/billing-hub/tenants/:tenantId/checkout`
Creates a Recurrente recurring card checkout (**Q250 every 30 days**) bound to that specific tenant (`external_tenant_id`). Auto-provisions the tenant if `client_name` is included and it did not exist yet.

**Request**
```json
{
  "success_url": "https://tu-app-granja.vercel.app/mantenimiento/exito",
  "cancel_url": "https://tu-app-granja.vercel.app/mantenimiento/cancelado",
  "client_name": "Granja El Amanecer",
  "client_email": "dueno@amanecer.gt"
}
```

**200 Response**
```json
{
  "checkout_url": "https://app.recurrente.com/c/...",
  "checkout_id": "chk_..."
}
```

### `GET /api/billing-hub/tenants/:tenantId/payments`
Returns the complete confirmed payment history for a tenant **joined with its official SAT FEL invoice links from Bosque** (Single Source of Truth for both payments and PDFs — prevents missed months and avoids duplicate invoice uploads).

**200 Response**
```json
{
  "payments": [
    {
      "payment_id": "uuid",
      "paid_at": "2026-12-28T20:00:05.000Z",
      "amount": 250,
      "currency": "GTQ",
      "payment_method": "card",
      "status": "paid",
      "dte_number": "A1B2C3D4-...",
      "invoice_file_name": "fel-dic-2026.pdf",
      "invoice_download_url": "https://plan-restauraci-n.vercel.app/api/invoices/download/fel_..."
    }
  ]
}
```

### `GET /api/billing-hub/tenants/:tenantId/invoices`
Returns the SAT FEL invoices archived in Bosque for this specific tenant so the farm owner can view and download their official PDFs right inside `/mantenimiento`.

**200 Response**
```json
{
  "invoices": [
    {
      "id": "uuid",
      "issue_date": "2026-12-28",
      "period_month": "2026-12",
      "amount": 250,
      "currency": "GTQ",
      "dte_number": "A1B2C3D4-...",
      "project_label": "Granja La Bendición",
      "file_name": "fel-dic-2026.pdf",
      "download_url": "https://plan-restauraci-n.vercel.app/api/invoices/download/fel_..."
    }
  ]
}
```

---

## 3. Ready-to-Paste Prompt for the Granja La Bendición Agent

Copy and paste the prompt below into your coding agent inside the **Granja La Bendición** repository:

```text
Upgrade this multi-tenant farm management app into a complete self-serve SaaS connected to my central Bosque Billing Hub (Q250 every 30 days per farm via Recurrente).

### Important Context (Already Verified in This Repo)
- Every domain table already isolates data by `farm_id` with RLS, and `/register`, `/onboarding`, `/invite`, and `farms.subscription_status` already exist.
- However, `src/features/maintenance/` currently uses a single static `BOSQUE_MAINTENANCE_TOKEN` (1 contract for the whole app), `createFarmAction` hardcodes `subscription_status: "active"`, and `src/proxy.ts` redirects unauthenticated `/` straight to `/login` with no landing page.
- Fix all three cleanly below.

### 1. Database Migration (Supabase)
Create a new migration adding billing sync & grandfathering columns to `public.farms`:
- `trial_ends_at timestamptz`
- `billing_exempt boolean not null default false` (so selected existing/demo farms can be exempted from the paywall if needed)
- `billing_last_synced_at timestamptz`
- `billing_next_due_date date`
- Preserve the 2 currently existing farms without breaking them (keep them operational until explicitly switched; do not lock out existing data during migration).

### 2. Refactor `src/features/maintenance/` to Per-Farm Multi-Tenant Mode
- Replace `BOSQUE_MAINTENANCE_TOKEN` with `BOSQUE_BILLING_APP_KEY` (server-only, never `NEXT_PUBLIC_`; keep `BOSQUE_MAINTENANCE_API_URL`, update `.env.example`).
- Update `bosque-client.ts` to call Bosque's multi-tenant Billing Hub endpoints using `Authorization: Bearer ${BOSQUE_BILLING_APP_KEY}` and `external_tenant_id = String(farm.id)`:
  - `ensureBosqueTenant({ tenantId, clientName, clientEmail, startTrial })` → `POST ${baseUrl}/api/billing-hub/tenants/ensure`
  - `fetchBosqueTenantStatus(tenantId)` → `GET ${baseUrl}/api/billing-hub/tenants/${encodeURIComponent(tenantId)}/status`
  - `createBosqueTenantCheckout({ tenantId, clientName, clientEmail, successUrl, cancelUrl })` → `POST ${baseUrl}/api/billing-hub/tenants/${encodeURIComponent(tenantId)}/checkout`
- Update Zod schemas to include `trialing` status, `trial_ends_at: string | null`, `external_tenant_id: string`, and `access_allowed: boolean`.
- Update `GET /api/mantenimiento/status`:
  - Uses `ctx.farm.id` from `requireRole(["owner", "admin"])`.
  - If Bosque returns `404` (farm predated billing hub), call `ensureBosqueTenant` automatically and return the provisioned status.
  - Sync the returned `status`, `trial_ends_at`, `next_due_date`, and `billing_last_synced_at` back into `public.farms` (using server/admin client or owner RLS) so layout checks stay fast.
- Update `POST /api/mantenimiento/checkout`:
  - Uses `ctx.farm.id`, `ctx.farm.name`, and `ctx.userEmail` so each farm gets its own Recurrente subscription checkout.
- Update `/mantenimiento` UI copy from "Mantenimiento" to **"Suscripción y Plan"** (keep the routes `/mantenimiento`, `/mantenimiento/exito`, `/mantenimiento/cancelado` so existing links stay valid) and support the `trialing` state ("Prueba gratuita · X días restantes" + primary CTA **"Activar plan con tarjeta (Q250 / 30 días)"**).

### 3. Onboarding Provisioning (`src/features/auth/services/actions.ts`)
- Stop hardcoding `subscription_status: "active"` in `createFarmAction`.
- When a new farm is created:
  - Call `ensureBosqueTenant({ tenantId: String(farm.id), clientName: farm.name, clientEmail: user.email })` on the server (with graceful fallback to a local 14-day `trialing` status if Bosque is momentarily unreachable, retried on next status sync).
  - Save the returned `status` (`trialing` or `pending_activation`), `trial_ends_at`, and `billing_next_due_date` on the newly created `farms` row.

### 4. Subscription Access Gate (`src/app/(app)/layout.tsx`)
- Check `ctx.farm`:
  - Allow full workspace access if `billing_exempt === true`, OR `subscription_status === "active"`, OR (`subscription_status === "trialing"` and `trial_ends_at > now`).
  - If `billing_last_synced_at` is older than 5 minutes and status is not `billing_exempt`, perform a fast background/server re-sync against Bosque before blocking (so a freshly paid customer is never stuck behind stale cache).
  - If access is NOT allowed (`pending_activation`, expired `trialing`, `past_due`, `cancelled`):
    - Allow `/mantenimiento*` and `/settings` (or render a clean paywall gate inside the workspace for any other route) guiding the owner to activate their Q250 / 30-day card subscription.
    - For non-owner team members (`role !== "owner" && role !== "admin"`), show a clear message: "La suscripción de esta granja está pendiente. Contacta al administrador de la granja."
  - When in active trial with ≤ 5 days left, show a subtle dismissible top banner with a link to `/mantenimiento`.

### 5. Public SaaS Landing Page (`/`)
- Update `src/proxy.ts` so `/` is public for unauthenticated visitors (keep `/login`, `/register`, `/auth/callback`, `/invite` public).
- For unauthenticated visitors at `/`, render a polished, high-trust Spanish SaaS landing page matching the app's existing design system & tokens:
  - Clear value proposition for poultry farms (control de galeras/lotes, producción diaria de huevos, inventario de concentrado, ventas al crédito y clientes, gastos/rentabilidad real por lote, captura con IA).
  - Transparent single-plan pricing card: **Q250 cada 30 días** (pago automático con tarjeta de crédito/débito, sin contratos forzosos, cancela cuando quieras) + primary CTA **"Crear mi granja"** → `/register` and secondary **"Iniciar sesión"** → `/login`.
- Authenticated users visiting `/` continue going directly into their farm dashboard.

### Verification
- Update and expand unit tests for the new per-farm Bosque client, access-gate logic (exempt, active, active trial, expired trial, past_due), and canonical URLs.
- Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` until 100% green.
```

---

## 4. Follow-Up Prompt: Align Granja's Payment History & SAT Invoices with Bosque (Single Source of Truth)

Paste this prompt into the **Granja La Bendición** agent so Granja pulls the complete payment history and official SAT FEL PDFs directly from Bosque (no split-brain invoice storage):

```text
Align Granja La Bendición's billing history and SAT FEL invoices with Bosque as the Single Source of Truth using Bosque's new `GET /api/billing-hub/tenants/:tenantId/payments` endpoint.

### Why
Bosque now owns the unified SAT FEL invoice vault (`sat_invoices` + private Storage + automatic 5% SAT declaration reminders + WhatsApp/Email delivery) and exposes every confirmed payment + its permanent SAT PDF download link per tenant at `GET /api/billing-hub/tenants/:tenantId/payments`.

### Changes to Make
1. In `src/features/maintenance/types/maintenance.ts`, add `bosqueTenantPaymentsResponseSchema` matching:
   ```json
   {
     "payments": [
       {
         "payment_id": "string",
         "paid_at": "ISO string",
         "amount": 250,
         "currency": "GTQ",
         "payment_method": "card | manual",
         "status": "paid",
         "dte_number": "string | null",
         "invoice_file_name": "string | null",
         "invoice_download_url": "https://... | null"
       }
     ]
   }
   ```
2. In `src/features/maintenance/services/bosque-client.ts`, add `fetchBosqueTenantPayments(tenantId)` calling `GET ${BOSQUE_MAINTENANCE_API_URL}/api/billing-hub/tenants/${encodeURIComponent(String(tenantId))}/payments` with `Authorization: Bearer ${BOSQUE_BILLING_APP_KEY}` and `cache: "no-store"`.
3. Update `GET /api/mantenimiento/payments` (and the sync helper called by `GET /api/mantenimiento/status` and the superadmin **Sincronizar con Bosque** action):
   - Fetch the full payment list from `fetchBosqueTenantPayments(farmId)`.
   - Upsert each payment into `public.farm_billing_payments` keyed by `(farm_id, external_payment_ref = "bosque:" + payment_id)` (if a legacy `bosque:<ISO>` row with the same `paid_at` already exists, update its ref instead of duplicating), storing `dte_number` in `invoice_number` and `invoice_download_url` in a nullable `external_invoice_url` column (add migration if needed).
   - Expose `invoiceDownloadUrl` (preferring `external_invoice_url` from Bosque, falling back to local `billing-invoices` route if an older local file exists) so clients download their SAT FEL PDF in 1 click directly from Bosque's permanent link!
4. In the superadmin Consola SaaS (`/mantenimiento`):
   - Make **Bosque** the primary place to upload SAT FEL invoices: replace/de-emphasize local PDF upload with a clear primary link **"Subir / gestionar facturas SAT en Bosque"** (`${BOSQUE_MAINTENANCE_API_URL}/suscriptores`) so every uploaded SAT invoice is automatically counted in Bosque's monthly 5% SAT declaration and reminders. Keep `billing_exempt`, farm overview, and **Sincronizar con Bosque** right where they are.
5. Verify with `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.
```
