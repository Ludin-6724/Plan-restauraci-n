import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseAndValidateImageDataUrl } from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { extractTransferProofFromImage } from "@/features/finance-saas/services/transfer-proof-ocr";
import {
  DuplicatePaymentReferenceError,
  listCustomerPaymentProofs,
  submitTransferProofForUser,
} from "@/features/finance-saas/services/saas-service";
import type { PaymentProofConfidence } from "@/features/finance-saas/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 35;

const MAX_IMAGE_BASE64_CHARS = 3_800_000;

const submitProofSchema = z.object({
  imageDataUrl: z.string().max(MAX_IMAGE_BASE64_CHARS).nullable().optional(),
  bankName: z.string().trim().max(120).optional().default(""),
  amountGtq: z.number().positive().max(100_000).nullable().optional(),
  transferDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  referenceNumber: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

function parseImageDataUrl(
  dataUrl: string | null | undefined
): { mimeType: "image/png" | "image/jpeg" | "image/webp"; base64Data: string } | null {
  const validated = parseAndValidateImageDataUrl(dataUrl, 3 * 1024 * 1024);
  if (!validated) return null;
  if (
    validated.mimeType !== "image/png" &&
    validated.mimeType !== "image/jpeg" &&
    validated.mimeType !== "image/webp"
  ) {
    return null;
  }
  return {
    mimeType: validated.mimeType,
    base64Data: validated.base64Data,
  };
}

export async function GET() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const proofs = await listCustomerPaymentProofs(user.id);
    return NextResponse.json({ proofs });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar tu historial de pagos.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = submitProofSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos del comprobante inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const parsedImg = parseImageDataUrl(d.imageDataUrl);
    if (d.imageDataUrl && !parsedImg) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Formato de imagen no válido. Usa PNG, JPEG o WEBP." },
        { status: 400 }
      );
    }

    let bankName = d.bankName;
    let amountGtq = d.amountGtq ?? null;
    let transferDate = d.transferDate ?? null;
    let referenceNumber = d.referenceNumber;
    let ocrConfidence: PaymentProofConfidence = "manual";
    let ocrSummary = "";
    let destinationHint = "";

    if (parsedImg) {
      const vision = await extractTransferProofFromImage({
        base64Data: parsedImg.base64Data,
        mimeType: parsedImg.mimeType,
      });

      const uid = user.id;
      const usageMeta = vision.usage;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "finance_statement_ocr",
          conversationAction: "SAAS_TRANSFER_PROOF_OCR",
          operationsCount: 1,
          usage: usageMeta,
          hasImage: true,
        });
      });

      const ex = vision.extracted;
      bankName = bankName || ex.bankName;
      amountGtq = amountGtq ?? ex.amountGtq;
      transferDate = transferDate ?? ex.transferDate;
      referenceNumber = referenceNumber || ex.referenceNumber;
      ocrConfidence = ex.ocrConfidence;
      ocrSummary = ex.summary;
      destinationHint = ex.destinationHint;
    }

    if (!referenceNumber || referenceNumber.trim().length < 2) {
      outcome = "incomplete_ocr";
      return NextResponse.json(
        {
          error:
            "No pudimos leer el número de boleta en la captura. Escríbelo en el campo de referencia y vuelve a enviar.",
          extracted: { bankName, amountGtq, transferDate, referenceNumber, ocrConfidence, ocrSummary },
        },
        { status: 422 }
      );
    }

    if (!amountGtq || amountGtq <= 0) {
      outcome = "incomplete_ocr";
      return NextResponse.json(
        {
          error:
            "No pudimos leer el monto en Quetzales en la captura. Ingresa el monto transferido y vuelve a enviar.",
          extracted: { bankName, amountGtq, transferDate, referenceNumber, ocrConfidence, ocrSummary },
        },
        { status: 422 }
      );
    }

    const displayName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : typeof user.user_metadata?.name === "string"
          ? user.user_metadata.name
          : null;

    const res = await submitTransferProofForUser({
      user: {
        id: user.id,
        email: user.email,
        displayName,
      },
      bankName: bankName || "Transferencia bancaria",
      amountGtq,
      transferDate,
      referenceNumber,
      ocrConfidence,
      ocrSummary,
      destinationHint,
      image: parsedImg,
      notes: d.notes,
    });

    outcome = "success";
    metric("finance_saas.proof.submitted", 1, {
      confidence: ocrConfidence,
      outcome: "success",
    });

    return NextResponse.json(
      {
        proof: res.proof,
        subscription: res.subscription,
        message:
          "Comprobante recibido. Activamos tu pase provisional por 48 horas mientras confirmamos el depósito.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DuplicatePaymentReferenceError) {
      outcome = "duplicate";
      metric("finance_saas.proof.submitted", 1, { outcome: "duplicate" });
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    metric("finance_saas.proof.submitted", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo procesar el comprobante de pago.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "submit_proof", outcome }
    );
  }
}
