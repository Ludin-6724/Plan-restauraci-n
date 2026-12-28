import { describe, expect, it } from "vitest";
import {
  buildInvoiceDownloadUrl,
  buildWhatsAppInvoiceUrl,
  extensionForInvoiceMime,
  MAX_SAT_INVOICE_FILE_BYTES,
  normalizeGuatemalaPhone,
  normalizeNit,
  normalizeSafeExternalFelUrl,
  validateInvoiceUploadFile,
} from "../sat-invoice-rules";

describe("SAT invoice normalization & validation", () => {
  it("normalizes Guatemalan 8-digit phone numbers to 502 prefix and rejects short numbers", () => {
    expect(normalizeGuatemalaPhone("5555-1234")).toBe("50255551234");
    expect(normalizeGuatemalaPhone("+502 5555 1234")).toBe("50255551234");
    expect(normalizeGuatemalaPhone("1234")).toBe("");
    expect(normalizeGuatemalaPhone("")).toBe("");
  });

  it("normalizes SAT NIT and defaults empty/C/F to CF", () => {
    expect(normalizeNit("")).toBe("CF");
    expect(normalizeNit("c/f")).toBe("CF");
    expect(normalizeNit(" 1234567-k ")).toBe("1234567-K");
  });

  it("validates allowed PDF/image MIME types and 10 MB size ceiling", () => {
    expect(
      validateInvoiceUploadFile({ mimeType: "application/pdf", sizeBytes: 120_000 })
    ).toEqual({ ok: true, mimeType: "application/pdf" });
    expect(
      validateInvoiceUploadFile({ mimeType: "image/jpeg", sizeBytes: 50_000 })
    ).toEqual({ ok: true, mimeType: "image/jpeg" });

    expect(
      validateInvoiceUploadFile({ mimeType: "application/x-msdownload", sizeBytes: 1000 }).ok
    ).toBe(false);
    expect(
      validateInvoiceUploadFile({
        mimeType: "application/pdf",
        sizeBytes: MAX_SAT_INVOICE_FILE_BYTES + 1,
      }).ok
    ).toBe(false);
    expect(extensionForInvoiceMime("application/pdf")).toBe("pdf");
  });

  it("only accepts HTTPS external FEL URLs without credentials", () => {
    expect(normalizeSafeExternalFelUrl("https://fel.sat.gob.gt/doc/123")).toBe(
      "https://fel.sat.gob.gt/doc/123"
    );
    expect(normalizeSafeExternalFelUrl("http://fel.sat.gob.gt/doc/123")).toBe("");
    expect(
      normalizeSafeExternalFelUrl("https://user:pass@fel.sat.gob.gt/doc")
    ).toBe("");
  });

  it("builds WhatsApp invoice share URL with phone and permanent PDF download link", () => {
    const dlUrl = buildInvoiceDownloadUrl(
      "https://plan-restauraci-n.vercel.app/",
      "fel_secret_token_12345678901234567890"
    );
    expect(dlUrl).toBe(
      "https://plan-restauraci-n.vercel.app/api/invoices/download/fel_secret_token_12345678901234567890"
    );

    const waUrl = buildWhatsAppInvoiceUrl({
      clientName: "Samy Morales",
      clientPhone: "5555-8899",
      projectLabel: "Granja La Bendición",
      amount: 250,
      currency: "GTQ",
      periodMonth: "2026-12",
      dteNumber: "DTE-9988",
      downloadUrl: dlUrl,
    });

    expect(waUrl.startsWith("https://wa.me/50255558899?text=")).toBe(true);
    const decoded = decodeURIComponent(waUrl.split("?text=")[1]!);
    expect(decoded).toContain("Hola Samy");
    expect(decoded).toContain("DTE-9988");
    expect(decoded).toContain("Granja La Bendición");
    expect(decoded).toContain(dlUrl);
  });
});
