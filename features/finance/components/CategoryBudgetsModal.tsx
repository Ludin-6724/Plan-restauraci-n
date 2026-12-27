"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { FinanceModalFrame } from "./FinanceModalFrame";
import {
  DEFAULT_FINANCE_CATEGORIES,
  formatMoney,
  type FinanceCategoryAggregate,
  type FinanceCategoryRow,
} from "../types";

export function CategoryBudgetsModal({
  baseCurrency,
  categories,
  expensesByCategory,
  saving,
  onSave,
  onClose,
}: {
  baseCurrency: string;
  categories: FinanceCategoryRow[];
  expensesByCategory: FinanceCategoryAggregate[];
  saving: boolean;
  onSave: (
    budgets: Array<{ slug: string; monthly_budget: number | null; name?: string }>
  ) => Promise<void>;
  onClose: () => void;
}) {
  const spentMap = new Map(expensesByCategory.map((e) => [e.slug, e.totalInBase]));
  const existingBySlug = new Map(categories.map((c) => [c.slug, c]));

  // Merge default expense categories with any custom expense categories
  const allExpenseCategories = (() => {
    const seen = new Set<string>();
    const list: Array<{ slug: string; name: string; initialBudget: number | null }> = [];
    for (const def of DEFAULT_FINANCE_CATEGORIES) {
      if (def.kind !== "expense") continue;
      seen.add(def.slug);
      const saved = existingBySlug.get(def.slug);
      list.push({
        slug: def.slug,
        name: saved?.name || def.name,
        initialBudget: saved?.monthly_budget ?? null,
      });
    }
    for (const custom of categories) {
      if (custom.kind !== "expense" || custom.is_archived || seen.has(custom.slug)) {
        continue;
      }
      seen.add(custom.slug);
      list.push({
        slug: custom.slug,
        name: custom.name,
        initialBudget: custom.monthly_budget,
      });
    }
    return list;
  })();

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const c of allExpenseCategories) {
      init[c.slug] = c.initialBudget && c.initialBudget > 0 ? String(c.initialBudget) : "";
    }
    return init;
  });
  const [error, setError] = useState<string | null>(null);

  const totalBudgeted = allExpenseCategories.reduce((sum, c) => {
    const n = Number(values[c.slug]);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const changed: Array<{ slug: string; monthly_budget: number | null; name: string }> = [];
    for (const c of allExpenseCategories) {
      const raw = (values[c.slug] ?? "").trim();
      const parsed = raw === "" ? null : Number(raw);
      if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
        setError(`Revisa el monto en «${c.name}».`);
        return;
      }
      const normalized = parsed && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
      if (normalized !== c.initialBudget) {
        changed.push({
          slug: c.slug,
          name: c.name,
          monthly_budget: normalized,
        });
      }
    }

    if (changed.length === 0) {
      onClose();
      return;
    }

    try {
      await onSave(changed);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron guardar los topes."
      );
    }
  };

  const formId = "finance-category-budgets-form";

  return (
    <FinanceModalFrame
      title="Topes mensuales por categoría"
      subtitle={`Define cuánto máximo quieres gastar al mes (${baseCurrency}). Te avisaremos al 80% y al superar el tope.`}
      onClose={onClose}
      stickyLayout
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted tabular-nums">
            Total presupuestado:{" "}
            <strong className="text-ink">
              {formatMoney(totalBudgeted, baseCurrency)}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-10 px-4 text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form={formId}
              disabled={saving}
              className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? "Guardando…" : "Guardar topes"}
            </button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 flex items-center gap-2 text-xs text-muted">
          <SlidersHorizontal size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
          <span>
            Deja vacío cualquier rubro que no quieras limitar. Puedes ajustarlos en cualquier momento.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            {error}
          </div>
        )}

        <div className="divide-y divide-line rounded-xl border border-line bg-surface-raised overflow-hidden">
          {allExpenseCategories.map((cat) => {
            const spentThisMonth = spentMap.get(cat.slug) ?? 0;
            return (
              <div
                key={cat.slug}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-ink truncate">
                    {cat.name}
                  </p>
                  <p className="text-[11px] text-subtle tabular-nums">
                    Gastado este mes: {formatMoney(spentThisMonth, baseCurrency)}
                  </p>
                </div>
                <div className="w-32 shrink-0">
                  <label className="sr-only" htmlFor={`budget-${cat.slug}`}>
                    Tope mensual para {cat.name}
                  </label>
                  <input
                    id={`budget-${cat.slug}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="1"
                    placeholder="Sin tope"
                    value={values[cat.slug] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [cat.slug]: e.target.value,
                      }))
                    }
                    className="input-field !py-1.5 text-xs text-right tabular-nums"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </form>
    </FinanceModalFrame>
  );
}
