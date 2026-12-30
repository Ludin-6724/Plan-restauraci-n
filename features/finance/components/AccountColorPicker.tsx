"use client";

import { Check } from "lucide-react";
import {
  ACCOUNT_COLOR_PRESETS,
  type AccountColorKey,
} from "../utils/account-colors";

export function AccountColorPicker({
  value,
  autoColorKey,
  disabled = false,
  compact = false,
  onChange,
}: {
  /** Empty string "" represents automatic inference by institution/type. */
  value: AccountColorKey | "";
  autoColorKey?: AccountColorKey;
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: AccountColorKey | "") => void;
}) {
  return (
    <div
      role="group"
      aria-label="Color de la cuenta o tarjeta"
      className="flex flex-wrap items-center gap-1.5"
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value === ""}
        onClick={() => onChange("")}
        title="Color automático según banco o tipo"
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${
          compact ? "min-h-9 sm:min-h-8" : "min-h-10 sm:min-h-8"
        } ${
          value === ""
            ? "border-primary bg-primary text-on-primary"
            : "border-line bg-surface-soft text-muted hover:border-line-strong hover:text-ink"
        }`}
      >
        {autoColorKey && (
          <span
            data-account-color={autoColorKey}
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full acct-dot shrink-0"
          />
        )}
        <span>Auto</span>
      </button>

      {ACCOUNT_COLOR_PRESETS.map((preset) => {
        const selected = value === preset.key;
        return (
          <button
            key={preset.key}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            aria-label={`${preset.label} (${preset.hint})`}
            title={`${preset.label} · ${preset.hint}`}
            data-account-color={preset.key}
            onClick={() => onChange(preset.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl border transition cursor-pointer disabled:opacity-60 ${
              compact
                ? "min-h-9 px-2 text-[11px]"
                : "min-h-10 sm:min-h-8 px-2.5 text-[11px]"
            } ${
              selected
                ? "acct-chip border-line-strong font-semibold text-ink ring-1 ring-primary/35"
                : "border-line bg-surface-raised font-medium text-muted hover:border-line-strong hover:text-ink"
            }`}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full acct-dot text-on-solid"
            >
              {selected && <Check size={9} strokeWidth={3} />}
            </span>
            <span>{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}
