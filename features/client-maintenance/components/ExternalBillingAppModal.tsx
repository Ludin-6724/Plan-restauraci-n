"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  CLIENT_MAINTENANCE_CURRENCIES,
  DEFAULT_MAINTENANCE_AMOUNT,
  DEFAULT_MAINTENANCE_CURRENCY,
  DEFAULT_MAINTENANCE_INTERVAL_DAYS,
  DEFAULT_SAAS_TRIAL_DAYS,
  type ClientMaintenanceCurrency,
  type ExternalBillingApp,
} from "../types";
import { normalizeAppSlug } from "../utils/maintenance-rules";

interface ExternalBillingAppModalProps {
  app?: ExternalBillingApp | null;
  onClose: () => void;
  onSaved: (result: { app: ExternalBillingApp; plainApiKey?: string }) => void;
}

export function ExternalBillingAppModal({
  app,
  onClose,
  onSaved,
}: ExternalBillingAppModalProps) {
  const isEdit = Boolean(app);
  const [displayName, setDisplayName] = useState(app?.display_name ?? "");
  const [slug, setSlug] = useState(app?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(app));
  const [defaultAmount, setDefaultAmount] = useState(
    String(app?.default_amount ?? DEFAULT_MAINTENANCE_AMOUNT)
  );
  const [intervalDays, setIntervalDays] = useState(
    String(app?.default_interval_days ?? DEFAULT_MAINTENANCE_INTERVAL_DAYS)
  );
  const [currency, setCurrency] = useState<ClientMaintenanceCurrency>(
    app?.default_currency ?? DEFAULT_MAINTENANCE_CURRENCY
  );
  const [trialDays, setTrialDays] = useState(
    String(app?.trial_days ?? DEFAULT_SAAS_TRIAL_DAYS)
  );
  const [allowedOrigin, setAllowedOrigin] = useState(
    app?.allowed_return_origin ?? ""
  );
  const [isInvoiced, setIsInvoiced] = useState(app?.is_invoiced ?? true);
  const [active, setActive] = useState(app?.active ?? true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(defaultAmount);
    const parsedDays = Number(intervalDays);
    const parsedTrial = Number(trialDays);

    if (displayName.trim().length < 2) {
      setError("Ingresa el nombre de la app SaaS.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("El monto debe ser mayor a 0.");
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 7 || parsedDays > 365) {
      setError("El ciclo debe estar entre 7 y 365 días.");
      return;
    }
    if (!Number.isInteger(parsedTrial) || parsedTrial < 0 || parsedTrial > 60) {
      setError("Los días de prueba deben estar entre 0 y 60.");
      return;
    }
    if (!allowedOrigin.trim()) {
      setError("Ingresa el origen HTTPS de producción de la app SaaS.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        display_name: displayName.trim(),
        ...(isEdit ? { active } : { slug: slug.trim() || undefined }),
        default_amount: Math.round(parsedAmount * 100) / 100,
        default_interval_days: parsedDays,
        default_currency: currency,
        trial_days: parsedTrial,
        is_invoiced: isInvoiced,
        allowed_return_origin: allowedOrigin.trim(),
      };

      const res = await fetch(
        isEdit ? `/api/maintenance/apps/${app!.id}` : "/api/maintenance/apps",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const body = (await res.json().catch(() => null)) as {
        app?: ExternalBillingApp;
        plain_api_key?: string;
        error?: string;
      } | null;

      if (!res.ok || !body?.app) {
        throw new Error(
          body?.error || "No se pudo guardar la app SaaS conectada."
        );
      }

      onSaved({ app: body.app, plainApiKey: body.plain_api_key });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando la app.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FinanceModalFrame
      title={isEdit ? "Editar App SaaS conectada" : "Conectar App SaaS"}
      subtitle={
        isEdit
          ? `${app!.display_name} (${app!.slug})`
          : "Genera una única llave (bapp_...) para que todos los clientes/tenants de tu app SaaS paguen vía Bosque."
      }
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-10 rounded-xl border border-line bg-surface-soft px-4 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="external-billing-app-form"
            disabled={saving}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save size={14} aria-hidden="true" />
            {saving
              ? "Guardando..."
              : isEdit
                ? "Guardar cambios"
                : "Conectar App"}
          </button>
        </div>
      }
    >
      <form
        id="external-billing-app-form"
        onSubmit={handleSubmit}
        className="space-y-3.5 text-xs"
      >
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-danger-text"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Nombre de la app *
            </span>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => {
                const next = e.target.value;
                setDisplayName(next);
                if (!slugTouched) setSlug(normalizeAppSlug(next));
              }}
              placeholder="Ej. Granja La Bendición"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Slug identificador
            </span>
            <input
              type="text"
              disabled={isEdit}
              maxLength={63}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="granja-la-bendicion"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none disabled:opacity-60"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Monto *</span>
            <input
              type="number"
              required
              step="0.01"
              min="1"
              value={defaultAmount}
              onChange={(e) => setDefaultAmount(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) =>
                setCurrency(e.target.value as ClientMaintenanceCurrency)
              }
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            >
              {CLIENT_MAINTENANCE_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Ciclo (días) *
            </span>
            <input
              type="number"
              required
              min="7"
              max="365"
              value={intervalDays}
              onChange={(e) => setIntervalDays(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Prueba (días)
            </span>
            <input
              type="number"
              required
              min="0"
              max="60"
              value={trialDays}
              onChange={(e) => setTrialDays(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-muted">
            Origen HTTPS de producción de la app SaaS *
          </span>
          <input
            type="url"
            required
            maxLength={255}
            value={allowedOrigin}
            onChange={(e) => setAllowedOrigin(e.target.value)}
            placeholder="https://granja-la-bendicion.vercel.app"
            className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
          />
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isInvoiced}
            onChange={(e) => setIsInvoiced(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          <span className="text-xs text-ink">
            Marcar cobros como facturados para declaración SAT
          </span>
        </label>

        {isEdit && (
          <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-line"
            />
            <span className="text-xs text-ink">
              App activa (si se desactiva, su llave API deja de autenticar)
            </span>
          </label>
        )}
      </form>
    </FinanceModalFrame>
  );
}
