"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  HandCoins,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  Upload,
  X,
} from "lucide-react";
import {
  isLiveCameraSupported,
  shouldPreferNativeCameraInput,
  validateCompressedImageBytes,
  validateRawImageFile,
} from "@/components/media/camera-capture-utils";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";

const CameraCaptureModal = dynamic(
  () =>
    import("@/components/media/CameraCaptureModal").then(
      (m) => m.CameraCaptureModal
    ),
  { ssr: false }
);
import { FinanceModalFrame } from "./FinanceModalFrame";
import { AccountReconcileReasonPicker } from "./AccountReconcileReasonPicker";
import type { StatementOcrMatchedItem } from "@/app/api/finance/statement-ocr/route";
import {
  applyExistingCardDualCurrencyGuard,
  resolveSecondaryGuardSelection,
  type PrimaryDropGuardState,
  type SecondaryDropGuardState,
} from "../utils/card-statement-guard";
import {
  getDefaultReconcileReasonForAccount,
  type AccountReconcileReasonCode,
} from "../utils/reconcile-rules";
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
  secondaryDropGuard: SecondaryDropGuardState | null;
  primaryDropGuard: PrimaryDropGuardState | null;
  cutOffDay: string;
  paymentDueDay: string;
  dueDate: string;
  notes: string;
  // Guided balance reconciliation ("Arqueo") state for matched liquid accounts
  reconcileAsArqueo: boolean;
  reconcileReasonCode: AccountReconcileReasonCode;
  reconcileCounterpartyAccountId: string;
  reconcileNote: string;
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

function toEditableRow(
  item: StatementOcrMatchedItem,
  idx: number,
  accounts: FinanceAccountWithCycle[]
): EditableOcrRow {
  const ex = item.extracted;
  const guard = applyExistingCardDualCurrencyGuard(
    ex,
    item.action === "update" ? item.existingSnapshot : null
  );
  const prevBalance = item.existingSnapshot?.current_balance ?? 0;
  const delta = Math.round((ex.current_balance - prevBalance) * 100) / 100;
  const defaultReason =
    ex.kind === "bank_account" && item.action === "update" && item.existingSnapshot
      ? getDefaultReconcileReasonForAccount({
          accountName: item.existingSnapshot.name || ex.name,
          institution: ex.institution,
          delta,
        })
      : "other";
  const recurrenteCandidate = accounts.find(
    (a) =>
      a.id !== item.matchedAccountId &&
      a.account_type !== "credit_card" &&
      (a.name.toLowerCase().includes("recurrente") ||
        a.institution.toLowerCase().includes("recurrente"))
  );
  const defaultCounterparty =
    defaultReason === "account_transfer" && delta > 0 && recurrenteCandidate
      ? recurrenteCandidate.id
      : "";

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
    hasSecondary: guard.hasSecondary,
    secondaryCurrency: guard.secondaryCurrency,
    secondaryBalance: guard.secondaryBalance,
    secondaryAvailableCredit:
      guard.hasSecondary &&
      ex.secondary_available_credit !== null &&
      ex.secondary_available_credit !== undefined
        ? String(ex.secondary_available_credit)
        : "",
    secondaryStatementBalance: guard.secondaryStatementBalance,
    secondaryMinimumPayment: guard.secondaryMinimumPayment,
    secondaryDropGuard: guard.secondaryDropGuard,
    primaryDropGuard: guard.primaryDropGuard,
    cutOffDay: ex.cut_off_day !== null ? String(ex.cut_off_day) : "",
    paymentDueDay: ex.payment_due_day !== null ? String(ex.payment_due_day) : "",
    dueDate: ex.due_date ?? "",
    notes: ex.notes,
    reconcileAsArqueo: ex.kind === "bank_account" && item.action === "update",
    reconcileReasonCode: defaultReason,
    reconcileCounterpartyAccountId: defaultCounterparty,
    reconcileNote: "",
  };
}

const MAX_SCAN_IMAGES = 4;

interface StagedImage {
  id: string;
  dataUrl: string;
}

export interface StatementScannerModalProps {
  targetAccount?: FinanceAccountWithCycle | null;
  accounts: FinanceAccountWithCycle[];
  baseCurrency: string;
  fxRates: Record<string, number>;
  saving: boolean;
  onClose: () => void;
  onScan: (payload: {
    imageDataUrls: string[];
    targetAccountId?: string | null;
    hintText?: string | null;
  }) => Promise<StatementOcrResponse>;
  onApplyAccount: (params: {
    action: "create" | "update";
    accountId: string | null;
    payload: Record<string, unknown>;
  }) => Promise<void>;
  onReconcileAccount?: (
    accountId: string,
    payload: {
      counted_balance: number;
      reason_code: AccountReconcileReasonCode;
      counterparty_account_id?: string | null;
      notes?: string;
    }
  ) => Promise<void>;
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
  onReconcileAccount,
  onApplyDebt,
  onDone,
}: StatementScannerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [hintText, setHintText] = useState("");
  const [compressing, setCompressing] = useState(false);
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
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const openCamera = useCallback(() => {
    if (compressing || scanning || stagedImages.length >= MAX_SCAN_IMAGES) return;
    if (shouldPreferNativeCameraInput() || !isLiveCameraSupported()) {
      cameraInputRef.current?.click();
      return;
    }
    setCameraModalOpen(true);
  }, [compressing, scanning, stagedImages.length]);

  const addImageFiles = useCallback(
    async (files: Array<File | Blob>) => {
      const imageFiles = files.filter((f) => !f.type || f.type.startsWith("image/"));
      if (imageFiles.length === 0) return;

      setError(null);
      setCompressing(true);
      try {
        const remainingSlots = Math.max(0, MAX_SCAN_IMAGES - stagedImages.length);
        if (remainingSlots === 0) {
          setError(`Máximo ${MAX_SCAN_IMAGES} capturas por escaneo. Elimina una para agregar otra.`);
          return;
        }
        const batch = imageFiles.slice(0, remainingSlots);
        const compressedBatch: StagedImage[] = [];
        let firstValidationError: string | null = null;
        for (let i = 0; i < batch.length; i++) {
          const rawErr = validateRawImageFile(batch[i]!);
          if (rawErr) {
            firstValidationError ??= rawErr;
            continue;
          }
          const compressed = await compressImageForVision(batch[i]!, {
            maxDimension: 1600,
            quality: 0.85,
            skipIfBelowBytes: 220 * 1024,
            maxSkipDimension: 2048,
          });
          const postErr = validateCompressedImageBytes(compressed.compressedBytes);
          if (postErr) {
            firstValidationError ??= postErr;
            continue;
          }
          compressedBatch.push({
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            dataUrl: compressed.dataUrl,
          });
        }
        if (compressedBatch.length > 0) {
          setStagedImages((prev) => [...prev, ...compressedBatch].slice(0, MAX_SCAN_IMAGES));
          setHasAnalyzed(false);
          setRows([]);
          setScanMeta(null);
        }
        if (firstValidationError) {
          setError(firstValidationError);
        } else if (imageFiles.length > remainingSlots) {
          setError(`Se agregaron ${remainingSlots} capturas (límite máximo: ${MAX_SCAN_IMAGES} por escaneo).`);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "No se pudo procesar alguna de las imágenes seleccionadas."
        );
      } finally {
        setCompressing(false);
      }
    },
    [stagedImages.length]
  );

  const runAnalysis = useCallback(async () => {
    if (stagedImages.length === 0 || scanning || compressing) return;
    setError(null);
    setScanning(true);
    setHasAnalyzed(true);
    setRows([]);
    setScanMeta(null);
    try {
      const res = await onScan({
        imageDataUrls: stagedImages.map((img) => img.dataUrl),
        targetAccountId: targetAccount?.id ?? null,
        hintText: hintText.trim() || null,
      });
      setScanMeta({
        sourceInstitution: res.sourceInstitution,
        summaryNote: res.summaryNote,
        confidence: res.extractionConfidence,
      });
      const mapped = res.items.map((item, idx) => toEditableRow(item, idx, accounts));
      setRows(mapped);
      // Progressive disclosure: auto-expand edit fields only when confidence is not high
      const initialExpanded: Record<string, boolean> = {};
      if (res.extractionConfidence !== "high") {
        mapped.forEach((r) => {
          initialExpanded[r.key] = true;
        });
      }
      setExpandedRows(initialExpanded);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron leer las capturas. Intenta con imágenes más nítidas."
      );
    } finally {
      setScanning(false);
    }
  }, [stagedImages, scanning, compressing, onScan, targetAccount, hintText, accounts]);

  // Global clipboard paste support (Cmd+V / Ctrl+V) — checks both items and files, appends up to 4 images!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (scanning || applying || compressing) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const blobs: Blob[] = [];
      if (dt.items && dt.items.length > 0) {
        for (const item of Array.from(dt.items)) {
          if (item.kind === "file" && (!item.type || item.type.startsWith("image/"))) {
            const blob = item.getAsFile();
            if (blob && blob.size > 0) blobs.push(blob);
          }
        }
      }
      if (blobs.length === 0 && dt.files && dt.files.length > 0) {
        for (const file of Array.from(dt.files)) {
          if ((!file.type || file.type.startsWith("image/")) && file.size > 0) {
            blobs.push(file);
          }
        }
      }
      if (blobs.length > 0) {
        e.preventDefault();
        void addImageFiles(blobs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [scanning, applying, compressing, addImageFiles]);

  const updateRow = (idx: number, patch: Partial<EditableOcrRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeStagedImage = (id: string) => {
    setStagedImages((prev) => prev.filter((img) => img.id !== id));
    setHasAnalyzed(false);
    setRows([]);
    setScanMeta(null);
    setError(null);
  };

  const backToStaging = () => {
    setHasAnalyzed(false);
    setRows([]);
    setScanMeta(null);
    setError(null);
  };

  const resetAllCaptures = () => {
    setStagedImages([]);
    setHasAnalyzed(false);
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

    const unnamed = toApply.find((r) => !r.name.trim() && !r.institution.trim());
    if (unnamed) {
      setError("Ingresa un nombre o banco para cada registro seleccionado antes de confirmar.");
      return;
    }

    const missingTransferTarget = toApply.find((r) => {
      if (
        r.kind !== "bank_account" ||
        r.action !== "update" ||
        !r.matchedAccountId ||
        !r.reconcileAsArqueo ||
        !onReconcileAccount ||
        !r.existingSnapshot
      ) {
        return false;
      }
      const nextBal = Number(r.currentBalance) || 0;
      const delta = Math.round((nextBal - r.existingSnapshot.current_balance) * 100) / 100;
      return (
        Math.abs(delta) >= 0.01 &&
        r.reconcileReasonCode === "account_transfer" &&
        !r.reconcileCounterpartyAccountId
      );
    });
    if (missingTransferTarget) {
      setError(
        `Selecciona la cuenta contraparte para la transferencia del arqueo en ${missingTransferTarget.name || "la cuenta bancaria"}.`
      );
      return;
    }

    setError(null);
    setApplying(true);
    const capturedIso = new Date().toISOString();
    let updatedCount = 0;
    let createdCount = 0;
    let reconciledCount = 0;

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
        } else if (
          row.kind === "bank_account" &&
          row.action === "update" &&
          row.matchedAccountId &&
          row.reconcileAsArqueo &&
          onReconcileAccount
        ) {
          await onReconcileAccount(row.matchedAccountId, {
            counted_balance: currentBalance,
            reason_code: row.reconcileReasonCode,
            counterparty_account_id:
              row.reconcileReasonCode === "account_transfer"
                ? row.reconcileCounterpartyAccountId || null
                : null,
            notes: row.reconcileNote.trim() || undefined,
          });
          reconciledCount += 1;
          continue;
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
      if (reconciledCount > 0) {
        parts.push(
          `${reconciledCount} ${reconciledCount === 1 ? "arqueo registrado" : "arqueos registrados"}`
        );
      }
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
    <FinanceModalFrame
      maxWidthClass="max-w-2xl"
      stickyLayout
      ariaLabel="Leer captura bancaria"
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Camera size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
          <span>
            {targetAccount
              ? `Actualizar con captura · ${formatAccountDisplayName(targetAccount)}`
              : "Subir o pegar captura bancaria"}
          </span>
        </span>
      }
      subtitle={`Sube o pega de 1 a ${MAX_SCAN_IMAGES} capturas (Banrural, BI, BAC o Recurrente). Para bancos y Recurrente te permite hacer arqueo con motivo (FEL INFILE, comisión, transferencia u otro).`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-subtle">
            Nada se guarda hasta que confirmes los valores revisados.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
            >
              Cancelar
            </button>
            {rows.length > 0 && !scanning && (
              <button
                type="button"
                disabled={saving || applying || selectedCount === 0}
                onClick={() => void handleConfirmAll()}
                className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {applying ? (
                  <>
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    Guardando…
                  </>
                ) : (
                  <>
                    <Check size={13} aria-hidden="true" />
                    Confirmar y guardar ({selectedCount})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      }
    >

        {/* Hidden multi-file gallery input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) void addImageFiles(list);
            e.target.value = "";
          }}
        />
        {/* Hidden direct rear-camera input (mobile iOS / Android) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) void addImageFiles(list);
            e.target.value = "";
          }}
        />

        {/* Step 1: Upload / Paste / Multi-Image Staging Tray */}
        {!hasAnalyzed && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">
                Contexto opcional (si quieres indicar banco o tarjeta)
              </span>
              <input
                type="text"
                value={hintText}
                onChange={(e) => setHintText(e.target.value)}
                placeholder="Ej. Tarjeta Banrural Sueña Visa, estado de cuenta BI o BAC…"
                className="input-field text-xs"
              />
            </label>

            {stagedImages.length === 0 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const list = Array.from(e.dataTransfer.files ?? []);
                  if (list.length > 0) void addImageFiles(list);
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
                  {compressing ? (
                    <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload size={20} aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">
                    Selecciona o fotografía 1 a {MAX_SCAN_IMAGES} capturas
                    <span className="hidden sm:inline"> o pega (Cmd+V / Ctrl+V)</span>
                  </p>
                  <p className="text-xs text-subtle">
                    En celular puedes tomar foto de un estado de cuenta físico o elegir varias capturas para fusionarlas en una sola tarjeta.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={compressing}
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="btn-secondary min-h-10 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload size={14} aria-hidden="true" />
                    <span>Elegir capturas</span>
                  </button>
                  <button
                    type="button"
                    disabled={compressing}
                    onClick={(e) => {
                      e.stopPropagation();
                      openCamera();
                    }}
                    className="btn-primary min-h-10 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Camera size={14} aria-hidden="true" />
                    <span>Tomar foto</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const list = Array.from(e.dataTransfer.files ?? []);
                  if (list.length > 0) void addImageFiles(list);
                }}
                className={`rounded-2xl border p-3.5 space-y-3 transition ${
                  dragging
                    ? "border-primary bg-primary/10"
                    : "border-line bg-surface-soft/40"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">
                    Capturas listas para analizar ({stagedImages.length}/{MAX_SCAN_IMAGES})
                  </p>
                  <div className="flex items-center gap-1.5">
                    {stagedImages.length < MAX_SCAN_IMAGES && (
                      <button
                        type="button"
                        disabled={compressing}
                        onClick={openCamera}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink hover:border-primary/50 hover:text-primary-bright transition cursor-pointer disabled:opacity-50"
                      >
                        <Camera size={13} aria-hidden="true" />
                        <span>Tomar foto</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={resetAllCaptures}
                      className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted hover:text-danger-text hover:bg-hover transition cursor-pointer"
                    >
                      Quitar todas
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {stagedImages.map((img, idx) => (
                    <div
                      key={img.id}
                      className="relative group rounded-xl overflow-hidden border border-line bg-surface-raised aspect-[4/3]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.dataUrl}
                        alt={`Captura ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-1.5 top-1.5 rounded-md bg-canvas/85 border border-line px-1.5 py-0.5 text-[10px] font-mono font-semibold text-ink">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeStagedImage(img.id)}
                        aria-label={`Quitar captura ${idx + 1}`}
                        className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-canvas/90 border border-line text-muted hover:text-danger-text cursor-pointer"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}

                  {stagedImages.length < MAX_SCAN_IMAGES && (
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl border-2 border-dashed border-line bg-surface-soft/50 hover:border-primary/60 hover:bg-surface-soft aspect-[4/3] flex flex-col items-center justify-center gap-1 text-muted hover:text-primary-bright transition cursor-pointer p-2"
                    >
                      {compressing ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <Plus size={18} />
                      )}
                      <span className="text-[11px] font-semibold text-center leading-tight">
                        Agregar otra ({stagedImages.length}/{MAX_SCAN_IMAGES})
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-subtle">
                    {stagedImages.length === 1
                      ? "Puedes pegar (Cmd+V) o agregar más capturas antes de analizar."
                      : "Se leerán juntas y se fusionarán los datos de la misma tarjeta automáticamente."}
                  </p>
                  <button
                    type="button"
                    disabled={compressing || scanning}
                    onClick={() => void runAnalysis()}
                    className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ScanLine size={13} aria-hidden="true" />
                    {stagedImages.length === 1
                      ? "Analizar captura"
                      : `Analizar ${stagedImages.length} capturas juntas`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Preview + Scanning / Review State */}
        {hasAnalyzed && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/45 p-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center -space-x-2 shrink-0">
                  {stagedImages.map((img, i) => (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      key={img.id}
                      src={img.dataUrl}
                      alt={`Captura analizada ${i + 1}`}
                      className="h-11 w-14 rounded-lg object-cover border border-line bg-surface-raised"
                    />
                  ))}
                </div>
                <div className="min-w-0">
                  {scanning ? (
                    <p className="text-xs font-semibold text-primary-bright flex items-center gap-1.5">
                      <Loader2 size={14} className="animate-spin shrink-0" />
                      {stagedImages.length > 1
                        ? `Fusionando ${stagedImages.length} capturas (deuda, disponible, corte, Contado y Mínimo)…`
                        : "Leyendo deuda, disponible, corte, Contado y Mínimo…"}
                    </p>
                  ) : scanMeta ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink truncate">
                          {scanMeta.sourceInstitution ||
                            `${stagedImages.length} ${stagedImages.length === 1 ? "captura analizada" : "capturas fusionadas"}`}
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
                    <p className="text-xs text-muted">
                      {stagedImages.length}{" "}
                      {stagedImages.length === 1 ? "captura cargada" : "capturas cargadas"}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={scanning || applying}
                  onClick={backToStaging}
                  className="btn-secondary !py-1.5 !px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} />
                  Agregar / cambiar
                </button>
                <button
                  type="button"
                  disabled={scanning || applying}
                  onClick={resetAllCaptures}
                  aria-label="Reiniciar capturas"
                  className="btn-secondary !py-1.5 !px-2 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={12} />
                </button>
              </div>
            </div>

            {!scanning && rows.length === 0 && !error && (
              <div className="rounded-xl border border-warning-line bg-warning-soft/50 p-4 text-center space-y-2">
                <p className="text-xs font-semibold text-warning">
                  No detecté tarjetas, cuentas ni deudas legibles en las capturas.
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
                                    secondaryDropGuard: null,
                                    primaryDropGuard: null,
                                  });
                                } else {
                                  const found = linkOptions.find((a) => a.id === val);
                                  const nextSnapshot = found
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
                                    : null;
                                  const reGuard = applyExistingCardDualCurrencyGuard(
                                    {
                                      kind: row.kind,
                                      currency: row.currency,
                                      current_balance: Number(row.currentBalance) || 0,
                                      secondary_currency: row.hasSecondary
                                        ? row.secondaryCurrency
                                        : null,
                                      secondary_balance: row.hasSecondary
                                        ? Number(row.secondaryBalance) || 0
                                        : 0,
                                      secondary_statement_balance: toOptionalNum(
                                        row.secondaryStatementBalance
                                      ),
                                      secondary_minimum_payment: toOptionalNum(
                                        row.secondaryMinimumPayment
                                      ),
                                    },
                                    nextSnapshot
                                  );
                                  updateRow(idx, {
                                    action: "update",
                                    matchedAccountId: val,
                                    existingSnapshot: nextSnapshot,
                                    hasSecondary: reGuard.hasSecondary,
                                    secondaryCurrency: reGuard.secondaryCurrency,
                                    secondaryBalance: reGuard.secondaryBalance,
                                    secondaryStatementBalance:
                                      reGuard.secondaryStatementBalance,
                                    secondaryMinimumPayment:
                                      reGuard.secondaryMinimumPayment,
                                    secondaryDropGuard: reGuard.secondaryDropGuard,
                                    primaryDropGuard: reGuard.primaryDropGuard,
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

                      {/* Dual-Currency Protection Banner (prevents silent USD debt erasure post cut-off) */}
                      {row.action === "update" && row.secondaryDropGuard && (
                        <div
                          role="alert"
                          className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2.5 text-[11px] text-ink space-y-2"
                        >
                          <div className="flex items-start gap-2">
                            <AlertTriangle
                              size={14}
                              className="text-warning shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <p className="leading-relaxed">
                              <strong className="text-warning">
                                Protección de deuda en {row.secondaryDropGuard.currency}:
                              </strong>{" "}
                              La captura muestra{" "}
                              <strong className="tabular-nums">
                                {formatMoney(0, row.secondaryDropGuard.currency)}
                              </strong>{" "}
                              (o sin dólares), pero tenías{" "}
                              <strong className="tabular-nums">
                                {formatMoney(
                                  row.secondaryDropGuard.previousBalance,
                                  row.secondaryDropGuard.currency
                                )}
                              </strong>{" "}
                              registrados. Varios bancos ocultan el saldo en dólares en la tabla resumen tras el corte; verifica tu pantalla de pago antes de ponerlo en cero.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              aria-pressed={row.secondaryDropGuard.mode === "preserved"}
                              onClick={() =>
                                updateRow(
                                  idx,
                                  resolveSecondaryGuardSelection(
                                    row.secondaryDropGuard!,
                                    "preserved"
                                  )
                                )
                              }
                              className={`min-h-11 sm:min-h-9 rounded-lg border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                                row.secondaryDropGuard.mode === "preserved"
                                  ? "border-line-strong bg-primary text-on-primary"
                                  : "border-line bg-surface-raised text-ink hover:border-line-strong"
                              }`}
                            >
                              Mantener{" "}
                              {formatMoney(
                                row.secondaryDropGuard.previousBalance,
                                row.secondaryDropGuard.currency
                              )}
                            </button>
                            <button
                              type="button"
                              aria-pressed={row.secondaryDropGuard.mode === "confirmed_zero"}
                              onClick={() =>
                                updateRow(
                                  idx,
                                  resolveSecondaryGuardSelection(
                                    row.secondaryDropGuard!,
                                    "confirmed_zero"
                                  )
                                )
                              }
                              className={`min-h-11 sm:min-h-9 rounded-lg border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                                row.secondaryDropGuard.mode === "confirmed_zero"
                                  ? "border-warning-line bg-surface-raised text-warning font-semibold"
                                  : "border-line bg-surface-raised text-muted hover:text-ink hover:border-line-strong"
                              }`}
                            >
                              Confirmar en{" "}
                              {formatMoney(0, row.secondaryDropGuard.currency)}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Primary Balance Drop-to-Zero Caution */}
                      {row.action === "update" &&
                        row.primaryDropGuard &&
                        primaryNum <= 0 && (
                          <div
                            role="alert"
                            className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-[11px] text-ink flex items-start gap-2"
                          >
                            <AlertTriangle
                              size={14}
                              className="text-warning shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <p className="leading-relaxed">
                              La deuda principal pasaría de{" "}
                              <strong className="tabular-nums">
                                {formatMoney(
                                  row.primaryDropGuard.previousBalance,
                                  row.primaryDropGuard.currency
                                )}
                              </strong>{" "}
                              a{" "}
                              <strong className="tabular-nums">
                                {formatMoney(0, row.currency)}
                              </strong>
                              . Verifica que realmente esté pagada antes de aplicar.
                            </p>
                          </div>
                        )}

                      {/* Guided Arqueo Panel for Matched Liquid Bank / Recurrente Accounts */}
                      {!isCard &&
                        !isDebt &&
                        row.action === "update" &&
                        snap &&
                        onReconcileAccount && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <label className="inline-flex items-center gap-2 font-semibold text-ink cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={row.reconcileAsArqueo}
                                  onChange={(e) =>
                                    updateRow(idx, {
                                      reconcileAsArqueo: e.target.checked,
                                    })
                                  }
                                  className="rounded border-line"
                                />
                                <span>Hacer arqueo registrado (recomendado)</span>
                              </label>
                              <span className="text-[11px] text-subtle">
                                {row.reconcileAsArqueo
                                  ? "Guarda el motivo exacto del cuadre o descuadre"
                                  : "Solo sobrescribirá el saldo sin movimiento"}
                              </span>
                            </div>

                            {row.reconcileAsArqueo && (
                              <AccountReconcileReasonPicker
                                compact
                                accountName={snap.name || row.name}
                                currency={row.currency}
                                registeredBalance={snap.current_balance}
                                countedBalance={primaryNum}
                                reasonCode={row.reconcileReasonCode}
                                counterpartyAccountId={
                                  row.reconcileCounterpartyAccountId
                                }
                                note={row.reconcileNote}
                                otherAccounts={compatibleLiquid.filter(
                                  (a) => a.id !== row.matchedAccountId
                                )}
                                onReasonChange={(code) =>
                                  updateRow(idx, { reconcileReasonCode: code })
                                }
                                onCounterpartyChange={(id) =>
                                  updateRow(idx, {
                                    reconcileCounterpartyAccountId: id,
                                  })
                                }
                                onNoteChange={(note) =>
                                  updateRow(idx, { reconcileNote: note })
                                }
                              />
                            )}
                          </div>
                        )}

                      {/* Before -> After Diff Banner for Updates (Cards / Debts / Non-Arqueo) */}
                      {row.action === "update" &&
                        snap &&
                        (isCard || isDebt || !row.reconcileAsArqueo || !onReconcileAccount) && (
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

                      {/* Compact Diff Summary Strip + Toggle to Expand Full Fields */}
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-ink truncate">
                            {row.name || row.institution || "Registro detectado"}
                            {row.last4 ? ` ••••${row.last4}` : ""}
                          </p>
                          <p className="text-[11px] text-muted">
                            {isCard ? "Deuda: " : "Saldo: "}
                            <strong className="text-ink">
                              {formatMoney(primaryNum, row.currency)}
                              {isCard && row.hasSecondary && row.secondaryCurrency
                                ? ` + ${formatMoney(secNum, row.secondaryCurrency)}`
                                : ""}
                            </strong>
                            {isCard && row.statementBalance
                              ? ` · Contado: ${formatMoney(Number(row.statementBalance) || 0, row.currency)}`
                              : ""}
                            {isCard && row.cutOffDay
                              ? ` · Corte día ${row.cutOffDay}`
                              : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-expanded={Boolean(expandedRows[row.key])}
                          onClick={() =>
                            setExpandedRows((prev) => ({
                              ...prev,
                              [row.key]: !prev[row.key],
                            }))
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-semibold text-primary-bright hover:border-primary/40 transition cursor-pointer shrink-0"
                        >
                          <span>{expandedRows[row.key] ? "Ocultar campos" : "Editar campos"}</span>
                          {expandedRows[row.key] ? (
                            <ChevronUp size={13} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={13} aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {expandedRows[row.key] && (
                      <div className="space-y-3">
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
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      const parsedNext = Number(nextVal);
                                      updateRow(idx, {
                                        secondaryBalance: nextVal,
                                        ...(Number.isFinite(parsedNext) && parsedNext > 0
                                          ? { secondaryDropGuard: null }
                                          : {}),
                                      });
                                    }}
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
                              <Calculator size={11} className="text-primary-bright" aria-hidden="true" />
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
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft/50 px-3 py-2 text-xs text-danger-text"
          >
            {error}
          </div>
        )}

        {cameraModalOpen && (
          <CameraCaptureModal
            isOpen={cameraModalOpen}
            onClose={() => setCameraModalOpen(false)}
            onCapture={(file) => void addImageFiles([file])}
            onFallbackToGallery={() => {
              window.requestAnimationFrame(() => fileInputRef.current?.click());
            }}
            title="Fotografiar estado de cuenta"
            subtitle="Encuadra montos, saldo actual, corte y pago de contado con buena luz."
          />
        )}
    </FinanceModalFrame>
  );
}
