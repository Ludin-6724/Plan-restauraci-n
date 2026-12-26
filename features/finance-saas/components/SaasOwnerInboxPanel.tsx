"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Landmark,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton, TextInput } from "@/components/ui/Glass";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import type {
  FinancePaymentProofWithCustomer,
  FinanceSubscription,
  SaasBankTransferDetails,
} from "../types";

export function SaasOwnerInboxPanel({
  liquidAccounts,
  onMutated,
  onToast,
}: {
  liquidAccounts: FinanceAccountWithCycle[];
  onMutated: () => void;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [proofs, setProofs] = useState<FinancePaymentProofWithCustomer[]>([]);
  const [subscribers, setSubscribers] = useState<FinanceSubscription[]>([]);
  const [bankDetails, setBankDetails] = useState<SaasBankTransferDetails | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<string>(
    liquidAccounts[0]?.id ?? ""
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Collapsible bank transfer config
  const [configOpen, setConfigOpen] = useState(false);
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState("Monetaria");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [founderPrice, setFounderPrice] = useState("49");
  const [savingBank, setSavingBank] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/saas/admin/proofs", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as {
        proofs?: FinancePaymentProofWithCustomer[];
        subscribers?: FinanceSubscription[];
        bankDetails?: SaasBankTransferDetails;
      };
      setProofs(body.proofs ?? []);
      setSubscribers(body.subscribers ?? []);
      if (body.bankDetails) {
        setBankDetails(body.bankDetails);
        setBankName(body.bankDetails.bankName);
        setAccountType(body.bankDetails.accountType || "Monetaria");
        setAccountNumber(body.bankDetails.accountNumber);
        setAccountHolder(body.bankDetails.accountHolder);
        setFounderPrice(String(body.bankDetails.founderPriceGtq || 49));
      }
      setError(null);
    } catch {
      setError("No se pudo cargar la bandeja SaaS.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await loadDashboard();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDashboard]);

  const handleReview = async (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject"
  ) => {
    setBusyId(proof.id);
    setError(null);
    try {
      const res = await fetch(`/api/saas/admin/proofs/${proof.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          toAccountId:
            decision === "approve"
              ? targetAccountId || liquidAccounts[0]?.id || null
              : null,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo procesar la revisión.");
      }
      onToast(
        decision === "approve"
          ? `Pago confirmado (${proof.customer_name} · Q${proof.amount_gtq.toFixed(2)}). Plan activado 30 días e ingreso registrado.`
          : `Comprobante de ${proof.customer_name} rechazado.`
      );
      await loadDashboard();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error revisando comprobante.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    setError(null);
    try {
      const res = await fetch("/api/saas/admin/proofs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankName: bankName.trim(),
          accountType: accountType.trim() || "Monetaria",
          accountNumber: accountNumber.trim(),
          accountHolder: accountHolder.trim(),
          founderPriceGtq: Math.max(1, Number(founderPrice) || 49),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        bankDetails?: SaasBankTransferDetails;
        error?: string;
      } | null;
      if (!res.ok || !body?.bankDetails) {
        throw new Error(body?.error || "No se pudieron guardar los datos bancarios.");
      }
      setBankDetails(body.bankDetails);
      setConfigOpen(false);
      onToast("Datos bancarios para cobros SaaS guardados.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando datos.");
    } finally {
      setSavingBank(false);
    }
  };

  const pendingProofs = proofs.filter((p) => p.status === "pending");
  const activeCount = subscribers.filter((s) => s.status === "active").length;
  const trialCount = subscribers.filter(
    (s) => s.status === "trialing" || s.status === "pending_verification"
  ).length;

  if (loading) return null;

  return (
    <GlassCard className="border-primary/40 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <ShieldCheck size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
            Bandeja SaaS · Colibrí Finanzas
            {pendingProofs.length > 0 && (
              <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning tabular-nums">
                {pendingProofs.length} por confirmar
              </span>
            )}
          </h3>
          <p className="text-xs text-subtle tabular-nums flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <Users size={11} aria-hidden="true" />
              {subscribers.length} registrados
            </span>
            <span>· {activeCount} activos</span>
            <span>· {trialCount} en prueba</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setConfigOpen((v) => !v)}
          aria-expanded={configOpen}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-2.5 py-1 text-xs font-medium text-ink hover:border-primary/50 transition cursor-pointer"
        >
          <Landmark size={13} className="text-primary-bright" aria-hidden="true" />
          <span>{bankDetails?.isConfigured ? "Cuenta de cobro" : "Configurar banco"}</span>
          <ChevronDown
            size={13}
            className={`transition-transform ${configOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {/* Owner bank transfer details form */}
      {configOpen && (
        <form
          onSubmit={(e) => void handleSaveBank(e)}
          className="rounded-xl border border-line bg-surface-soft/55 p-3 space-y-2.5"
        >
          <p className="text-xs font-semibold text-ink">
            Cuenta bancaria visible para clientes que paguen por transferencia
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TextInput
              label="Banco"
              value={bankName}
              onChange={setBankName}
              placeholder="Ej. Banco Industrial…"
            />
            <TextInput
              label="Tipo de cuenta"
              value={accountType}
              onChange={setAccountType}
              placeholder="Monetaria o Ahorro…"
            />
            <TextInput
              label="Número de cuenta"
              value={accountNumber}
              onChange={setAccountNumber}
              placeholder="Ej. 000-000000-0…"
            />
            <TextInput
              label="Titular"
              value={accountHolder}
              onChange={setAccountHolder}
              placeholder="Nombre completo del titular…"
            />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-36">
              <TextInput
                label="Precio fundador (Q)"
                type="number"
                value={founderPrice}
                onChange={setFounderPrice}
              />
            </div>
            <PrimaryButton type="submit" disabled={savingBank}>
              {savingBank ? "Guardando…" : "Guardar cuenta"}
            </PrimaryButton>
          </div>
        </form>
      )}

      {/* Pending proofs waiting for owner confirmation */}
      {pendingProofs.length === 0 ? (
        <p className="text-xs text-subtle">
          Sin comprobantes de transferencia pendientes por confirmar. Cuando un cliente suba su
          boleta, aparecerá aquí y te llegará un aviso Push.
        </p>
      ) : (
        <div className="space-y-2.5">
          {liquidAccounts.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Acreditar pagos confirmados en:</span>
              <select
                value={targetAccountId || liquidAccounts[0]?.id || ""}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className="input-field !w-auto min-h-9 !py-1 text-xs"
              >
                {liquidAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {formatAccountDisplayName(acc)} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
          )}

          <ul className="space-y-2">
            {pendingProofs.map((proof) => {
              const busy = busyId === proof.id;
              return (
                <li
                  key={proof.id}
                  className="rounded-xl border border-warning-line/70 bg-warning-soft/25 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-ink truncate">
                        {proof.customer_name}{" "}
                        <span className="text-xs font-normal text-muted">
                          ({proof.customer_email})
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {proof.bank_name} · Boleta{" "}
                        <strong className="font-mono text-ink">
                          #{proof.reference_number}
                        </strong>
                        {proof.transfer_date ? ` · ${proof.transfer_date}` : ""}
                      </p>
                      {proof.ocr_summary && (
                        <p className="text-[11px] text-subtle">{proof.ocr_summary}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-bold text-success tabular-nums">
                        {formatMoney(proof.amount_gtq, "GTQ")}
                      </p>
                      <span className="text-[10px] text-subtle">
                        OCR: {proof.ocr_confidence}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-line">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(proof, "reject")}
                      className="inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-xl border border-danger-line bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                    >
                      <X size={13} aria-hidden="true" />
                      Rechazar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview(proof, "approve")}
                      className="btn-primary min-h-10 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check size={13} aria-hidden="true" />
                      {busy ? "Confirmando…" : "Confirmar pago (30 días)"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </GlassCard>
  );
}
