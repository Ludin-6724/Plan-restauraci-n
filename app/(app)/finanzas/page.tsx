import { Suspense } from "react";
import { headers } from "next/headers";
import { LazyFinanceWorkspace } from "@/features/finance/components/LazyFinanceWorkspace";
import { ColibriFinanceLoginScreen } from "@/features/finance-saas/components/ColibriFinanceLoginScreen";
import { getSaasBankTransferDetails } from "@/features/finance-saas/services/saas-service";
import { COLIBRI_FEATURE_SHOWCASE } from "@/features/finance-saas/utils/feature-showcase";
import { COLIBRI_LANDING_FAQ_ITEMS } from "@/features/finance-saas/utils/landing-content";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import { getServerAuthenticatedUser } from "@/lib/supabase/server-auth-fast";

function mapAuthErrorHint(code?: string): string | null {
  if (code === "forbidden") return "No se pudo completar el acceso. Intenta de nuevo.";
  if (code === "auth") return "No se pudo iniciar sesión. Intenta de nuevo.";
  if (code === "config") return "La app aún no tiene autenticación configurada.";
  return null;
}

export default async function FinanzasPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const isFinHost = isFinanceHost(host);

  if (isFinHost) {
    const serverUser = await getServerAuthenticatedUser();
    if (!serverUser) {
      const [resolvedParams, bank] = await Promise.all([
        searchParams ? searchParams : Promise.resolve(undefined),
        getSaasBankTransferDetails(),
      ]);
      const errorHint = mapAuthErrorHint(resolvedParams?.error);
      const financeOrigin = resolveFinanceOrigin();
      const landingPricing = {
        transferGtq: bank.founderPriceGtq,
        cardGtq: bank.cardPriceGtq ?? bank.founderPriceGtq,
        cardEnabled: bank.cardCheckoutEnabled ?? true,
      };

      const structuredData = {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "SoftwareApplication",
            name: "Colibrí Finanzas",
            applicationCategory: "FinanceApplication",
            operatingSystem: "Web, iOS, Android",
            inLanguage: "es-GT",
            url: financeOrigin,
            description:
              "Tus finanzas personales bimoneda (Q y US$) con foto o voz: fotografía tickets, dicta gastos recurrentes, registra abonos a deudas, controla inversiones e informes y calcula tu liquidez real a 30 días.",
            featureList: COLIBRI_FEATURE_SHOWCASE.map(
              (item) => `${item.title}: ${item.outcome}`
            ),
            offers: {
              "@type": "Offer",
              price: String(landingPricing.transferGtq),
              priceCurrency: "GTQ",
              availability: "https://schema.org/InStock",
            },
          },
          {
            "@type": "FAQPage",
            mainEntity: COLIBRI_LANDING_FAQ_ITEMS.map((item) => ({
              "@type": "Question",
              name: item.q,
              acceptedAnswer: {
                "@type": "Answer",
                text: item.a,
              },
            })),
          },
        ],
      };

      return (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
          />
          <ColibriFinanceLoginScreen
            errorHint={errorHint}
            pricing={landingPricing}
          />
        </>
      );
    }
  }

  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          aria-label="Cargando Colibrí Finanzas"
          className="space-y-4 pb-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="h-9 w-40 rounded-xl bg-surface-soft animate-pulse" />
            <div className="h-9 w-24 rounded-xl bg-surface-soft animate-pulse" />
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="h-28 rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
              <div className="h-3 w-24 rounded bg-surface-soft animate-pulse" />
              <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
            </div>
            <div className="h-28 rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
              <div className="h-3 w-28 rounded bg-surface-soft animate-pulse" />
              <div className="h-8 w-32 rounded-lg bg-surface-soft animate-pulse" />
            </div>
          </div>
          <div className="h-52 rounded-2xl border border-line bg-surface-raised animate-pulse" />
        </div>
      }
    >
      <LazyFinanceWorkspace />
    </Suspense>
  );
}
