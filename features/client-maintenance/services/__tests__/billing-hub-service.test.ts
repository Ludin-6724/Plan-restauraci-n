import { describe, expect, it, vi } from "vitest";
import type {
  ClientMaintenanceContract,
  ExternalBillingApp,
} from "../../types";
import {
  evaluateTenantAccess,
  normalizeAppSlug,
} from "../../utils/maintenance-rules";
import {
  createTenantCheckoutForApp,
  ensureTenantForApp,
  getTenantStatusForApp,
  type BillingHubServiceDeps,
} from "../billing-hub-service";

function makeApp(overrides: Partial<ExternalBillingApp> = {}): ExternalBillingApp {
  return {
    id: "app-granja-1",
    owner_user_id: "owner-uuid",
    slug: "granja-la-bendicion",
    display_name: "Granja La Bendición",
    default_amount: 250,
    default_interval_days: 30,
    default_currency: "GTQ",
    trial_days: 14,
    is_invoiced: true,
    allowed_return_origin: "https://granja.vercel.app",
    active: true,
    created_at: "2026-12-28T16:00:00.000Z",
    updated_at: "2026-12-28T16:00:00.000Z",
    ...overrides,
  };
}

function makeContract(
  overrides: Partial<ClientMaintenanceContract> = {}
): ClientMaintenanceContract {
  return {
    id: "contract-tenant-42",
    owner_user_id: "owner-uuid",
    app_id: "app-granja-1",
    external_tenant_id: "42",
    client_name: "Granja El Amanecer",
    project_name: "Granja La Bendición",
    client_email: "dueno@amanecer.gt",
    client_phone: "",
    client_nit: "CF",
    amount: 250,
    billing_interval_days: 30,
    currency: "GTQ",
    status: "trialing",
    is_invoiced: true,
    next_due_date: "2027-01-11",
    trial_ends_at: "2027-01-11T20:00:00.000Z",
    current_receivable_id: "rec-42",
    provider_subscription_id: "",
    provider_customer_id: "",
    allowed_return_origin: "https://granja.vercel.app",
    last_payment_at: null,
    last_payment_amount: null,
    consecutive_failures: 0,
    notes: "",
    cancelled_at: null,
    created_at: "2026-12-28T20:00:00.000Z",
    updated_at: "2026-12-28T20:00:00.000Z",
    ...overrides,
  };
}

function makeDeps(
  overrides: Partial<BillingHubServiceDeps> = {}
): BillingHubServiceDeps {
  return {
    now: () => new Date("2026-12-28T20:00:00.000Z"),
    allowLocalHttp: () => false,
    findContractByAppAndTenant: vi.fn(async () => null),
    insertContract: vi.fn(async (input) =>
      makeContract({
        external_tenant_id: input.external_tenant_id ?? "42",
        client_name: input.client_name,
        client_email: input.client_email,
        status: input.status ?? "pending_activation",
        next_due_date: input.next_due_date,
        trial_ends_at: input.trial_ends_at ?? null,
        current_receivable_id: input.current_receivable_id,
      })
    ),
    updateContract: vi.fn(async (_id, patch) =>
      makeContract(patch as Partial<ClientMaintenanceContract>)
    ),
    createReceivable: vi.fn(async () => ({ id: "rec-initial-42" })),
    createCheckout: vi.fn(async () => ({
      checkoutId: "chk_granja_42",
      checkoutUrl: "https://app.recurrente.com/c/chk_granja_42",
    })),
    ...overrides,
  };
}

describe("billing hub rules", () => {
  it("normalizes Spanish app names to URL-safe slugs", () => {
    expect(normalizeAppSlug("Granja La Bendición")).toBe("granja-la-bendicion");
    expect(normalizeAppSlug("  Mi App SaaS #1! ")).toBe("mi-app-saas-1");
  });

  it("evaluates tenant access across active, active trial, expired trial, past_due, cancelled", () => {
    const now = new Date("2026-12-28T20:00:00.000Z");

    expect(
      evaluateTenantAccess({ status: "active", trialEndsAt: null, now })
    ).toEqual({ effectiveStatus: "active", accessAllowed: true });

    expect(
      evaluateTenantAccess({
        status: "trialing",
        trialEndsAt: "2027-01-05T00:00:00.000Z",
        now,
      })
    ).toEqual({ effectiveStatus: "trialing", accessAllowed: true });

    expect(
      evaluateTenantAccess({
        status: "trialing",
        trialEndsAt: "2026-12-20T00:00:00.000Z",
        now,
      })
    ).toEqual({ effectiveStatus: "pending_activation", accessAllowed: false });

    expect(
      evaluateTenantAccess({ status: "past_due", trialEndsAt: null, now })
    ).toEqual({ effectiveStatus: "past_due", accessAllowed: false });

    expect(
      evaluateTenantAccess({ status: "cancelled", trialEndsAt: null, now })
    ).toEqual({ effectiveStatus: "cancelled", accessAllowed: false });
  });
});

describe("ensureTenantForApp", () => {
  it("provisions a new farm tenant with 14-day trial WITHOUT creating a premature receivable, idempotently", async () => {
    const store = new Map<string, ClientMaintenanceContract>();
    const deps = makeDeps({
      findContractByAppAndTenant: vi.fn(async (appId, tenantId) => {
        return store.get(`${appId}:${tenantId}`) ?? null;
      }),
      insertContract: vi.fn(async (input) => {
        const created = makeContract({
          app_id: input.app_id ?? "app-granja-1",
          external_tenant_id: input.external_tenant_id ?? "42",
          client_name: input.client_name,
          client_email: input.client_email,
          status: input.status ?? "trialing",
          next_due_date: input.next_due_date,
          trial_ends_at: input.trial_ends_at ?? null,
          current_receivable_id: input.current_receivable_id,
        });
        store.set(`${created.app_id}:${created.external_tenant_id}`, created);
        return created;
      }),
    });

    const app = makeApp({ trial_days: 14 });
    const first = await ensureTenantForApp(
      app,
      {
        external_tenant_id: "42",
        client_name: "Granja El Amanecer",
        client_email: "dueno@amanecer.gt",
      },
      deps
    );

    expect(first.created).toBe(true);
    expect(first.status.status).toBe("trialing");
    expect(first.status.access_allowed).toBe(true);
    expect(first.status.next_due_date).toBe("2027-01-11");
    expect(first.contract.current_receivable_id).toBeNull();
    expect(deps.createReceivable).not.toHaveBeenCalled();

    // Calling again for the same farm_id must NOT create a duplicate contract or receivable
    const second = await ensureTenantForApp(
      app,
      {
        external_tenant_id: "42",
        client_name: "Granja El Amanecer",
        client_email: "dueno@amanecer.gt",
      },
      deps
    );

    expect(second.created).toBe(false);
    expect(deps.createReceivable).not.toHaveBeenCalled();
    expect(deps.insertContract).toHaveBeenCalledTimes(1);
  });

  it("starts immediately in pending_activation when trial_days is 0 without creating a receivable", async () => {
    const deps = makeDeps();
    const app = makeApp({ trial_days: 0 });
    const res = await ensureTenantForApp(
      app,
      { external_tenant_id: "7", client_name: "Granja Sur" },
      deps
    );

    expect(res.status.status).toBe("pending_activation");
    expect(res.status.access_allowed).toBe(false);
    expect(res.status.next_due_date).toBe("2026-12-28");
    expect(res.contract.current_receivable_id).toBeNull();
    expect(deps.createReceivable).not.toHaveBeenCalled();
  });
});

describe("getTenantStatusForApp & createTenantCheckoutForApp", () => {
  it("returns expired trial as pending_activation with access_allowed=false", async () => {
    const deps = makeDeps({
      now: () => new Date("2027-01-15T12:00:00.000Z"),
      findContractByAppAndTenant: vi.fn(async () =>
        makeContract({
          status: "trialing",
          trial_ends_at: "2027-01-11T20:00:00.000Z",
        })
      ),
    });

    const status = await getTenantStatusForApp(makeApp(), "42", deps);
    expect(status?.status).toBe("pending_activation");
    expect(status?.access_allowed).toBe(false);
  });

  it("creates Recurrente Q250/30d checkout for a trialing farm and rejects active/bad-origin", async () => {
    const deps = makeDeps({
      findContractByAppAndTenant: vi.fn(async () => makeContract({ status: "trialing" })),
    });
    const app = makeApp();

    const ok = await createTenantCheckoutForApp(
      app,
      "42",
      {
        successUrl: "https://granja.vercel.app/mantenimiento/exito",
        cancelUrl: "https://granja.vercel.app/mantenimiento/cancelado",
      },
      deps
    );
    expect(ok).toEqual({
      ok: true,
      checkoutUrl: "https://app.recurrente.com/c/chk_granja_42",
      checkoutId: "chk_granja_42",
    });
    expect(deps.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        contractId: "contract-tenant-42",
        amount: 250,
        currency: "GTQ",
        intervalDays: 30,
      })
    );

    const badOrigin = await createTenantCheckoutForApp(
      app,
      "42",
      {
        successUrl: "https://evil.example.com/exito",
        cancelUrl: "https://granja.vercel.app/cancelado",
      },
      deps
    );
    expect(badOrigin.ok).toBe(false);
    if (!badOrigin.ok) expect(badOrigin.status).toBe(400);

    const activeDeps = makeDeps({
      findContractByAppAndTenant: vi.fn(async () => makeContract({ status: "active" })),
    });
    const alreadyActive = await createTenantCheckoutForApp(
      app,
      "42",
      {
        successUrl: "https://granja.vercel.app/exito",
        cancelUrl: "https://granja.vercel.app/cancelado",
      },
      activeDeps
    );
    expect(alreadyActive.ok).toBe(false);
    if (!alreadyActive.ok) expect(alreadyActive.status).toBe(409);
  });
});
