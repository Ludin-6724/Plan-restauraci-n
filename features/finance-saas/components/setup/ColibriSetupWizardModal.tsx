"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  Compass,
  CreditCard,
  Landmark,
  Mic,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceDebtCategory,
  type FinanceOverviewPayload,
} from "@/features/finance/types";
import { todayISO } from "@/lib/plan-calendar";
import {
  COLIBRI_GUIDE_TOPICS,
  type ColibriGuideTopicId,
} from "../../utils/colibri-guided-tour";
import {
  buildSuggestedLiquidAccountName,
  CARD_BANK_PRESETS,
  computeWizardLiveSnapshot,
  findMatchingLiquidAccount,
  FIXED_BILL_PRESETS,
  LIQUID_ACCOUNT_PRESETS,
  parseMoneyInput,
  type LiquidAccountSubType,
} from "../../utils/setup-wizard-presets";
import { ColibriMark } from "../ColibriMark";

const WIZARD_STEPS: readonly {
  id: GuidedOnboardingStep;
  label: string;
}[] = [
  { id: "liquid", label: "1. Capital" },
  { id: "card", label: "2. Tarjetas" },
  { id: "obligations", label: "3. Fijos y deudas" },
  { id: "guide", label: "4. Listo" },
] as const;

export function ColibriSetupWizardModal({
  open,
  initialStep = "liquid",
  userName,
  overview,
  onClose,
  onComplete,
  onOpenScanner,
  onOpenColibriVoice,
  onOpenColibriFreeCapture,
  onStartScreenTour,
}: {
  open: boolean;
  initialStep?: GuidedOnboardingStep;
  userName?: string;
  overview: FinanceOverviewPayload | null;
  onClose: () => void;
  onComplete: () => void;
  onOpenScanner: () => void;
  onOpenColibriVoice: () => void;
  onOpenColibriFreeCapture: () => void;
  onStartScreenTour?: () => void;
}) {
  const [step, setStep] = useState<GuidedOnboardingStep>(initialStep);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Step 1: Liquid accounts state
  const [liquidPresetId, setLiquidPresetId] = useState<string>("banrural");
  const [liquidSubType, setLiquidSubType] = useState<LiquidAccountSubType>("savings");
  const [liquidCustomName, setLiquidCustomName] = useState("");
  const [liquidCurrency, setLiquidCurrency] = useState<"GTQ" | "USD">("GTQ");
  const [liquidAmount, setLiquidAmount] = useState("");
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editingAccountBalance, setEditingAccountBalance] = useState("");
  const liquidAmountRef = useRef<HTMLInputElement | null>(null);

  // Step 2: Credit card state
  const [cardPresetId, setCardPresetId] = useState<string>("bi");
  const [cardCustomName, setCardCustomName] = useState("");
  const [cardLast4, setCardLast4] = useState("");
  const [cardDebtGtq, setCardDebtGtq] = useState("");
  const [cardHasUsd, setCardHasUsd] = useState(false);
  const [cardDebtUsd, setCardDebtUsd] = useState("");
  const [cardShowDates, setCardShowDates] = useState(false);
  const [cardCutOffDay, setCardCutOffDay] = useState("");
  const [cardDueDay, setCardDueDay] = useState("");

  // Step 3: Obligations (fixed bills & debts) state
  const [obligationTab, setObligationTab] = useState<"recurring" | "debt">("recurring");
  const [billPresetId, setBillPresetId] = useState<string>("alquiler");
  const [billName, setBillName] = useState("Alquiler");
  const [billVariable, setBillVariable] = useState(false);
  const [billCurrency, setBillCurrency] = useState<"GTQ" | "USD">("GTQ");
  const [billAmount, setBillAmount] = useState("");
  const [billDay, setBillDay] = useState("1");

  const [debtCreditor, setDebtCreditor] = useState("");
  const [debtCategory, setDebtCategory] = useState<FinanceDebtCategory>("loan");
  const [debtCurrency, setDebtCurrency] = useState<"GTQ" | "USD">("GTQ");
  const [debtAmount, setDebtAmount] = useState("");
  const [debtMonthly, setDebtMonthly] = useState("");

  // Step 4: Quick guide accordion
  const [openGuideTopic, setOpenGuideTopic] = useState<ColibriGuideTopicId | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const notifyRefresh = useCallback(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("bosque:finance-updated"));
    }
  }, []);

  const liquidAccounts = useMemo(
    () =>
      (overview?.accounts ?? []).filter(
        (a) =>
          a.account_type === "cash" ||
          a.account_type === "checking" ||
          a.account_type === "savings"
      ),
    [overview?.accounts]
  );

  const creditCards = useMemo(
    () =>
      (overview?.accounts ?? []).filter((a) => a.account_type === "credit_card"),
    [overview?.accounts]
  );

  const activeRecurring = useMemo(
    () =>
      (overview?.recurring ?? []).filter(
        (r) => r.status === "active" && r.kind !== "income"
      ),
    [overview?.recurring]
  );

  const activeDebts = useMemo(
    () => (overview?.debts ?? []).filter((d) => d.status !== "paid"),
    [overview?.debts]
  );

  const snapshot = useMemo(() => computeWizardLiveSnapshot(overview), [overview]);

  const activeLiquidPreset = useMemo(
    () =>
      LIQUID_ACCOUNT_PRESETS.find((p) => p.id === liquidPresetId) ??
      LIQUID_ACCOUNT_PRESETS[0]!,
    [liquidPresetId]
  );

  const proposedLiquidName = useMemo(
    () =>
      buildSuggestedLiquidAccountName({
        presetId: liquidPresetId,
        accountType: liquidSubType,
        customName: activeLiquidPreset.isCustom ? liquidCustomName : "",
      }),
    [activeLiquidPreset.isCustom, liquidCustomName, liquidPresetId, liquidSubType]
  );

  const existingMatchingLiquid = useMemo(
    () => findMatchingLiquidAccount(liquidAccounts, proposedLiquidName),
    [liquidAccounts, proposedLiquidName]
  );

  const selectLiquidPreset = (presetId: string) => {
    const preset = LIQUID_ACCOUNT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setLiquidPresetId(preset.id);
    setLiquidSubType(preset.defaultType);
    setErrorMsg(null);
    if (!preset.isCustom) {
      setLiquidCustomName("");
      window.requestAnimationFrame(() => liquidAmountRef.current?.focus());
    }
  };

  const handleSaveLiquidAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (activeLiquidPreset.isCustom && !liquidCustomName.trim()) {
      setErrorMsg("Escribe el nombre del banco o cuenta para continuar.");
      return;
    }

    const parsed = parseMoneyInput(liquidAmount, { allowZero: true });
    if (parsed === null) {
      setErrorMsg("Ingresa tu saldo actual (puedes escribir 0 si empieza vacía).");
      return;
    }

    setBusy(true);
    try {
      if (existingMatchingLiquid) {
        const res = await fetch(`/api/finance/accounts/${existingMatchingLiquid.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            current_balance: parsed,
            currency: liquidCurrency,
            account_type: liquidSubType,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "No se pudo actualizar el saldo de la cuenta.");
        }
        setFeedbackMsg(
          `Saldo actualizado: ${existingMatchingLiquid.name} · ${formatMoney(parsed, liquidCurrency)}`
        );
      } else {
        const res = await fetch("/api/finance/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: proposedLiquidName,
            account_type: liquidSubType,
            institution: activeLiquidPreset.isCustom
              ? liquidCustomName.trim()
              : activeLiquidPreset.institution,
            currency: liquidCurrency,
            current_balance: parsed,
            is_default: liquidAccounts.length === 0,
            today: todayISO(),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "No se pudo guardar la cuenta.");
        }
        setFeedbackMsg(
          `Cuenta guardada: ${proposedLiquidName} · ${formatMoney(parsed, liquidCurrency)}`
        );
      }

      setLiquidAmount("");
      setLiquidCustomName("");
      notifyRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error de red al guardar la cuenta."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleInlineEditAccountBalance = async (accountId: string) => {
    const parsed = parseMoneyInput(editingAccountBalance, { allowZero: true });
    if (parsed === null) {
      setErrorMsg("Ingresa un saldo válido (0 o mayor).");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/finance/accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_balance: parsed }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo actualizar el saldo.");
      }
      setEditingAccountId(null);
      setEditingAccountBalance("");
      setFeedbackMsg("Saldo actualizado al instante.");
      notifyRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error al actualizar saldo."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/finance/accounts/${accountId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo eliminar la cuenta.");
      }
      notifyRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error al eliminar.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    const preset =
      CARD_BANK_PRESETS.find((p) => p.id === cardPresetId) ?? CARD_BANK_PRESETS[0]!;
    if (preset.isCustom && !cardCustomName.trim()) {
      setErrorMsg("Indica el banco o nombre de tu tarjeta.");
      return;
    }

    const debtGtq = parseMoneyInput(cardDebtGtq, { allowZero: true });
    if (debtGtq === null) {
      setErrorMsg("Ingresa tu deuda actual en quetzales (escribe 0 si está al día).");
      return;
    }

    const debtUsd = cardHasUsd ? parseMoneyInput(cardDebtUsd, { allowZero: true }) : null;
    if (cardHasUsd && debtUsd === null) {
      setErrorMsg("Ingresa tu deuda actual en dólares o desactiva la opción US$.");
      return;
    }

    const cleanLast4 = cardLast4.replace(/\D/g, "").slice(-4);
    const parsedCutOff = cardCutOffDay ? Number(cardCutOffDay) : null;
    const parsedDue = cardDueDay ? Number(cardDueDay) : null;
    const cutOff =
      parsedCutOff && Number.isInteger(parsedCutOff) && parsedCutOff >= 1 && parsedCutOff <= 31
        ? parsedCutOff
        : null;
    const dueDay =
      parsedDue && Number.isInteger(parsedDue) && parsedDue >= 1 && parsedDue <= 31
        ? parsedDue
        : null;

    const cardName = preset.isCustom
      ? cardCustomName.trim().slice(0, 120)
      : cleanLast4
        ? `${preset.defaultCardName} ••••${cleanLast4}`
        : preset.defaultCardName;

    setBusy(true);
    try {
      const res = await fetch("/api/finance/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cardName,
          account_type: "credit_card",
          institution: preset.isCustom ? cardCustomName.trim() : preset.institution,
          last4: cleanLast4,
          currency: "GTQ",
          current_balance: debtGtq,
          secondary_currency: cardHasUsd ? "USD" : null,
          secondary_balance: cardHasUsd ? debtUsd ?? 0 : 0,
          cut_off_day: cutOff,
          payment_due_day: dueDay,
          cut_off_reminder_enabled: Boolean(cutOff || dueDay),
          today: todayISO(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar la tarjeta.");
      }

      setFeedbackMsg(
        `Tarjeta guardada: ${cardName} · ${formatMoney(debtGtq, "GTQ")}${
          cardHasUsd && debtUsd ? ` + ${formatMoney(debtUsd, "USD")}` : ""
        }`
      );
      setCardCustomName("");
      setCardLast4("");
      setCardDebtGtq("");
      setCardHasUsd(false);
      setCardDebtUsd("");
      setCardCutOffDay("");
      setCardDueDay("");
      setCardShowDates(false);
      notifyRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error de red al guardar la tarjeta."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    const trimmedName = billName.trim();
    if (!trimmedName) {
      setErrorMsg("Escribe el nombre del pago fijo.");
      return;
    }

    const parsedAmount = billVariable
      ? billAmount.trim()
        ? parseMoneyInput(billAmount, { allowZero: false })
        : null
      : parseMoneyInput(billAmount, { allowZero: false });
    if (!billVariable && parsedAmount === null) {
      setErrorMsg("Ingresa un monto mayor a 0 o marca que el monto cambia cada mes.");
      return;
    }

    const dayNum = Number(billDay);
    const billingDay =
      Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31 ? dayNum : 1;
    const preset = FIXED_BILL_PRESETS.find((p) => p.id === billPresetId);

    setBusy(true);
    try {
      const res = await fetch("/api/finance/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: preset?.kind ?? "bill",
          name: trimmedName,
          amount_mode: billVariable ? "variable" : "fixed",
          amount: parsedAmount,
          currency: billCurrency,
          category_slug: preset?.categorySlug ?? "otros_gastos",
          frequency: "monthly",
          billing_day: billingDay,
          auto_log: false,
          today: todayISO(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar el pago fijo.");
      }

      setFeedbackMsg(
        `Pago fijo guardado: ${trimmedName}${
          parsedAmount ? ` · ${formatMoney(parsedAmount, billCurrency)}` : " · Variable"
        } (día ${billingDay})`
      );
      setBillAmount("");
      notifyRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error de red al guardar el pago fijo."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    const creditor = debtCreditor.trim();
    if (!creditor) {
      setErrorMsg("Indica a qué banco o persona le debes.");
      return;
    }
    const amount = parseMoneyInput(debtAmount, { allowZero: false });
    if (amount === null) {
      setErrorMsg("Ingresa el saldo pendiente mayor a 0.");
      return;
    }
    const monthly = debtMonthly.trim()
      ? parseMoneyInput(debtMonthly, { allowZero: false })
      : null;

    setBusy(true);
    try {
      const res = await fetch("/api/finance/debts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creditor,
          title: debtCategory === "loan" ? `Préstamo ${creditor}` : `Deuda con ${creditor}`,
          category: debtCategory,
          currency: debtCurrency,
          original_amount: amount,
          remaining_balance: amount,
          monthly_payment: monthly,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar la deuda.");
      }

      setFeedbackMsg(
        `Deuda guardada: ${creditor} · ${formatMoney(amount, debtCurrency)}`
      );
      setDebtCreditor("");
      setDebtAmount("");
      setDebtMonthly("");
      notifyRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error de red al guardar la deuda."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/finance/recurring/${id}`, { method: "DELETE" });
      notifyRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDebt = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/finance/debts/${id}`, { method: "DELETE" });
      notifyRefresh();
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const stepOrder: Record<GuidedOnboardingStep, number> = {
    liquid: 0,
    card: 1,
    obligations: 2,
    guide: 3,
  };
  const currentIdx = stepOrder[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="colibri-setup-wizard-title"
      className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-scrim sm:p-4 backdrop-blur-xs"
    >
      <div className="flex h-[96dvh] sm:h-auto sm:max-h-[90dvh] w-full sm:max-w-xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-line-strong bg-surface-raised">
        {/* Top bar */}
        <div className="shrink-0 border-b border-line bg-surface px-4 pt-3.5 pb-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-raised text-primary-bright">
                <ColibriMark size={18} />
              </span>
              <div className="min-w-0">
                <h2
                  id="colibri-setup-wizard-title"
                  className="text-sm sm:text-base font-semibold tracking-tight text-ink truncate"
                >
                  Guía de configuración
                </h2>
                <p className="text-[11px] text-muted flex items-center gap-1 truncate">
                  <ShieldCheck size={12} className="text-success shrink-0" aria-hidden="true" />
                  <span>Privado · Sin claves bancarias · No gasta cuota IA</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer shrink-0"
            >
              <span className="hidden sm:inline">Guardar y salir</span>
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {/* 4-step interactive stepper */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {WIZARD_STEPS.map((item, idx) => {
              const isActive = item.id === step;
              const isStepPopulated =
                (item.id === "liquid" && liquidAccounts.length > 0) ||
                (item.id === "card" && creditCards.length > 0) ||
                (item.id === "obligations" &&
                  (activeRecurring.length > 0 || activeDebts.length > 0));
              const isDone = idx < currentIdx || (!isActive && isStepPopulated);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setStep(item.id);
                    setErrorMsg(null);
                    setFeedbackMsg(null);
                  }}
                  className={`inline-flex min-h-9 sm:min-h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold transition cursor-pointer ${
                    isActive
                      ? "bg-primary text-on-primary"
                      : isDone
                        ? "bg-success-soft text-success"
                        : "border border-line bg-surface-raised text-subtle hover:text-ink"
                  }`}
                >
                  {isDone && <Check size={11} aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable step content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text"
            >
              {errorMsg}
            </div>
          )}

          {feedbackMsg && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-success-line bg-success-soft px-3.5 py-2.5 text-xs font-medium text-success"
            >
              <Check size={14} className="shrink-0" aria-hidden="true" />
              <span>{feedbackMsg}</span>
            </div>
          )}

          {/* STEP 1: LIQUID CAPITAL */}
          {step === "liquid" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-semibold tracking-tight text-ink">
                  ¿Cuánto dinero tienes disponible hoy?
                </h3>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Toca un banco o efectivo y escribe tu saldo actual. Se crea la cuenta y se suma al instante a tu capital.
                </p>
              </div>

              {/* 1-tap Bank & Cash Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-ink">
                  1. Elige banco o efectivo
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LIQUID_ACCOUNT_PRESETS.map((preset) => {
                    const active = liquidPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => selectLiquidPreset(preset.id)}
                        className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line bg-surface-soft/55 text-ink hover:border-line-strong hover:bg-hover"
                        }`}
                      >
                        {preset.isCash ? (
                          <Banknote size={13} aria-hidden="true" />
                        ) : (
                          <Landmark size={13} aria-hidden="true" />
                        )}
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Account form */}
              <form
                onSubmit={(e) => void handleSaveLiquidAccount(e)}
                className="rounded-xl bg-surface-soft/55 p-3.5 space-y-3"
              >
                {!activeLiquidPreset.isCash && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      2. Tipo de cuenta
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Tipo de cuenta bancaria"
                      className="inline-flex rounded-xl border border-line bg-surface p-0.5"
                    >
                      {(
                        [
                          { id: "savings", label: "Ahorro" },
                          { id: "checking", label: "Monetaria" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={liquidSubType === opt.id}
                          onClick={() => setLiquidSubType(opt.id)}
                          className={`min-h-9 sm:min-h-8 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                            liquidSubType === opt.id
                              ? "bg-primary text-on-primary"
                              : "text-muted hover:text-ink"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeLiquidPreset.isCustom && (
                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-custom-bank"
                      className="block text-xs font-semibold text-ink"
                    >
                      Nombre del banco o cuenta
                    </label>
                    <input
                      id="wizard-custom-bank"
                      type="text"
                      value={liquidCustomName}
                      onChange={(e) => setLiquidCustomName(e.target.value)}
                      placeholder="Ej. Cooperativa, Bantrab, Caja chica"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="wizard-liquid-balance"
                      className="text-xs font-semibold text-ink"
                    >
                      Saldo en {proposedLiquidName}
                    </label>
                    <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
                      {(["GTQ", "USD"] as const).map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => setLiquidCurrency(cur)}
                          className={`min-h-8 sm:min-h-7 rounded-md px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                            liquidCurrency === cur
                              ? "bg-primary text-on-primary"
                              : "text-muted hover:text-ink"
                          }`}
                        >
                          {cur === "GTQ" ? "Q" : "US$"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3.5 text-sm font-semibold text-muted">
                      {liquidCurrency === "GTQ" ? "Q" : "US$"}
                    </span>
                    <input
                      ref={liquidAmountRef}
                      id="wizard-liquid-balance"
                      type="text"
                      inputMode="decimal"
                      value={liquidAmount}
                      onChange={(e) => setLiquidAmount(e.target.value)}
                      placeholder="0.00"
                      className={`w-full min-h-12 rounded-xl border border-line bg-surface-raised pr-3.5 text-lg font-semibold text-ink tabular-nums focus:border-primary focus:outline-none ${
                        liquidCurrency === "GTQ" ? "pl-9" : "pl-12"
                      }`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>
                    {busy
                      ? "Guardando…"
                      : existingMatchingLiquid
                        ? `Actualizar saldo de ${existingMatchingLiquid.name}`
                        : `Agregar ${proposedLiquidName}`}
                  </span>
                </button>
              </form>

              {/* Live saved accounts list */}
              {liquidAccounts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Tus cuentas registradas ({liquidAccounts.length})
                    </span>
                    <span className="rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success tabular-nums">
                      Capital: {formatMoney(snapshot.liquidTotalInBase, snapshot.baseCurrency)}
                    </span>
                  </div>

                  <ul className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                    {liquidAccounts.map((acc) => {
                      const isEditing = editingAccountId === acc.id;
                      return (
                        <li key={acc.id} className="px-3.5 py-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-soft text-primary-bright">
                                {acc.account_type === "cash" ? (
                                  <Banknote size={15} aria-hidden="true" />
                                ) : (
                                  <Landmark size={15} aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                                  {acc.name}
                                </p>
                                <p className="text-[11px] text-subtle">
                                  {FINANCE_ACCOUNT_TYPE_LABELS[acc.account_type]}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-xs sm:text-sm font-bold text-ink tabular-nums mr-1">
                                {formatMoney(acc.current_balance, acc.currency)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Editar saldo de ${acc.name}`}
                                onClick={() => {
                                  setEditingAccountId(acc.id);
                                  setEditingAccountBalance(String(acc.current_balance));
                                }}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Eliminar ${acc.name}`}
                                disabled={busy}
                                onClick={() => void handleDeleteAccount(acc.id)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-danger-text hover:bg-danger-soft/60 transition cursor-pointer"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                aria-label={`Nuevo saldo para ${acc.name}`}
                                value={editingAccountBalance}
                                onChange={(e) => setEditingAccountBalance(e.target.value)}
                                className="min-h-9 w-32 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleInlineEditAccountBalance(acc.id)}
                                className="btn-primary min-h-9 !py-1 !px-3 text-xs font-semibold cursor-pointer"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAccountId(null)}
                                className="min-h-9 px-2 text-xs text-muted hover:text-ink cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    window.requestAnimationFrame(onOpenColibriVoice);
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
                >
                  <Mic size={13} className="text-primary-bright" aria-hidden="true" />
                  <span>¿Prefieres dictarlo a Colibrí por voz?</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: CREDIT CARDS */}
          {step === "card" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-semibold tracking-tight text-ink">
                  ¿Usas tarjetas de crédito?
                </h3>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Agrégalas para controlar deuda en Q y US$, fechas de corte y pagos mínimos sin intereses. Si no usas tarjetas, pasa al siguiente paso.
                </p>
              </div>

              {/* OCR bank screenshot shortcut */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/55 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">
                    ¿Tienes captura de tu banca en línea?
                  </p>
                  <p className="text-[11px] text-muted">
                    BI, Banrural o BAC: lee deuda Q/US$, corte y pago mínimo automáticamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    window.requestAnimationFrame(onOpenScanner);
                  }}
                  className="btn-secondary min-h-10 px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Camera size={14} className="text-primary-bright" aria-hidden="true" />
                  <span>Escanear captura</span>
                </button>
              </div>

              <form
                onSubmit={(e) => void handleSaveCard(e)}
                className="rounded-xl bg-surface-soft/55 p-3.5 space-y-3"
              >
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink">
                    Banco de la tarjeta
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CARD_BANK_PRESETS.map((preset) => {
                      const active = cardPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setCardPresetId(preset.id)}
                          className={`inline-flex min-h-10 sm:min-h-8 items-center rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "border-primary bg-primary text-on-primary"
                              : "border-line bg-surface-raised text-ink hover:border-line-strong"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {cardPresetId === "otra" && (
                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-card-custom-name"
                      className="block text-xs font-semibold text-ink"
                    >
                      Nombre o banco de la tarjeta
                    </label>
                    <input
                      id="wizard-card-custom-name"
                      type="text"
                      value={cardCustomName}
                      onChange={(e) => setCardCustomName(e.target.value)}
                      placeholder="Ej. Ficohsa Visa"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-card-debt-gtq"
                      className="block text-xs font-semibold text-ink"
                    >
                      Deuda actual (Q)
                    </label>
                    <input
                      id="wizard-card-debt-gtq"
                      type="text"
                      inputMode="decimal"
                      value={cardDebtGtq}
                      onChange={(e) => setCardDebtGtq(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-card-last4"
                      className="block text-xs font-semibold text-ink"
                    >
                      Últimos 4 dígitos (opcional)
                    </label>
                    <input
                      id="wizard-card-last4"
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) =>
                        setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                      }
                      placeholder="Ej. 3383"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                {/* Optional dual-currency USD toggle */}
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <label className="inline-flex min-h-11 items-center gap-2.5 py-1 text-xs font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cardHasUsd}
                      onChange={(e) => setCardHasUsd(e.target.checked)}
                      className="h-5 w-5 rounded border-line accent-primary"
                    />
                    <span>También tengo deuda en US$</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setCardShowDates((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary-bright hover:underline cursor-pointer"
                  >
                    <CalendarClock size={13} aria-hidden="true" />
                    <span>
                      {cardShowDates ? "Ocultar fechas" : "Agregar corte y pago"}
                    </span>
                  </button>
                </div>

                {cardHasUsd && (
                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-card-debt-usd"
                      className="block text-xs font-semibold text-ink"
                    >
                      Deuda actual en dólares (US$)
                    </label>
                    <input
                      id="wizard-card-debt-usd"
                      type="text"
                      inputMode="decimal"
                      value={cardDebtUsd}
                      onChange={(e) => setCardDebtUsd(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                {cardShowDates && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-card-cutoff"
                        className="block text-xs font-semibold text-ink"
                      >
                        Día de corte (1–31)
                      </label>
                      <input
                        id="wizard-card-cutoff"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={cardCutOffDay}
                        onChange={(e) =>
                          setCardCutOffDay(e.target.value.replace(/\D/g, "").slice(0, 2))
                        }
                        placeholder="Ej. 15"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-card-due"
                        className="block text-xs font-semibold text-ink"
                      >
                        Día límite de pago
                      </label>
                      <input
                        id="wizard-card-due"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={cardDueDay}
                        onChange={(e) =>
                          setCardDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))
                        }
                        placeholder="Ej. 5"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>{busy ? "Guardando…" : "Agregar tarjeta"}</span>
                </button>
              </form>

              {creditCards.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-ink">
                    Tarjetas registradas ({creditCards.length})
                  </span>
                  <ul className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                    {creditCards.map((card) => (
                      <li
                        key={card.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-soft text-primary-bright">
                            <CreditCard size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {formatAccountDisplayName(card)}
                            </p>
                            <p className="text-[11px] text-subtle">
                              {card.cut_off_day || card.payment_due_day
                                ? `Corte día ${card.cut_off_day ?? "—"} · Pago día ${card.payment_due_day ?? "—"}`
                                : card.institution || "Tarjeta de crédito"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-bold text-ink tabular-nums mr-1">
                            {formatMoney(card.current_balance, card.currency)}
                            {card.secondary_currency &&
                            (card.secondary_balance ?? 0) > 0
                              ? ` + ${formatMoney(card.secondary_balance ?? 0, card.secondary_currency)}`
                              : ""}
                          </span>
                          <button
                            type="button"
                            aria-label={`Eliminar ${card.name}`}
                            disabled={busy}
                            onClick={() => void handleDeleteAccount(card.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-danger-text hover:bg-danger-soft/60 transition cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: FIXED BILLS & DEBTS */}
          {step === "obligations" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-semibold tracking-tight text-ink">
                  Pagos fijos del mes y deudas
                </h3>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Alquiler, internet, luz o préstamos. Con esto calculamos cuánto dinero te queda realmente libre a 30 días.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Tipo de compromiso"
                className="grid grid-cols-2 rounded-xl border border-line bg-surface p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={obligationTab === "recurring"}
                  onClick={() => {
                    setObligationTab("recurring");
                    setErrorMsg(null);
                  }}
                  className={`min-h-10 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    obligationTab === "recurring"
                      ? "bg-primary text-on-primary"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Gasto fijo mensual
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={obligationTab === "debt"}
                  onClick={() => {
                    setObligationTab("debt");
                    setErrorMsg(null);
                  }}
                  className={`min-h-10 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    obligationTab === "debt"
                      ? "bg-primary text-on-primary"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Deuda o préstamo
                </button>
              </div>

              {obligationTab === "recurring" ? (
                <form
                  onSubmit={(e) => void handleSaveRecurring(e)}
                  className="rounded-xl bg-surface-soft/55 p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap gap-1.5">
                    {FIXED_BILL_PRESETS.map((preset) => {
                      const active = billPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setBillPresetId(preset.id);
                            setBillName(preset.isCustom ? "" : preset.label);
                            setBillVariable(preset.amountMode === "variable");
                            setBillDay(String(preset.defaultDay));
                          }}
                          className={`inline-flex min-h-9 items-center rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "border-primary bg-primary text-on-primary"
                              : "border-line bg-surface-raised text-ink hover:border-line-strong"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-bill-name"
                      className="block text-xs font-semibold text-ink"
                    >
                      Nombre del gasto
                    </label>
                    <input
                      id="wizard-bill-name"
                      type="text"
                      value={billName}
                      onChange={(e) => setBillName(e.target.value)}
                      placeholder="Ej. Alquiler, Internet, Luz"
                      className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="wizard-bill-amount"
                          className="text-xs font-semibold text-ink"
                        >
                          {billVariable ? "Estimado (opcional)" : "Monto mensual"}
                        </label>
                        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
                          {(["GTQ", "USD"] as const).map((cur) => (
                            <button
                              key={cur}
                              type="button"
                              onClick={() => setBillCurrency(cur)}
                              className={`min-h-7 rounded-md px-2 text-[11px] font-semibold transition cursor-pointer ${
                                billCurrency === cur
                                  ? "bg-primary text-on-primary"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              {cur === "GTQ" ? "Q" : "US$"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        id="wizard-bill-amount"
                        type="text"
                        inputMode="decimal"
                        value={billAmount}
                        onChange={(e) => setBillAmount(e.target.value)}
                        placeholder={billVariable ? "Opcional" : "0.00"}
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-bill-day"
                        className="block text-xs font-semibold text-ink"
                      >
                        Día de cobro (1–31)
                      </label>
                      <input
                        id="wizard-bill-day"
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={billDay}
                        onChange={(e) =>
                          setBillDay(e.target.value.replace(/\D/g, "").slice(0, 2))
                        }
                        placeholder="Ej. 10"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <label className="inline-flex min-h-11 items-center gap-2.5 py-1 text-xs font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={billVariable}
                      onChange={(e) => setBillVariable(e.target.checked)}
                      className="h-5 w-5 rounded border-line accent-primary"
                    />
                    <span>El monto cambia cada mes (solo recordatorio)</span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>{busy ? "Guardando…" : "Agregar pago fijo"}</span>
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleSaveDebt(e)}
                  className="rounded-xl bg-surface-soft/55 p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-debt-creditor"
                        className="block text-xs font-semibold text-ink"
                      >
                        ¿A quién le debes?
                      </label>
                      <input
                        id="wizard-debt-creditor"
                        type="text"
                        value={debtCreditor}
                        onChange={(e) => setDebtCreditor(e.target.value)}
                        placeholder="Ej. Banrural, Carlos"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-debt-category"
                        className="block text-xs font-semibold text-ink"
                      >
                        Tipo
                      </label>
                      <select
                        id="wizard-debt-category"
                        value={debtCategory}
                        onChange={(e) =>
                          setDebtCategory(e.target.value as FinanceDebtCategory)
                        }
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm text-ink focus:border-primary focus:outline-none"
                      >
                        <option value="loan">Préstamo bancario</option>
                        <option value="person">Persona / Familiar</option>
                        <option value="service_bill">Servicio atrasado</option>
                        <option value="other">Otra deuda</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="wizard-debt-amount"
                          className="text-xs font-semibold text-ink"
                        >
                          Saldo pendiente
                        </label>
                        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
                          {(["GTQ", "USD"] as const).map((cur) => (
                            <button
                              key={cur}
                              type="button"
                              onClick={() => setDebtCurrency(cur)}
                              className={`min-h-7 rounded-md px-2 text-[11px] font-semibold transition cursor-pointer ${
                                debtCurrency === cur
                                  ? "bg-primary text-on-primary"
                                  : "text-muted hover:text-ink"
                              }`}
                            >
                              {cur === "GTQ" ? "Q" : "US$"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        id="wizard-debt-amount"
                        type="text"
                        inputMode="decimal"
                        value={debtAmount}
                        onChange={(e) => setDebtAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="wizard-debt-monthly"
                        className="block text-xs font-semibold text-ink"
                      >
                        Cuota mensual (opcional)
                      </label>
                      <input
                        id="wizard-debt-monthly"
                        type="text"
                        inputMode="decimal"
                        value={debtMonthly}
                        onChange={(e) => setDebtMonthly(e.target.value)}
                        placeholder="Ej. 600"
                        className="w-full min-h-11 rounded-xl border border-line bg-surface-raised px-3 text-sm font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>{busy ? "Guardando…" : "Agregar deuda"}</span>
                  </button>
                </form>
              )}

              {(activeRecurring.length > 0 || activeDebts.length > 0) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Compromisos registrados ({activeRecurring.length + activeDebts.length})
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                        snapshot.freeLiquidity30dInBase < 0
                          ? "border-danger-line bg-danger-soft text-danger-text"
                          : "border-line bg-surface-soft text-ink"
                      }`}
                    >
                      Libre 30d: {formatMoney(snapshot.freeLiquidity30dInBase, snapshot.baseCurrency)}
                    </span>
                  </div>

                  <ul className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                    {activeRecurring.map((item) => (
                      <li
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-soft text-primary-bright">
                            <CalendarClock size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-subtle">
                              Gasto mensual{item.billing_day ? ` · día ${item.billing_day}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-bold text-ink tabular-nums mr-1">
                            {item.amount !== null
                              ? formatMoney(item.amount, item.currency)
                              : "Variable"}
                          </span>
                          <button
                            type="button"
                            aria-label={`Eliminar ${item.name}`}
                            disabled={busy}
                            onClick={() => void handleDeleteRecurring(item.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-danger-text hover:bg-danger-soft/60 transition cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                    {activeDebts.map((debt) => (
                      <li
                        key={debt.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-soft text-warning">
                            <ReceiptText size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {debt.creditor}
                            </p>
                            <p className="text-[11px] text-subtle">
                              Deuda{debt.monthly_payment ? ` · cuota ${formatMoney(debt.monthly_payment, debt.currency)}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-bold text-ink tabular-nums mr-1">
                            {formatMoney(debt.remaining_balance, debt.currency)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Eliminar deuda con ${debt.creditor}`}
                            disabled={busy}
                            onClick={() => void handleDeleteDebt(debt.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-danger-text hover:bg-danger-soft/60 transition cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: SUMMARY & QUICK GUIDE */}
          {step === "guide" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-semibold tracking-tight text-ink">
                  {userName?.trim()
                    ? `¡Listo, ${userName.trim()}! Tu punto de partida ya está activo.`
                    : "¡Listo! Tu punto de partida ya está activo."}
                </h3>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Todo quedó guardado en tu cuenta sin gastar tu cuota IA. Puedes ajustar o agregar más cuando quieras.
                </p>
              </div>

              {/* Real live 3-metric summary strip */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-surface p-3 space-y-0.5">
                  <span className="block text-[11px] font-medium text-muted">
                    Capital disponible
                  </span>
                  <strong className="block text-base font-bold text-ink tabular-nums">
                    {formatMoney(snapshot.liquidTotalInBase, snapshot.baseCurrency)}
                  </strong>
                  <span className="block text-[11px] text-subtle">
                    {snapshot.liquidCount}{" "}
                    {snapshot.liquidCount === 1 ? "cuenta" : "cuentas"}
                  </span>
                </div>

                <div className="rounded-xl border border-line bg-surface p-3 space-y-0.5">
                  <span className="block text-[11px] font-medium text-muted">
                    Tarjetas y deudas
                  </span>
                  <strong className="block text-base font-bold text-ink tabular-nums">
                    {formatMoney(snapshot.totalDebtInBase, snapshot.baseCurrency)}
                  </strong>
                  <span className="block text-[11px] text-subtle">
                    {snapshot.cardCount} tarjetas · {snapshot.debtCount} deudas
                  </span>
                </div>

                <div className="rounded-xl border border-line bg-surface p-3 space-y-0.5">
                  <span className="block text-[11px] font-medium text-muted">
                    Libre a 30 días
                  </span>
                  <strong
                    className={`block text-base font-bold tabular-nums ${
                      snapshot.freeLiquidity30dInBase < 0
                        ? "text-danger-text"
                        : "text-success"
                    }`}
                  >
                    {formatMoney(snapshot.freeLiquidity30dInBase, snapshot.baseCurrency)}
                  </strong>
                  <span className="block text-[11px] text-subtle">
                    {snapshot.recurringCount} pagos fijos
                  </span>
                </div>
              </div>

              {/* Compact collapsible 5-topic guide (0 AI quota) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink">
                  Cómo aprovechar Colibrí cada día (guía rápida)
                </p>
                <div className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                  {COLIBRI_GUIDE_TOPICS.map((topic) => {
                    const isOpen = openGuideTopic === topic.id;
                    return (
                      <div key={topic.id}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setOpenGuideTopic((prev) =>
                              prev === topic.id ? null : topic.id
                            )
                          }
                          className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-hover transition cursor-pointer"
                        >
                          <span className="text-xs font-semibold text-ink">
                            {topic.title}
                          </span>
                          <ChevronDown
                            size={15}
                            aria-hidden="true"
                            className={`text-muted shrink-0 transition-transform ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="border-t border-line bg-surface-soft/45 px-3.5 py-2.5 space-y-1.5 text-xs text-muted leading-relaxed">
                            {topic.body
                              .split("\n")
                              .slice(1)
                              .map((line, idx) => (
                                <p key={idx}>
                                  {line
                                    .replace(/^- /, "")
                                    .replace(/\*\*/g, "")
                                    .replace(/\*/g, "")}
                                </p>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky footer navigation */}
        <div className="shrink-0 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2">
          {step === "liquid" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 sm:min-h-10 px-2.5 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
              >
                Hacerlo después
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("card");
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                }}
                className={`${
                  liquidAccounts.length > 0 ? "btn-primary" : "btn-secondary"
                } min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <span>
                  {liquidAccounts.length > 0
                    ? "Siguiente: Tarjetas"
                    : "Saltar por ahora"}
                </span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : step === "card" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setStep("liquid");
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                }}
                className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Capital</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("obligations");
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                }}
                className={`${
                  creditCards.length > 0 ? "btn-primary" : "btn-secondary"
                } min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <span>
                  {creditCards.length > 0
                    ? "Siguiente: Fijos y deudas"
                    : "No tengo tarjetas"}
                </span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : step === "obligations" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setStep("card");
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                }}
                className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Tarjetas</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("guide");
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                }}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  {activeRecurring.length > 0 || activeDebts.length > 0
                    ? "Ver mi resumen"
                    : "No por ahora · Ver resumen"}
                </span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onComplete();
                    window.requestAnimationFrame(onOpenColibriFreeCapture);
                  }}
                  className="btn-secondary min-h-11 sm:min-h-10 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles size={14} className="text-primary-bright" aria-hidden="true" />
                  <span>Probar foto o voz IA (cortesía)</span>
                </button>
                {onStartScreenTour && (
                  <button
                    type="button"
                    onClick={() => {
                      onComplete();
                      window.requestAnimationFrame(onStartScreenTour);
                    }}
                    className="btn-secondary min-h-11 sm:min-h-10 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Compass size={14} className="text-primary-bright" aria-hidden="true" />
                    <span>Ver tour en pantalla (45s)</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onComplete}
                className="btn-primary min-h-11 sm:min-h-10 px-5 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Ir a mi panel</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
