"use client";

import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { formatMoney } from "../types";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";

const PRIMARY_CURRENCIES = [
  { code: "GTQ", label: "Q GTQ" },
  { code: "USD", label: "$ USD" },
] as const;

const EXTRA_CURRENCIES = ["MXN", "EUR"] as const;

export interface CurrencyToggleProps {
  value: string;
  onChange: (nextCurrency: string) => void;
  amount?: number | null;
  baseCurrency: string;
  fxRates: Record<string, number>;
  /**
   * When editing an existing record, tracks the original stored currency so
   * flipping currencies offers an optional 1-click FX amount conversion chip.
   */
  originalCurrency?: string | null;
  onConvertAmount?: (convertedAmount: number) => void;
  label?: string;
}

/**
 * Tactile 1-tap GTQ / USD segmented currency control with live FX equivalent
 * preview and optional numeric FX conversion when editing existing entries.
 */
export function CurrencyToggle({
  value,
  onChange,
  amount,
  baseCurrency,
  fxRates,
  originalCurrency,
  onConvertAmount,
  label = "Moneda",
}: CurrencyToggleProps) {
  const [conversionSourceCur, setConversionSourceCur] = useState<string | null>(
    originalCurrency ?? null
  );

  const isExtra = EXTRA_CURRENCIES.includes(
    value as (typeof EXTRA_CURRENCIES)[number]
  );
  const numericAmount =
    amount !== null && amount !== undefined && Number.isFinite(amount) && amount > 0
      ? amount
      : null;

  const previewTarget =
    value !== baseCurrency ? baseCurrency : value === "GTQ" ? "USD" : "GTQ";
  const previewAmount =
    numericAmount !== null
      ? convertAmountBetweenCurrencies(
          numericAmount,
          value,
          previewTarget,
          baseCurrency,
          fxRates
        )
      : null;

  const canOfferConvert =
    Boolean(onConvertAmount) &&
    Boolean(conversionSourceCur) &&
    conversionSourceCur !== value &&
    numericAmount !== null;

  const convertedCandidate = canOfferConvert
    ? convertAmountBetweenCurrencies(
        numericAmount!,
        conversionSourceCur!,
        value,
        baseCurrency,
        fxRates
      )
    : null;

  return (
    <div className="space-y-1.5">
      {label && <span className="block text-xs font-medium text-muted">{label}</span>}

      <div
        role="group"
        aria-label={label || "Moneda"}
        className="flex items-center gap-1 rounded-xl border border-line bg-surface-soft p-1"
      >
        {PRIMARY_CURRENCIES.map((cur) => {
          const active = value === cur.code;
          return (
            <button
              key={cur.code}
              type="button"
              onClick={() => onChange(cur.code)}
              aria-pressed={active}
              className={`min-h-11 sm:min-h-9 flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition cursor-pointer ${
                active
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              {cur.label}
            </button>
          );
        })}

        <select
          aria-label="Otras monedas"
          value={isExtra ? value : ""}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          className={`min-h-11 sm:min-h-9 rounded-lg px-2 py-1.5 text-[11px] font-semibold bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
            isExtra ? "bg-primary text-on-primary" : "text-subtle hover:text-ink"
          }`}
        >
          <option value="" disabled>
            Más
          </option>
          {EXTRA_CURRENCIES.map((c) => (
            <option key={c} value={c} className="text-ink bg-surface-raised">
              {c}
            </option>
          ))}
        </select>
      </div>

      {previewAmount !== null && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-subtle tabular-nums">
          <span>
            ≈ <strong className="text-ink">{formatMoney(previewAmount, previewTarget)}</strong>
            <span className="ml-1 opacity-80">
              (1 USD = {fxRates.USD ?? 7.75} {baseCurrency})
            </span>
          </span>

          {canOfferConvert && convertedCandidate !== null && convertedCandidate > 0 && (
            <button
              type="button"
              onClick={() => {
                onConvertAmount?.(convertedCandidate);
                setConversionSourceCur(value);
              }}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-primary/40 bg-primary/12 px-2.5 py-1 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
            >
              <ArrowLeftRight size={10} aria-hidden="true" />
              Convertir a {formatMoney(convertedCandidate, value)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
