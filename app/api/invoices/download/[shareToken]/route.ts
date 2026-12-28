import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  createSignedInvoiceDownloadUrl,
  findSatInvoiceByShareToken,
} from "@/features/sat-invoices/services/sat-invoices-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Capability-URL download endpoint for private SAT FEL invoices.
 * Validates the unguessable share_token in constant time and redirects via a
 * fresh 60-second signed Supabase Storage URL (or the verified external FEL URL).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ shareToken: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const { shareToken } = await context.params;
    const invoice = await findSatInvoiceByShareToken(
      decodeURIComponent(shareToken || "")
    );
    if (!invoice) {
      outcome = "not_found";
      return NextResponse.json(
        { error: "Factura no encontrada o enlace revocado." },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (invoice.storage_path) {
      const signedUrl = await createSignedInvoiceDownloadUrl(
        invoice.storage_path,
        60
      );
      if (!signedUrl) {
        outcome = "storage_error";
        return NextResponse.json(
          { error: "No se pudo generar el enlace temporal de descarga." },
          { status: 502, headers: { "Cache-Control": "private, no-store" } }
        );
      }
      outcome = "success";
      metric("sat_invoices.downloaded", 1, {
        delivery: "storage",
        outcome: "success",
      });
      return NextResponse.redirect(signedUrl, {
        status: 302,
        headers: {
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }

    if (invoice.external_url) {
      outcome = "success";
      metric("sat_invoices.downloaded", 1, {
        delivery: "external",
        outcome: "success",
      });
      return NextResponse.redirect(invoice.external_url, {
        status: 302,
        headers: {
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }

    outcome = "no_file";
    return NextResponse.json(
      { error: "Esta factura no tiene archivo PDF ni enlace externo adjunto." },
      { status: 404, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    metric("sat_invoices.downloaded", 1, { outcome: "error" });
    console.error(
      "[sat-invoice-download] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "No se pudo descargar la factura." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  } finally {
    metric(
      "sat_invoices.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "download", outcome }
    );
  }
}
