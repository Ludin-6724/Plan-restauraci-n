import { describe, expect, it, vi } from "vitest";
import type { SatInvoice } from "../../types";
import {
  listPublicTenantPaymentsForApp,
  uploadAndLinkSatInvoice,
  type SatInvoiceServiceDeps,
} from "../sat-invoices-service";

function makeInvoice(overrides: Partial<SatInvoice> = {}): SatInvoice {
  return {
    id: "inv-1",
    owner_user_id: "owner-1",
    source_kind: "maintenance_event",
    source_record_id: "evt-1",
    contract_id: "contract-1",
    saas_user_id: null,
    transaction_id: "tx-1",
    invoice_source: "development",
    client_name: "Granja El Amanecer",
    client_email: "dueno@amanecer.gt",
    client_phone: "50255551234",
    client_nit: "1234567-8",
    project_label: "Granja La Bendición",
    period_month: "2026-12",
    issue_date: "2026-12-28",
    amount: 250,
    currency: "GTQ",
    dte_number: "DTE-12345",
    external_url: "",
    storage_path: "owner-1/2026-12/file.pdf",
    file_name: "fel-diciembre.pdf",
    mime_type: "application/pdf",
    share_token: "fel_token_123456789012345678901234",
    delivered_via_whatsapp_at: null,
    delivered_via_email_at: null,
    notes: "",
    created_at: "2026-12-28T20:00:00.000Z",
    updated_at: "2026-12-28T20:00:00.000Z",
    ...overrides,
  };
}

describe("uploadAndLinkSatInvoice", () => {
  it("uploads PDF to private storage, inserts invoice, and triggers backlink sync", async () => {
    const deps: SatInvoiceServiceDeps = {
      uploadFile: vi.fn(async () => "owner-1/2026-12/abc.pdf"),
      removeFile: vi.fn(async () => undefined),
      insertInvoice: vi.fn(async (input) =>
        makeInvoice({
          storage_path: input.storage_path,
          share_token: input.share_token,
          dte_number: input.dte_number,
          client_nit: input.client_nit,
        })
      ),
      syncBacklinks: vi.fn(async () => undefined),
    };

    const res = await uploadAndLinkSatInvoice(
      "owner-1",
      {
        source_kind: "maintenance_event",
        source_record_id: "evt-1",
        contract_id: "contract-1",
        transaction_id: "tx-1",
        invoice_source: "development",
        client_name: "Granja El Amanecer",
        client_nit: "1234567-k",
        amount: 250,
        issue_date: "2026-12-28",
        dte_number: "DTE-12345",
        file: {
          bytes: new Uint8Array([37, 80, 68, 70]), // %PDF
          fileName: "fel-dic.pdf",
          mimeType: "application/pdf",
        },
      },
      "https://plan-restauraci-n.vercel.app",
      deps
    );

    expect(deps.uploadFile).toHaveBeenCalledTimes(1);
    expect(deps.insertInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        client_nit: "1234567-K",
        period_month: "2026-12",
        storage_path: "owner-1/2026-12/abc.pdf",
      })
    );
    expect(deps.syncBacklinks).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: "owner-1",
        downloadUrl: res.download_url,
      })
    );
    expect(res.download_url).toContain("/api/invoices/download/fel_");
  });

  it("cleans up uploaded storage file if DB insert fails (e.g. duplicate invoice)", async () => {
    const deps: SatInvoiceServiceDeps = {
      uploadFile: vi.fn(async () => "owner-1/2026-12/orphan.pdf"),
      removeFile: vi.fn(async () => undefined),
      insertInvoice: vi.fn(async () => {
        throw new Error("Este pago ya tiene una factura SAT registrada.");
      }),
      syncBacklinks: vi.fn(async () => undefined),
    };

    await expect(
      uploadAndLinkSatInvoice(
        "owner-1",
        {
          source_kind: "colibri_card",
          source_record_id: "ev-dup",
          invoice_source: "subscription",
          client_name: "Cliente Dup",
          amount: 100,
          file: {
            bytes: new Uint8Array([37, 80, 68, 70]),
            fileName: "dup.pdf",
            mimeType: "application/pdf",
          },
        },
        "https://plan-restauraci-n.vercel.app",
        deps
      )
    ).rejects.toThrow("Este pago ya tiene una factura SAT registrada.");

    expect(deps.removeFile).toHaveBeenCalledWith("owner-1/2026-12/orphan.pdf");
  });

  it("rejects invoice creation when neither file, URL, nor DTE is supplied", async () => {
    await expect(
      uploadAndLinkSatInvoice(
        "owner-1",
        {
          source_kind: "manual",
          invoice_source: "other",
          client_name: "Sin Adjunto",
          amount: 250,
        },
        "https://plan-restauraci-n.vercel.app"
      )
    ).rejects.toThrow("Adjunta un archivo PDF/imagen");
  });
});

describe("listPublicTenantPaymentsForApp", () => {
  it("merges processed card events with their archived SAT FEL invoices and standalone manual invoices", async () => {
    const payments = await listPublicTenantPaymentsForApp(
      {
        id: "app-granja",
        owner_user_id: "owner-1",
        slug: "granja-la-bendicion",
        display_name: "Granja La Bendición",
        default_amount: 250,
        default_interval_days: 30,
        default_currency: "GTQ",
        trial_days: 14,
        is_invoiced: true,
        allowed_return_origin: "https://granja.vercel.app",
        active: true,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
      "3",
      "https://plan-restauraci-n.vercel.app",
      {
        findContract: vi.fn(async () => ({
          id: "contract-1",
          owner_user_id: "owner-1",
          app_id: "app-granja",
          external_tenant_id: "3",
          client_name: "Granja La Bendición",
          project_name: "Granja La Bendición",
          client_email: "samy@granja.gt",
          client_phone: "",
          client_nit: "CF",
          amount: 250,
          billing_interval_days: 30,
          currency: "GTQ" as const,
          status: "active" as const,
          is_invoiced: true,
          next_due_date: "2027-01-27",
          trial_ends_at: null,
          current_receivable_id: null,
          provider_subscription_id: "sub_1",
          provider_customer_id: "cus_1",
          allowed_return_origin: "https://granja.vercel.app",
          last_payment_at: "2026-12-28T20:00:00.000Z",
          last_payment_amount: 250,
          consecutive_failures: 0,
          notes: "",
          cancelled_at: null,
          created_at: "2026-11-28T00:00:00.000Z",
          updated_at: "2026-12-28T20:00:00.000Z",
        })),
        listEvents: vi.fn(async () => [
          {
            id: "evt-dec",
            contract_id: "contract-1",
            provider_event_id: "pe_2",
            provider_intent_id: "pi_2",
            event_type: "payment_intent.succeeded",
            kind: "payment_succeeded" as const,
            status: "processed" as const,
            amount: 250,
            currency: "GTQ",
            transaction_id: "tx-2",
            receivable_id: "rec-2",
            invoice_url: "",
            error_message: "",
            created_at: "2026-12-28T20:00:00.000Z",
            processed_at: "2026-12-28T20:00:05.000Z",
          },
          {
            id: "evt-failed",
            contract_id: "contract-1",
            provider_event_id: "pe_fail",
            provider_intent_id: "pi_fail",
            event_type: "payment_intent.failed",
            kind: "payment_failed" as const,
            status: "processed" as const,
            amount: 250,
            currency: "GTQ",
            transaction_id: null,
            receivable_id: null,
            invoice_url: "",
            error_message: "",
            created_at: "2026-12-20T10:00:00.000Z",
            processed_at: "2026-12-20T10:00:05.000Z",
          },
        ]),
        listInvoices: vi.fn(async () => [
          makeInvoice({
            id: "inv-dec",
            source_kind: "maintenance_event",
            source_record_id: "evt-dec",
            dte_number: "DTE-DEC",
            file_name: "fel-dec.pdf",
            share_token: "fel_dec_token_12345678901234567890",
          }),
          makeInvoice({
            id: "inv-nov-manual",
            source_kind: "manual",
            source_record_id: null,
            issue_date: "2026-11-28",
            period_month: "2026-11",
            dte_number: "DTE-NOV",
            file_name: "fel-nov.pdf",
            share_token: "fel_nov_token_12345678901234567890",
          }),
        ]),
      }
    );

    expect(payments).toHaveLength(2);
    expect(payments[0]).toEqual({
      payment_id: "evt-dec",
      paid_at: "2026-12-28T20:00:05.000Z",
      amount: 250,
      currency: "GTQ",
      payment_method: "card",
      status: "paid",
      dte_number: "DTE-DEC",
      invoice_file_name: "fel-dec.pdf",
      invoice_download_url:
        "https://plan-restauraci-n.vercel.app/api/invoices/download/fel_dec_token_12345678901234567890",
    });
    expect(payments[1]?.payment_id).toBe("inv_inv-nov-manual");
    expect(payments[1]?.payment_method).toBe("manual");
  });

  it("deduplicates processed events sharing the same provider_intent_id or FEL invoice_url and keeps the earliest payment_id", async () => {
    const payments = await listPublicTenantPaymentsForApp(
      {
        id: "app-granja",
        owner_user_id: "owner-1",
        slug: "granja-la-bendicion",
        display_name: "Granja La Bendición",
        default_amount: 250,
        default_interval_days: 30,
        default_currency: "GTQ",
        trial_days: 14,
        is_invoiced: true,
        allowed_return_origin: "https://granja.vercel.app",
        active: true,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
      "3",
      "https://plan-restauraci-n.vercel.app",
      {
        findContract: vi.fn(async () => ({
          id: "contract-1",
          owner_user_id: "owner-1",
          app_id: "app-granja",
          external_tenant_id: "3",
          client_name: "Granja La Bendición",
          project_name: "Granja La Bendición",
          client_email: "samy@granja.gt",
          client_phone: "",
          client_nit: "CF",
          amount: 250,
          billing_interval_days: 30,
          currency: "GTQ" as const,
          status: "active" as const,
          is_invoiced: true,
          next_due_date: "2027-01-28",
          trial_ends_at: null,
          current_receivable_id: null,
          provider_subscription_id: "su_upgyaipb",
          provider_customer_id: "cus_1",
          allowed_return_origin: "https://granja.vercel.app",
          last_payment_at: "2026-12-30T02:28:48.000Z",
          last_payment_amount: 250,
          consecutive_failures: 0,
          notes: "",
          cancelled_at: null,
          created_at: "2026-12-28T00:00:00.000Z",
          updated_at: "2026-12-30T02:28:48.000Z",
        })),
        listEvents: vi.fn(async () => [
          {
            id: "evt-unified-later",
            contract_id: "contract-1",
            provider_event_id: "in_7kbuthky",
            provider_intent_id: "in_7kbuthky",
            event_type: "intent.succeeded",
            kind: "payment_succeeded" as const,
            status: "processed" as const,
            amount: 250,
            currency: "GTQ",
            transaction_id: "tx-2",
            receivable_id: "rec-1",
            invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
            error_message: "",
            created_at: "2026-12-30T02:28:45.508Z",
            processed_at: "2026-12-30T02:28:48.326Z",
          },
          {
            id: "evt-legacy-first",
            contract_id: "contract-1",
            provider_event_id: "pa_9japccyf",
            provider_intent_id: "pa_9japccyf",
            event_type: "payment_intent.succeeded",
            kind: "payment_succeeded" as const,
            status: "processed" as const,
            amount: 250,
            currency: "GTQ",
            transaction_id: "tx-1",
            receivable_id: "rec-1",
            invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
            error_message: "",
            created_at: "2026-12-30T02:28:45.368Z",
            processed_at: "2026-12-30T02:28:48.181Z",
          },
        ]),
        listInvoices: vi.fn(async () => []),
      }
    );

    expect(payments).toHaveLength(1);
    expect(payments[0]?.payment_id).toBe("evt-legacy-first");
    expect(payments[0]?.invoice_download_url).toBe(
      "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9"
    );
  });
});
