"use client";

import { CheckCircle2, ExternalLink, Printer } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { formatMoney } from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import type { SaasCustomerBillingRecord } from "../types";

export function CustomerReceiptModal({
  record,
  customerName,
  customerEmail,
  onClose,
}: {
  record: SaasCustomerBillingRecord;
  customerName: string;
  customerEmail: string;
  onClose: () => void;
}) {
  return (
    <FinanceModalFrame
      title="Comprobante de pago"
      subtitle={`Colibrí Finanzas · ${record.receiptNumber || record.reference}`}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs cursor-pointer"
          >
            Cerrar
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {record.taxInvoiceUrl && (
              <a
                href={record.taxInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink size={13} aria-hidden="true" />
                <span>Factura FEL (PDF)</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={13} aria-hidden="true" />
              <span>Imprimir / Guardar PDF</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-line bg-surface-soft/50 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Colibrí Finanzas
              </p>
              <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
                {formatMoney(record.amountGtq, record.currency || "GTQ")}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success">
              <CheckCircle2 size={12} aria-hidden="true" />
              Pagado
            </span>
          </div>

          <dl className="grid grid-cols-1 gap-2 border-t border-line pt-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[11px] text-subtle">Comprobante</dt>
              <dd className="font-mono font-semibold text-ink">
                {record.receiptNumber || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-subtle">Fecha</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatShortDateEs(record.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-subtle">Cliente</dt>
              <dd className="font-medium text-ink truncate">
                {customerName || customerEmail}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-subtle">Correo</dt>
              <dd className="font-medium text-ink truncate">{customerEmail}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-subtle">Concepto</dt>
              <dd className="font-medium text-ink">
                Plan Fundador Mensual (30 días)
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-subtle">Método de pago</dt>
              <dd className="font-medium text-ink">{record.methodLabel}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-subtle">Referencia</dt>
              <dd className="font-mono text-[11px] text-muted break-all">
                {record.reference}
              </dd>
            </div>
          </dl>
        </div>

        <p className="text-[11px] text-subtle leading-relaxed">
          {record.taxInvoiceUrl
            ? "Tu Factura Electrónica (FEL) oficial está disponible en el botón «Factura FEL (PDF)»."
            : "Este documento acredita tu pago en Colibrí Finanzas. Si tu pago con tarjeta genera Factura Electrónica FEL en Recurrente (o si solicitas factura fiscal), el enlace PDF se agregará automáticamente aquí y a tu correo."}
        </p>
      </div>
    </FinanceModalFrame>
  );
}
