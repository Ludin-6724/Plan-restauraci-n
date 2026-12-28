import { describe, expect, it, vi } from "vitest";
import type { SatInvoice } from "../../types";
import {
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
