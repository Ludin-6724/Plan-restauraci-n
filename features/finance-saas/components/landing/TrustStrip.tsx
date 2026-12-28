"use client";

import { ArrowLeftRight, Building2, CreditCard, Lock } from "lucide-react";
import { COLIBRI_TRUST_STRIP_ITEMS } from "../../utils/landing-content";

const STRIP_ICONS = [Building2, ArrowLeftRight, Lock, CreditCard] as const;

export function TrustStrip() {
  return (
    <section
      aria-label="Compatibilidad y respaldo en Guatemala"
      className="border-t border-b border-line bg-surface-1/75 py-3.5 px-4 sm:px-6 rounded-2xl"
    >
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        {COLIBRI_TRUST_STRIP_ITEMS.map((item, idx) => {
          const Icon = STRIP_ICONS[idx] ?? Lock;
          return (
            <li
              key={item.label}
              className="flex items-center gap-2.5 text-muted"
            >
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                  item.highlight
                    ? "colibri-iris-pill text-iris-emerald"
                    : "border-line bg-surface text-ink"
                }`}
              >
                <Icon size={13} aria-hidden="true" />
              </span>
              <span className="font-medium text-ink leading-snug">
                {item.label}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
