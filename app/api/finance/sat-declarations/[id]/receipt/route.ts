import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  downloadSatDeclarationReceiptBytes,
  getFinanceSatDeclarationById,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

function sanitizeDownloadFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\r\n"\\]/g, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .slice(0, 140);
  return cleaned || fallback;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const sb = await createClient();
  const {
    data: { user },
    error,
  } = await sb.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID de declaración inválido." }, { status: 400 });
  }

  const declaration = await getFinanceSatDeclarationById(user.id, id);
  if (!declaration || !declaration.receipt_storage_path) {
    return NextResponse.json(
      { error: "Comprobante de declaración SAT no encontrado." },
      { status: 404 }
    );
  }

  const bytes = await downloadSatDeclarationReceiptBytes(
    declaration.receipt_storage_path
  );
  if (!bytes) {
    return NextResponse.json(
      { error: "No se pudo descargar el comprobante almacenado." },
      { status: 404 }
    );
  }

  const mimeType = declaration.receipt_mime_type || "application/pdf";
  const fileName = sanitizeDownloadFilename(
    declaration.receipt_file_name,
    `declaracion-sat-${declaration.period_month}.pdf`
  );

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `inline; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
