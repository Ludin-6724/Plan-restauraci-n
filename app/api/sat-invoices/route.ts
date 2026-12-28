import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { resolveSafeRequestOrigin } from "@/lib/security/origins";
import { todayInGuatemala } from "@/features/client-maintenance/utils/maintenance-rules";
import {
  SAT_INVOICE_CATEGORIES,
  SAT_INVOICE_SOURCE_KINDS,
  type SatInvoiceCategory,
  type SatInvoiceSourceKind,
} from "@/features/sat-invoices/types";
import {
  getSatInvoicesDashboardForOwner,
  uploadAndLinkSatInvoice,
} from "@/features/sat-invoices/services/sat-invoices-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireOwner() {
  const sb = await createClient();
  const {
    data: { user },
    error,
  } = await sb.auth.getUser();
  if (error || !user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "No autenticado." }, { status: 401 }),
    };
  }
  if (!isBosqueOwnerEmail(user.email)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      ),
    };
  }
  return { ok: true as const, user };
}

export async function GET(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const url = new URL(request.url);
    const monthParam = (url.searchParams.get("month") ?? "").trim();
    const periodMonth = /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : todayInGuatemala().slice(0, 7);
    const origin = resolveSafeRequestOrigin(request);

    const dashboard = await getSatInvoicesDashboardForOwner(
      auth.user.id,
      periodMonth,
      origin
    );
    outcome = "success";
    metric("sat_invoices.dashboard.loaded", 1, { outcome: "success" });

    return NextResponse.json(dashboard, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("sat_invoices.dashboard.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las facturas SAT.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "sat_invoices.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "list", outcome }
    );
  }
}

function readFormString(fd: FormData, key: string): string {
  const val = fd.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function readOptionalUuid(fd: FormData, key: string): string | null {
  const raw = readFormString(fd, key);
  if (!raw) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    raw
  )
    ? raw
    : null;
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Envía los datos en formato multipart/form-data." },
        { status: 400 }
      );
    }

    const rawKind = readFormString(formData, "source_kind") || "manual";
    const sourceKind: SatInvoiceSourceKind = (
      SAT_INVOICE_SOURCE_KINDS as readonly string[]
    ).includes(rawKind)
      ? (rawKind as SatInvoiceSourceKind)
      : "manual";

    const rawCat = readFormString(formData, "invoice_source") || "subscription";
    const invoiceSource: SatInvoiceCategory = (
      SAT_INVOICE_CATEGORIES as readonly string[]
    ).includes(rawCat)
      ? (rawCat as SatInvoiceCategory)
      : "subscription";

    const clientName = readFormString(formData, "client_name");
    const amount = Number(readFormString(formData, "amount"));
    if (!clientName) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Ingresa el nombre del cliente." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "El monto de la factura debe ser mayor a 0." },
        { status: 400 }
      );
    }

    const fileEntry = formData.get("file");
    let filePayload: {
      bytes: Uint8Array;
      fileName: string;
      mimeType: string;
    } | null = null;

    if (fileEntry instanceof File && fileEntry.size > 0) {
      const arrayBuf = await fileEntry.arrayBuffer();
      filePayload = {
        bytes: new Uint8Array(arrayBuf),
        fileName: fileEntry.name || "factura-fel.pdf",
        mimeType: fileEntry.type || "application/pdf",
      };
    }

    const origin = resolveSafeRequestOrigin(request);
    const currencyRaw = readFormString(formData, "currency").toUpperCase();

    const invoice = await uploadAndLinkSatInvoice(
      auth.user.id,
      {
        source_kind: sourceKind,
        source_record_id: readOptionalUuid(formData, "source_record_id"),
        contract_id: readOptionalUuid(formData, "contract_id"),
        saas_user_id: readOptionalUuid(formData, "saas_user_id"),
        transaction_id: readOptionalUuid(formData, "transaction_id"),
        invoice_source: invoiceSource,
        client_name: clientName,
        client_email: readFormString(formData, "client_email"),
        client_phone: readFormString(formData, "client_phone"),
        client_nit: readFormString(formData, "client_nit"),
        project_label: readFormString(formData, "project_label"),
        issue_date: readFormString(formData, "issue_date") || undefined,
        amount,
        currency: currencyRaw === "USD" ? "USD" : "GTQ",
        dte_number: readFormString(formData, "dte_number"),
        external_url: readFormString(formData, "external_url"),
        notes: readFormString(formData, "notes"),
        file: filePayload,
      },
      origin
    );

    outcome = "success";
    metric("sat_invoices.mutated", 1, {
      action: "upload",
      source_kind: sourceKind,
      has_file: filePayload ? "true" : "false",
      outcome: "success",
    });

    return NextResponse.json(
      { invoice },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("sat_invoices.mutated", 1, { action: "upload", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo subir la factura SAT.";
    const status =
      msg.includes("Formato") ||
      msg.includes("límite") ||
      msg.includes("Adjunta") ||
      msg.includes("URL HTTPS") ||
      msg.includes("ya tiene una factura")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "sat_invoices.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "upload", outcome }
    );
  }
}
