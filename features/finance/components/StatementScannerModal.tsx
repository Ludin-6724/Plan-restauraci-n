"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  CreditCard,
  HandCoins,
  Landmark,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import type { StatementOcrMatchedItem } from "@/app/api/finance/statement-ocr/route";
import type { StatementOcrResponse } from "../hooks/use-finance-overview";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import {
  COMMON_CURRENCIES,
  FINANCE_DEBT_CATEGORIES,
  FINANCE_DEBT_CATEGORY_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceDebtCategory,
} from "../types";

interface EditableOcrRow {
  key: string;
  selected: boolean;
  kind: "credit_card" | "bank_account" | "debt";
  action: "create" | "update";
  matchedAccountId: string | null;
  matchedDebtId: string | null;
  existingSnapshot: StatementOcrMatchedItem["existingSnapshot"];
  name: string;
  institution: string;
  last4: string;
  accountType: FinanceAccountType;
  debtCategory: FinanceDebtCategory;
  currency: string;
  currentBalance: string;
  availableCredit: string;
  statementBalance: string;
  minimumPayment: string;
  creditLimit: string;
  hasSecondary: boolean;
  secondaryCurrency: string;
  secondaryBalance: string;
  secondaryAvailableCredit: string;
  secondaryStatementBalance: string;
  secondaryMinimumPayment: string;
  cutOffDay: string;
  paymentDueDay: string;
  dueDate: string;
  notes: string;
}

function toOptionalNum(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function toOptionalSignedNum(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function toEditableRow(item: StatementOcrMatchedItem, idx: number): EditableOcrRow {
  const ex = item.extracted;
  const hasSecondary = Boolean(ex.secondary_currency);
  return {
    key: `${ex.kind}-${ex.last4 || ex.name}-${idx}`,
    selected: true,
    kind: ex.kind,
    action: item.action,
    matchedAccountId: item.matchedAccountId,
    matchedDebtId: item.matchedDebtId,
    existingSnapshot: item.existingSnapshot,
    name: ex.name,
    institution: ex.institution,
    last4: ex.last4,
    accountType: ex.account_type,
    debtCategory: ex.debt_category,
    currency: ex.currency,
    currentBalance: String(ex.current_balance),
    availableCredit:
      ex.available_credit !== null && ex.available_credit !== undefined
        ? String(ex.available_credit)
        : "",
    statementBalance: ex.statement_balance !== null ? String(ex.statement_balance) : "",
    minimumPayment: ex.minimum_payment !== null ? String(ex.minimum_payment) : "",
    creditLimit: ex.credit_limit !== null ? String(ex.credit_limit) : "",
    hasSecondary,
    secondaryCurrency: ex.secondary_currency ?? (ex.currency === "USD" ? "GTQ" : "USD"),
    secondaryBalance: hasSecondary ? String(ex.secondary_balance) : "",
    secondaryAvailableCredit:
      hasSecondary &&
      ex.secondary_available_credit !== null &&
      ex.secondary_available_credit !== undefined
        ? String(ex.secondary_available_credit)
        : "",
    secondaryStatementBalance:
      hasSecondary && ex.secondary_statement_balance !== null
        ? String(ex.secondary_statement_balance)
        : "",
    secondaryMinimumPayment:
      hasSecondary && ex.secondary_minimum_payment !== null
        ? String(ex.secondary_minimum_payment)
        : "",
    cutOffDay: ex.cut_off_day !== null ? String(ex.cut_off_day) : "",
    paymentDueDay: ex.payment_due_day !== null ? String(ex.payment_due_day) : "",
    dueDate: ex.due_date ?? "",
    notes: ex.notes,
  };
}

export interface StatementScannerModalProps {
  targetAccount?: FinanceAccountWithCycle | null;
  accounts: FinanceAccountWithCycle[];
  baseCurrency: string;
  fxRates: Record<string, number>;
  saving: boolean;
  onClose: () => void;
  onScan: (payload: {
    imageDataUrl: string;
    targetAccountId?: string | null;
    hintText?: string | null;
  }) => Promise<StatementOcrResponse>;
  onApplyAccount: (params: {
    action: "create" | "update";
    accountId: string | null;
    payload: Record<string, unknown>;
  }) => Promise<void>;
  onApplyDebt: (params: {
    action: "create" | "update";
    debtId: string | null;
    payload: Record<string, unknown>;
  }) => Promise<void>;
  onDone: (summaryMessage: string) => void;
}

export function StatementScannerModal({
  targetAccount = null,
  accounts,
  baseCurrency,
  fxRates,
  saving,
  onClose,
  onScan,
  onApplyAccount,
  onApplyDebt,
  onDone,
}: StatementScannerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [hintText, setHintText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanMeta, setScanMeta] = useState<{
    sourceInstitution: string | null;
    summaryNote: string | null;
    confidence: "high" | "medium" | "low";
  } | null>(null);
  const [rows, setRows] = useState<EditableOcrRow[]>([]);

  const processImageFile = useCallback(
    async (file: File | Blob) => {
      setError(null);
      setScanning(true);
      setRows([]);
      setScanMeta(null);
      try {
        const compressed = await compressImageForVision(file, {
          maxDimension: 2048,
          quality: 0.9,
          skipIfBelowBytes: 420 * 1024,
          maxSkipDimension: 2400,
        });
        setPreviewUrl(compressed.dataUrl);

        const res = await onScan({
          imageDataUrl: compressed.dataUrl,
          targetAccountId: targetAccount?.id ?? null,
          hintText: hintText.trim() || null,
        });

        setScanMeta({
          sourceInstitution: res.sourceInstitution,
          summaryNote: res.summaryNote,
          confidence: res.extractionConfidence,
        });
        setRows(res.items.map((item, idx) => toEditableRow(item, idx)));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "No se pudo leer la captura. Intenta con una imagen más nítida."
        );
      } finally {
        setScanning(false);
      }
    },
    [hintText, onScan, targetAccount]
  );

  // Global clipboard paste support (Cmd+V / Ctrl+V) while modal is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (scanning || applying) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void processImageFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [scanning, applying, processImageFile]);

  const updateRow = (idx: number, patch: Partial<EditableOcrRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const resetCapture = () => {
    setPreviewUrl(null);
    setRows([]);
    setScanMeta(null);
    setError(null);
  };

  const selectedCount = rows.filter((r) => r.selected).length;

  const handleConfirmAll = async () => {
    const toApply = rows.filter((r) => r.selected);
    if (toApply.length === 0) {
      setError("Selecciona al menos un registro para guardar.");
      return;
    }

    setError(null);
    setApplying(true);
    const capturedIso = new Date().toISOString();
    let updatedCount = 0;
    let createdCount = 0;

    try {
      for (const row of toApply) {
        const currentBalance = Number(row.currentBalance) || 0;

        if (row.kind === "debt") {
          const debtPayload: Record<string, unknown> = {
            creditor: row.name.trim() || row.institution.trim() || "Deuda",
            title:
              row.notes.trim() ||
              `Deuda con ${row.name.trim() || row.institution.trim() || "entidad"}`,
            category: row.debtCategory,
            currency: row.currency,
            remaining_balance: Math.max(0, currentBalance),
            ...(row.action === "create"
              ? { original_amount: Math.max(0.01, currentBalance) }
              : {}),
            monthly_payment: toOptionalNum(row.minimumPayment),
            due_date: row.dueDate.trim() || null,
            notes: row.notes.trim(),
          };
          await onApplyDebt({
            action: row.action,
            debtId: row.action === "update" ? row.matchedDebtId : null,
            payload: debtPayload,
          });
        } else {
          const isCard = row.kind === "credit_card";
          const secEnabled =
            isCard &&
            row.hasSecondary &&
            row.secondaryCurrency &&
            row.secondaryCurrency !== row.currency;

          const cutDay = row.cutOffDay.trim()
            ? Math.max(1, Math.min(31, Math.round(Number(row.cutOffDay))))
            : null;
          const payDay = row.paymentDueDay.trim()
            ? Math.max(1, Math.min(31, Math.round(Number(row.paymentDueDay))))
            : null;

          const accountPayload: Record<string, unknown> = {
            name: row.name.trim() || (isCard ? "Tarjeta de crédito" : "Cuenta bancaria"),
            account_type: isCard ? "credit_card" : row.accountType,
            institution: row.institution.trim(),
            last4: row.last4.replace(/\D/g, "").slice(-4),
            currency: row.currency,
            current_balance: isCard ? Math.max(0, currentBalance) : currentBalance,
            available_credit: isCard ? toOptionalSignedNum(row.availableCredit) : null,
            credit_limit: isCard ? toOptionalNum(row.creditLimit) : null,
            statement_balance: isCard ? toOptionalNum(row.statementBalance) : null,
            minimum_payment: isCard ? toOptionalNum(row.minimumPayment) : null,
            secondary_currency: secEnabled ? row.secondaryCurrency : null,
            secondary_balance: secEnabled
              ? Math.max(0, Number(row.secondaryBalance) || 0)
              : 0,
            secondary_available_credit: secEnabled
              ? toOptionalSignedNum(row.secondaryAvailableCredit)
              : null,
            secondary_statement_balance: secEnabled
              ? toOptionalNum(row.secondaryStatementBalance)
              : null,
            secondary_minimum_payment: secEnabled
              ? toOptionalNum(row.secondaryMinimumPayment)
              : null,
            cut_off_day: isCard ? cutDay : null,
            payment_due_day: isCard ? payDay : null,
            ...(isCard ? { last_statement_captured_at: capturedIso } : {}),
            ...(row.notes.trim() ? { notes: row.notes.trim() } : {}),
          };

          await onApplyAccount({
            action: row.action,
            accountId: row.action === "update" ? row.matchedAccountId : null,
            payload: accountPayload,
          });
        }

        if (row.action === "update") updatedCount += 1;
        else createdCount += 1;
      }

      const parts: string[] = [];
      if (updatedCount > 0) {
        parts.push(
          `${updatedCount} ${updatedCount === 1 ? "registro actualizado" : "registros actualizados"}`
        );
      }
      if (createdCount > 0) {
        parts.push(
          `${createdCount} ${createdCount === 1 ? "registro creado" : "registros creados"}`
        );
      }
      onDone(`Captura aplicada: ${parts.join(" · ")}.`);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron guardar los cambios."
      );
    } finally {
      setApplying(false);
    }
  };

  const compatibleCards = accounts.filter((a) => a.account_type === "credit_card");
  const compatibleLiquid = accounts.filter(
    (a) =>
      a.account_type === "checking" ||
      a.account_type === "savings" ||
      a.account_type === "cash"
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-scrim backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Leer captura bancaria"
        className="relative z-10 w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-line bg-canvas p-5 shadow-2xl space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
          <div>
            <h3 className="text-base font-semibold text-ink flex items-center gap-2">
              <Camera size={16} className="text-primary-bright" aria-hidden="true" />
              {targetAccount
                ? `Actualizar con captura · ${formatAccountDisplayName(targetAccount)}`
                : "Subir o pegar captura bancaria"}
            </h3>
            <p className="text-xs text-subtle mt-0.5">
              Detecta tarjetas bimoneda (Q y US$), fecha de corte, fecha de pago, Pago Contado, Pago Mínimo, cuentas y préstamos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface-soft text-muted hover:text-ink cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Upload / Paste Zone */}
        {!previewUrl && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">
                Contexto opcional (si quieres indicar banco o tarjeta)
              </span>
              <input
                type="text"
                value={hintText}
                onChange={(e) => setHintText(e.target.value)}
                placeholder="Ej. Tarjeta BI Visa, estado de cuenta BAC, préstamo personal…"
                className="input-field text-xs"
              />
            </label>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith("image/")) {
                  void processImageFile(file);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-7 text-center transition cursor-pointer space-y-2.5 ${
                dragging
                  ? "border-primary bg-primary/10"
                  : "border-line bg-surface-soft/45 hover:border-primary/60 hover:bg-surface-soft/75"
              }`}
            >
              <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/35 bg-primary/12 text-primary-bright">
                <Upload size={20} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">
                  Pega tu captura (Cmd+V / Ctrl+V) o haz clic para subir
                </p>
                <p className="text-xs text-subtle">
                  Soporta PNG, JPEG o WEBP de BI en Línea, BAC, Banrural, Promerica, estados de cuenta o deudas.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void processImageFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        )}

        {/* Preview + Scanning State */}
        {previewUrl && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/45 p-2.5">
              <div className="flex items-center gap-3 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Vista previa de captura bancaria"
                  className="h-12 w-20 rounded-lg object-cover border border-line bg-surface-raised shrink-0"
                />
                <div className="min-w-0">
                  {scanning ? (
                    <p className="text-xs font-semibold text-primary-bright flex items-center gap-1.5">
                      <Loader2 size={14} className="animate-spin shrink-0" />
                      Leyendo montos, fechas de corte, Contado y Mínimo…
                    </p>
                  ) : scanMeta ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink truncate">
                          {scanMeta.sourceInstitution || "Captura analizada"}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            scanMeta.confidence === "high"
                              ? "border-success-line bg-success-soft text-success"
                              : scanMeta.confidence === "medium"
                                ? "border-warning-line bg-warning-soft text-warning"
                                : "border-danger-line bg-danger-soft text-danger-text"
                          }`}
                        >
                          Precisión{" "}
                          {scanMeta.confidence === "high"
                            ? "alta"
                            : scanMeta.confidence === "medium"
                              ? "media"
                              : "baja"}
                        </span>
                      </div>
                      {scanMeta.summaryNote && (
                        <p className="text-[11px] text-subtle truncate mt-0.5">
                          {scanMeta.summaryNote}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-muted">Captura cargada</p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={scanning || applying}
                onClick={resetCapture}
                className="btn-secondary !py-1.5 !px-2.5 text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw size={12} />
                Otra captura
              </button>
            </div>

            {!scanning && rows.length === 0 && !error && (
              <div className="rounded-xl border border-warning-line bg-warning-soft/50 p-4 text-center space-y-2">
                <p className="text-xs font-semibold text-warning">
                  No detecté tarjetas, cuentas ni deudas legibles en esta imagen.
                </p>
                <p className="text-[11px] text-muted">
                  Asegúrate de incluir los montos y encabezados de la tabla e intenta subir una captura más nítida.
                </p>
              </div>
            )}

            {/* Extracted Editable Rows */}
            {!scanning && rows.length > 0 && (
              <div className="space-y-3">
                {rows.map((row, idx) => {
                  const isCard = row.kind === "credit_card";
                  const isDebt = row.kind === "debt";
                  const snap = row.existingSnapshot;
                  const linkOptions = isCard ? compatibleCards : compatibleLiquid;

                  const primaryNum = Number(row.currentBalance) || 0;
                  const secNum =
                    isCard && row.hasSecondary ? Number(row.secondaryBalance) || 0 : 0;
                  const combinedInBase =
                    convertAmountBetweenCurrencies(
                      primaryNum,
                      row.currency,
                      baseCurrency,
                      baseCurrency,
                      fxRates
                    ) +
                    (isCard && row.hasSecondary && row.secondaryCurrency
                      ? convertAmountBetweenCurrencies(
                          secNum,
                          row.secondaryCurrency,
                          baseCurrency,
                          baseCurrency,
                          fxRates
                        )
                      : 0);

                  return (
                    <div
                      key={row.key}
                      className={`rounded-2xl border p-3.5 space-y-3 transition ${
                        row.selected
                          ? "border-primary/45 bg-surface-raised"
                          : "border-line bg-surface-soft/35 opacity-60"
                      }`}
                    >
                      {/* Row Top Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              updateRow(idx, { selected: e.target.checked })
                            }
                            className="rounded border-line"
                          />
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                            {isCard ? (
                              <CreditCard size={14} className="text-primary-bright" />
                            ) : isDebt ? (
                              <HandCoins size={14} className="text-warning" />
                            ) : (
                              <Landmark size={14} className="text-primary-bright" />
                            )}
                            {isCard
                              ? "Tarjeta de crédito"
                              : isDebt
                                ? "Deuda / préstamo"
                                : "Cuenta bancaria"}
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              row.action === "update"
                                ? "border-primary/40 bg-primary/14 text-primary-bright"
                                : "border-success-line bg-success-soft text-success"
                            }`}
                          >
                            {row.action === "update"
                              ? "Actualizar existente"
                              : "Crear nuevo"}
                          </span>

                          {!isDebt && linkOptions.length > 0 && (
                            <select
                              aria-label="Vincular con cuenta existente"
                              value={
                                row.action === "update" && row.matchedAccountId
                                  ? row.matchedAccountId
                                  : "__new__"
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__new__") {
                                  updateRow(idx, {
                                    action: "create",
                                    matchedAccountId: null,
                                    existingSnapshot: null,
                                  });
                                } else {
                                  const found = linkOptions.find((a) => a.id === val);
                                  updateRow(idx, {
                                    action: "update",
                                    matchedAccountId: val,
                                    existingSnapshot: found
                                      ? {
                                          name: found.name,
                                          last4: found.last4,
                                          currency: found.currency,
                                          current_balance: found.current_balance,
                                          statement_balance: found.statement_balance,
                                          minimum_payment: found.minimum_payment,
                                          secondary_currency:
                                            found.secondary_currency ?? null,
                                          secondary_balance: found.secondary_balance ?? 0,
                                          secondary_statement_balance:
                                            found.secondary_statement_balance ?? null,
                                          secondary_minimum_payment:
                                            found.secondary_minimum_payment ?? null,
                                          cut_off_day: found.cut_off_day,
                                          payment_due_day: found.payment_due_day,
                                        }
                                      : null,
                                  });
                                }
                              }}
                              className="rounded-lg border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted"
                            >
                              <option value="__new__">+ Crear como nueva</option>
                              {linkOptions.map((a) => (
                                <option key={a.id} value={a.id}>
                                  Actualizar: {formatAccountDisplayName(a)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Before -> After Diff Banner for Updates */}
                      {row.action === "update" && snap && (
                        <div className="rounded-xl border border-primary/25 bg-primary/8 px-3 py-2 text-[11px] text-ink space-y-0.5 tabular-nums">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted font-medium">Saldo anterior:</span>
                            <span>
                              {formatMoney(snap.current_balance, snap.currency)}
                              {snap.secondary_currency
                                ? ` + ${formatMoney(snap.secondary_balance, snap.secondary_currency)}`
                                : ""}
                            </span>
                            <ArrowRight size={11} className="text-primary-bright" />
                            <span className="font-semibold text-primary-bright">
                              {formatMoney(primaryNum, row.currency)}
                              {isCard && row.hasSecondary && row.secondaryCurrency
                                ? ` + ${formatMoney(secNum, row.secondaryCurrency)}`
                                : ""}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Identity Fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-muted">
                            {isDebt ? "Acreedor / Entidad *" : "Nombre *"}
                          </span>
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateRow(idx, { name: e.target.value })}
                            className="input-field !py-1.5 text-xs"
                          />
                        </label>

                        {isDebt ? (
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              Categoría
                            </span>
                            <select
                              value={row.debtCategory}
                              onChange={(e) =>
                                updateRow(idx, {
                                  debtCategory: e.target.value as FinanceDebtCategory,
                                })
                              }
                              className="input-field !py-1.5 text-xs"
                            >
                              {FINANCE_DEBT_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {FINANCE_DEBT_CATEGORY_LABELS[c]}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              Banco / Institución
                            </span>
                            <input
                              type="text"
                              value={row.institution}
                              onChange={(e) =>
                                updateRow(idx, { institution: e.target.value })
                              }
                              className="input-field !py-1.5 text-xs"
                            />
                          </label>
                        )}

                        {isDebt ? (
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              Fecha límite
                            </span>
                            <input
                              type="date"
                              value={row.dueDate}
                              onChange={(e) =>
                                updateRow(idx, { dueDate: e.target.value })
                              }
                              className="input-field !py-1.5 text-xs font-mono"
                            />
                          </label>
                        ) : (
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              Últimos 4 dígitos
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={row.last4}
                              onChange={(e) =>
                                updateRow(idx, {
                                  last4: e.target.value.replace(/\D/g, "").slice(0, 4),
                                })
                              }
                              placeholder="3383"
                              className="input-field !py-1.5 text-xs font-mono tabular-nums"
                            />
                          </label>
                        )}
                      </div>

                      {/* Credit Card Specific: Dates + Primary + Secondary Bimonetary */}
                      {isCard ? (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Día corte
                              </span>
                              <input
                                type="number"
                                min="1"
                                max="31"
                                value={row.cutOffDay}
                                onChange={(e) =>
                                  updateRow(idx, { cutOffDay: e.target.value })
                                }
                                placeholder="25"
                                className="input-field !py-1.5 text-xs tabular-nums"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Día pago
                              </span>
                              <input
                                type="number"
                                min="1"
                                max="31"
                                value={row.paymentDueDay}
                                onChange={(e) =>
                                  updateRow(idx, { paymentDueDay: e.target.value })
                                }
                                placeholder="19"
                                className="input-field !py-1.5 text-xs tabular-nums"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Moneda principal
                              </span>
                              <select
                                value={row.currency}
                                onChange={(e) =>
                                  updateRow(idx, { currency: e.target.value })
                                }
                                className="input-field !py-1.5 text-xs"
                              >
                                {COMMON_CURRENCIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Límite (opc.)
                              </span>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                value={row.creditLimit}
                                onChange={(e) =>
                                  updateRow(idx, { creditLimit: e.target.value })
                                }
                                placeholder="—"
                                className="input-field !py-1.5 text-xs tabular-nums"
                              />
                            </label>
                          </div>

                          {/* Primary Currency Balances */}
                          <div className="rounded-xl border border-line bg-surface-soft/45 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
                                Deuda y pagos en {row.currency}
                              </p>
                              {row.availableCredit.trim() !== "" &&
                                Number(row.availableCredit) <= 0 && (
                                  <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                                    Sin disponible (sobregiro)
                                  </span>
                                )}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <label className="space-y-1">
                                <span className="text-[11px] font-medium text-warning">
                                  Deuda total
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  min="0"
                                  value={row.currentBalance}
                                  onChange={(e) =>
                                    updateRow(idx, { currentBalance: e.target.value })
                                  }
                                  className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-medium text-muted">
                                  Pago Contado
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  min="0"
                                  value={row.statementBalance}
                                  onChange={(e) =>
                                    updateRow(idx, { statementBalance: e.target.value })
                                  }
                                  className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-medium text-muted">
                                  Pago Mínimo
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  min="0"
                                  value={row.minimumPayment}
                                  onChange={(e) =>
                                    updateRow(idx, { minimumPayment: e.target.value })
                                  }
                                  className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-medium text-muted">
                                  Disponible
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  value={row.availableCredit}
                                  onChange={(e) =>
                                    updateRow(idx, { availableCredit: e.target.value })
                                  }
                                  placeholder="Ej. -890.24"
                                  className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                />
                              </label>
                            </div>
                          </div>

                          {/* Secondary Bimonetary Toggle + Fields */}
                          <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.hasSecondary}
                              onChange={(e) =>
                                updateRow(idx, { hasSecondary: e.target.checked })
                              }
                              className="rounded border-line"
                            />
                            <span>Tarjeta bimoneda (incluir deuda en {row.secondaryCurrency})</span>
                          </label>

                          {row.hasSecondary && (
                            <div className="rounded-xl border border-primary/30 bg-primary/6 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-primary-bright">
                                  Deuda y pagos en {row.secondaryCurrency}
                                </p>
                                <select
                                  aria-label="Moneda secundaria"
                                  value={row.secondaryCurrency}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      secondaryCurrency: e.target.value,
                                    })
                                  }
                                  className="rounded-lg border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-mono font-semibold text-ink"
                                >
                                  {COMMON_CURRENCIES.filter(
                                    (c) => c !== row.currency
                                  ).map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <label className="space-y-1">
                                  <span className="text-[11px] font-medium text-warning">
                                    Deuda {row.secondaryCurrency}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min="0"
                                    value={row.secondaryBalance}
                                    onChange={(e) =>
                                      updateRow(idx, {
                                        secondaryBalance: e.target.value,
                                      })
                                    }
                                    className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="text-[11px] font-medium text-muted">
                                    Contado {row.secondaryCurrency}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min="0"
                                    value={row.secondaryStatementBalance}
                                    onChange={(e) =>
                                      updateRow(idx, {
                                        secondaryStatementBalance: e.target.value,
                                      })
                                    }
                                    className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="text-[11px] font-medium text-muted">
                                    Mínimo {row.secondaryCurrency}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min="0"
                                    value={row.secondaryMinimumPayment}
                                    onChange={(e) =>
                                      updateRow(idx, {
                                        secondaryMinimumPayment: e.target.value,
                                      })
                                    }
                                    className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span className="text-[11px] font-medium text-muted">
                                    Disp. {row.secondaryCurrency}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    value={row.secondaryAvailableCredit}
                                    onChange={(e) =>
                                      updateRow(idx, {
                                        secondaryAvailableCredit: e.target.value,
                                      })
                                    }
                                    placeholder="Ej. -111.28"
                                    className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                                  />
                                </label>
                              </div>
                            </div>
                          )}

                          {row.hasSecondary && (
                            <p className="text-[11px] text-subtle tabular-nums flex items-center gap-1.5">
                              <Sparkles size={11} className="text-primary-bright" />
                              Deuda total combinada ≈{" "}
                              <strong className="text-ink">
                                {formatMoney(combinedInBase, baseCurrency)}
                              </strong>{" "}
                              (TC 1 USD = {fxRates.USD ?? 7.75} {baseCurrency})
                            </p>
                          )}
                        </div>
                      ) : (
                        /* Bank Account or Debt Amounts */
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              Moneda
                            </span>
                            <select
                              value={row.currency}
                              onChange={(e) =>
                                updateRow(idx, { currency: e.target.value })
                              }
                              className="input-field !py-1.5 text-xs"
                            >
                              {COMMON_CURRENCIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-muted">
                              {isDebt ? "Saldo pendiente" : "Saldo actual"}
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              value={row.currentBalance}
                              onChange={(e) =>
                                updateRow(idx, { currentBalance: e.target.value })
                              }
                              className="input-field !py-1.5 text-xs font-semibold tabular-nums"
                            />
                          </label>
                          {isDebt ? (
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Cuota mensual (opc.)
                              </span>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                value={row.minimumPayment}
                                onChange={(e) =>
                                  updateRow(idx, { minimumPayment: e.target.value })
                                }
                                className="input-field !py-1.5 text-xs tabular-nums"
                              />
                            </label>
                          ) : (
                            <label className="space-y-1">
                              <span className="text-[11px] font-medium text-muted">
                                Tipo de cuenta
                              </span>
                              <select
                                value={row.accountType}
                                onChange={(e) =>
                                  updateRow(idx, {
                                    accountType: e.target.value as FinanceAccountType,
                                  })
                                }
                                className="input-field !py-1.5 text-xs"
                              >
                                <option value="checking">Monetaria / débito</option>
                                <option value="savings">Ahorro</option>
                                <option value="cash">Efectivo</option>
                              </select>
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-danger-line bg-danger-soft/50 px-3 py-2 text-xs text-danger-text">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
          <p className="text-[11px] text-subtle">
            Nada se guarda hasta que confirmes los valores revisados.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs !py-2 !px-3.5 cursor-pointer"
            >
              Cancelar
            </button>
            {rows.length > 0 && !scanning && (
              <button
                type="button"
                disabled={saving || applying || selectedCount === 0}
                onClick={() => void handleConfirmAll()}
                className="btn-primary text-xs !py-2 !px-4 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {applying ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    Guardando…
                  </>
                ) : (
                  <>
                    <Check size={13} />
                    Confirmar y guardar ({selectedCount})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
