"use client";

import dynamic from "next/dynamic";
import {
  startTransition,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { ColibriLogo } from "@/components/ui/ColibriLogo";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  Compass,
  HelpCircle,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Repeat,
  Wallet,
  WifiOff,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { AiAgentShellLauncher } from "@/features/ai-agent/components/ai-agent-shell-launcher";
import {
  getCachedLatestFinanceOverview,
  openColibriForFinance,
  subscribeLatestFinanceOverview,
  type GuidedOnboardingStep,
} from "@/features/finance/hooks/use-finance-overview";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  DESKTOP_SIDEBAR_GROUPS,
  dispatchFinanceShellAction,
  getDestinationById,
  isPatrimonioTab,
  resolveFinanceTabParam,
  type FinanceTabId,
} from "../navigation";
import type { SaasSessionPayload } from "../types";
import {
  COLIBRI_FEATURE_SHOWCASE,
  type FeatureShowcaseId,
} from "../utils/feature-showcase";
import {
  COLIBRI_OPEN_HELP_CENTER_EVENT,
  COLIBRI_OPEN_SETUP_WIZARD_EVENT,
  COLIBRI_OPEN_WELCOME_TOUR_EVENT,
  CURRENT_WELCOME_TOUR_VERSION,
  openColibriHelpCenter,
  openColibriWelcomeTour,
  readLocalTourCompleted,
  subscribeWelcomeTourStorage,
  writeLocalTourCompleted,
  type WelcomeTourPhase,
} from "../utils/tour-storage";
import { shouldAutoStartTour } from "../utils/welcome-tour-steps";
import { ColibriAccountSheet } from "./ColibriAccountSheet";
import { ColibriMark } from "./ColibriMark";
import { FinanceNotificationBell } from "./FinanceNotificationBell";
import {
  InstallFinanceAppButton,
  useFinanceInstallGuidance,
} from "./InstallFinanceAppButton";
import { InstallFinanceAppModal } from "./InstallFinanceAppModal";
import { PushOnboardingBanner } from "@/features/notifications/components/PushOnboardingBanner";
import { updateFinanceUrlShallow } from "../utils/shallow-finance-url";

const LazyColibriWelcomeTour = dynamic(
  () => import("./tour/ColibriWelcomeTour").then((m) => m.ColibriWelcomeTour),
  { ssr: false }
);

const LazyColibriHelpCenterSheet = dynamic(
  () =>
    import("./ColibriHelpCenterSheet").then((m) => m.ColibriHelpCenterSheet),
  { ssr: false }
);

const LazyColibriSetupWizardModal = dynamic(
  () =>
    import("./setup/ColibriSetupWizardModal").then(
      (m) => m.ColibriSetupWizardModal
    ),
  { ssr: false }
);

const LazyColibriQuickCaptureSheet = dynamic(
  () =>
    import("./ColibriQuickCaptureSheet").then(
      (m) => m.ColibriQuickCaptureSheet
    ),
  { ssr: false }
);

export const COLIBRI_OPEN_QUICK_CAPTURE_EVENT = "colibri:open-quick-capture";

const SIDEBAR_STORAGE_KEY = "colibri-finanzas-sidebar-open";
const sidebarListeners = new Set<() => void>();

function subscribeSidebar(cb: () => void) {
  sidebarListeners.add(cb);
  return () => {
    sidebarListeners.delete(cb);
  };
}

function getSidebarOpenClient(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function getSidebarOpenServer(): boolean {
  return true;
}

function writeSidebarOpen(next: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
  } catch {
    /* ignore */
  }
  sidebarListeners.forEach((cb) => cb());
}

function subscribeOnline(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

const getOnlineClient = () =>
  typeof navigator !== "undefined" ? navigator.onLine : true;
const getOnlineServer = () => true;

function subscribeIsDesktop(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getIsDesktopClient = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(min-width: 1024px)").matches;
const getIsDesktopServer = () => true;

export function ColibriSaasShell({
  session,
  onOpenPlanModal,
  onOpenPaymentModal,
  children,
}: {
  session: SaasSessionPayload;
  onOpenPlanModal: () => void;
  onOpenPaymentModal: () => void;
  children: React.ReactNode;
}) {
  const { user } = useData();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineClient,
    getOnlineServer
  );
  const installGuidance = useFinanceInstallGuidance();

  const sidebarOpen = useSyncExternalStore(
    subscribeSidebar,
    getSidebarOpenClient,
    getSidebarOpenServer
  );
  const isDesktop = useSyncExternalStore(
    subscribeIsDesktop,
    getIsDesktopClient,
    getIsDesktopServer
  );

  useEffect(() => {
    document.documentElement.dataset.colibriSidebar = sidebarOpen
      ? "open"
      : "closed";
    return () => {
      delete document.documentElement.dataset.colibriSidebar;
    };
  }, [sidebarOpen]);

  const cachedOverview = useSyncExternalStore(
    subscribeLatestFinanceOverview,
    () => getCachedLatestFinanceOverview(user?.id),
    () => null
  );
  const localTourCompleted = useSyncExternalStore(
    subscribeWelcomeTourStorage,
    () => readLocalTourCompleted(user?.id),
    () => false
  );

  const [accountOpen, setAccountOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [helpCenterState, setHelpCenterState] = useState<{
    open: boolean;
    initialVideoId: FeatureShowcaseId | null;
  }>({ open: false, initialVideoId: null });
  const [setupWizardState, setSetupWizardState] = useState<{
    open: boolean;
    startStep: GuidedOnboardingStep;
  }>({ open: false, startStep: "liquid" });
  const [manualTourLaunch, setManualTourLaunch] = useState<{
    phase: WelcomeTourPhase;
    nonce: number;
  } | null>(null);
  const [lastPatrimonioTab, setLastPatrimonioTab] = useState<FinanceTabId>("tarjetas");
  const [pendingTab, setPendingTab] = useState<{
    from: FinanceTabId;
    to: FinanceTabId;
  } | null>(null);

  useEffect(() => {
    const onOpenHelp = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{ initialVideoId?: FeatureShowcaseId | null }>
      ).detail;
      setHelpCenterState({
        open: true,
        initialVideoId: detail?.initialVideoId ?? null,
      });
    };
    const onOpenTour = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{ startPhase?: WelcomeTourPhase }>
      ).detail;
      setManualTourLaunch((prev) => ({
        phase: detail?.startPhase ?? "story",
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    };
    const onOpenSetupWizard = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{ startStep?: GuidedOnboardingStep }>
      ).detail;
      setSetupWizardState({
        open: true,
        startStep: detail?.startStep ?? "liquid",
      });
    };
    const onOpenQuickCapture = () => {
      setQuickCaptureOpen(true);
    };
    const onQuickKeyDown = (evt: KeyboardEvent) => {
      if (evt.metaKey || evt.ctrlKey || evt.altKey || evt.shiftKey) return;
      if (evt.key.toLowerCase() !== "q") return;
      const target = evt.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable ||
        document.querySelector("dialog[open]")
      ) {
        return;
      }
      evt.preventDefault();
      setQuickCaptureOpen(true);
    };
    window.addEventListener(COLIBRI_OPEN_HELP_CENTER_EVENT, onOpenHelp);
    window.addEventListener(COLIBRI_OPEN_WELCOME_TOUR_EVENT, onOpenTour);
    window.addEventListener(COLIBRI_OPEN_SETUP_WIZARD_EVENT, onOpenSetupWizard);
    window.addEventListener(COLIBRI_OPEN_QUICK_CAPTURE_EVENT, onOpenQuickCapture);
    window.addEventListener("keydown", onQuickKeyDown);
    return () => {
      window.removeEventListener(COLIBRI_OPEN_HELP_CENTER_EVENT, onOpenHelp);
      window.removeEventListener(COLIBRI_OPEN_WELCOME_TOUR_EVENT, onOpenTour);
      window.removeEventListener(
        COLIBRI_OPEN_SETUP_WIZARD_EVENT,
        onOpenSetupWizard
      );
      window.removeEventListener(
        COLIBRI_OPEN_QUICK_CAPTURE_EVENT,
        onOpenQuickCapture
      );
      window.removeEventListener("keydown", onQuickKeyDown);
    };
  }, []);

  const handleCompleteSetupWizard = useCallback(() => {
    setSetupWizardState((prev) => ({ ...prev, open: false }));
    const uid = user?.id;
    if (!uid) return;
    writeLocalTourCompleted(uid, null, CURRENT_WELCOME_TOUR_VERSION);
    void fetch("/api/finance/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        onboarding_tour_version: CURRENT_WELCOME_TOUR_VERSION,
        onboarding_tour_completed_at: new Date().toISOString(),
      }),
    }).catch(() => {});
  }, [user]);

  const shouldMountTour =
    Boolean(manualTourLaunch) ||
    (!session.isOwner &&
      Boolean(cachedOverview) &&
      shouldAutoStartTour({
        userId: user?.id,
        serverCompletedVersion:
          cachedOverview?.preferences?.onboarding_tour_version,
        localCompleted: localTourCompleted,
        isEmptyWorkspace:
          (cachedOverview?.accounts.length ?? 0) === 0 &&
          (cachedOverview?.transactions?.length ?? 0) === 0 &&
          (cachedOverview?.debts.length ?? 0) === 0,
      }));

  const isFinanceRoute = pathname === "/finanzas" || pathname?.startsWith("/finanzas/");

  const urlActiveTab: FinanceTabId = resolveFinanceTabParam(
    searchParams.get("tab"),
    searchParams.get("subtab"),
    searchParams.get("scanCard")
  );
  const activeTab: FinanceTabId =
    pendingTab && pendingTab.from === urlActiveTab ? pendingTab.to : urlActiveTab;

  useEffect(() => {
    if (!isFinanceRoute) {
      router.replace("/finanzas");
    }
  }, [isFinanceRoute, router]);

  const navigateTab = useCallback(
    (nextTab: FinanceTabId) => {
      if (isPatrimonioTab(nextTab)) {
        setLastPatrimonioTab(nextTab);
      }
      setMobileMenuOpen(false);
      setPendingTab(
        nextTab === urlActiveTab ? null : { from: urlActiveTab, to: nextTab }
      );

      if (isFinanceRoute) {
        startTransition(() => {
          updateFinanceUrlShallow((params) => {
            if (nextTab === "resumen") {
              params.delete("tab");
            } else {
              params.set("tab", nextTab);
            }
            params.delete("subtab");
            params.delete("scanCard");
          }, "push");
        });
        return;
      }

      const currentQs =
        typeof window !== "undefined" ? window.location.search : "";
      const params = new URLSearchParams(currentQs);
      if (nextTab === "resumen") {
        params.delete("tab");
      } else {
        params.set("tab", nextTab);
      }
      params.delete("subtab");
      params.delete("scanCard");
      const qs = params.toString();
      router.push(qs ? `/finanzas?${qs}` : "/finanzas", { scroll: false });
    },
    [isFinanceRoute, router, urlActiveTab]
  );

  // Keep onOpenPaymentModal available for caller API compatibility
  void onOpenPaymentModal;

  const activeDestination = getDestinationById(activeTab);
  const effectivePatrimonioTarget = isPatrimonioTab(activeTab)
    ? activeTab
    : lastPatrimonioTab;
  const access = session.access;
  const quota = session.quota;

  const statusMeta = (() => {
    if (session.isOwner) {
      return {
        short: "Propietario",
        tone: "border-success-line bg-success-soft text-success",
        needsAction: false,
      };
    }
    if (!access || access.effectiveTier === "trial") {
      return {
        short: `Prueba · ${access?.daysRemaining ?? 0}d`,
        tone: "border-line bg-surface-soft text-ink",
        needsAction: true,
      };
    }
    if (access.effectiveTier === "paid") {
      return {
        short: `Fundador · ${access.daysRemaining}d`,
        tone: "border-success-line bg-success-soft text-success",
        needsAction: false,
      };
    }
    if (access.effectiveTier === "provisional") {
      return {
        short: `Revisión · ${access.hoursRemaining}h`,
        tone: "border-warning-line bg-warning-soft text-warning",
        needsAction: false,
      };
    }
    return {
      short: "Plan vencido",
      tone: "border-danger-line bg-danger-soft text-danger-text",
      needsAction: true,
    };
  })();

  const userInitials = (session.userName || session.userEmail || "C")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:rounded-xl focus:border focus:border-primary focus:bg-surface-raised focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      {/* DESKTOP PERSISTENT LEFT SIDEBAR (224px, collapsible) */}
      {!sidebarOpen && (
        <button
          type="button"
          onClick={() => writeSidebarOpen(true)}
          aria-label="Mostrar menú lateral"
          title="Mostrar menú lateral"
          className="hidden lg:inline-flex fixed top-3 left-3 z-50 min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink shadow-sm hover:border-line-strong transition cursor-pointer"
        >
          <PanelLeftOpen size={16} aria-hidden="true" />
          <span>Menú</span>
        </button>
      )}

      <aside
        aria-label="Navegación principal de Colibrí Finanzas"
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen || undefined}
        className={`desktop-sidebar hidden lg:flex fixed left-0 top-0 bottom-0 w-56 z-40 flex-col border-r border-line motion-safe:transition-transform motion-safe:duration-200 ease-out ${
          sidebarOpen ? "translate-x-0 visible" : "-translate-x-full invisible"
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-3.5 border-b border-line flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigateTab("resumen")}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ColibriLogo variant="tile" size={32} />
            <span className="text-sm font-semibold tracking-tight text-ink truncate">
              Colibrí Finanzas
            </span>
          </button>
          <button
            type="button"
            onClick={() => writeSidebarOpen(false)}
            aria-label="Ocultar menú lateral"
            title="Ocultar menú lateral"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <PanelLeftClose size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Primary Colibrí Chat CTA (1-click multimodal: voice, photo, camera, text) */}
        <div className="px-3 pt-3 pb-2 space-y-1.5">
          <button
            type="button"
            onClick={() => openColibriForFinance({ voice: false })}
            className="btn-primary w-full min-h-10 !py-2 !px-3 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <ColibriMark size={15} />
              <span>Abrir Colibrí</span>
            </span>
            <kbd className="rounded-md bg-on-primary-soft px-1.5 py-0.5 text-[10px] font-mono font-medium">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav
          aria-label="Secciones de Colibrí Finanzas"
          className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4"
        >
          {DESKTOP_SIDEBAR_GROUPS.map((group) => (
            <div key={group.id} className="space-y-0.5">
              <p className="px-2.5 pb-1 text-xs font-semibold text-subtle">
                {group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tour={isDesktop ? `nav-${item.id}` : undefined}
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigateTab(item.id)}
                    className={`w-full min-h-9 px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2.5 transition cursor-pointer text-left ${
                      active
                        ? "bg-primary/14 text-primary-bright font-semibold"
                        : "text-muted hover:bg-hover hover:text-ink font-medium"
                    }`}
                  >
                    <Icon
                      size={15}
                      aria-hidden="true"
                      className={active ? "text-primary-bright shrink-0" : "shrink-0"}
                    />
                    <span className="truncate flex-1">{item.label}</span>
                    {item.badge && (
                      <span className="shrink-0 rounded-full border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] font-semibold text-subtle">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {/* Distinct Quick Action section (opens drawer, not a page route) */}
          <div className="space-y-0.5 border-t border-line pt-3">
            <p className="px-2.5 pb-1 text-xs font-semibold text-subtle">
              Acciones rápidas
            </p>
            <button
              type="button"
              onClick={() => dispatchFinanceShellAction("open-weekly-close")}
              className="w-full min-h-9 px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 text-muted hover:bg-hover hover:text-ink font-medium transition cursor-pointer text-left"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <CalendarCheck2 size={15} aria-hidden="true" className="shrink-0" />
                <span className="truncate">Cierre semanal</span>
              </span>
              <span className="text-[11px] text-subtle shrink-0" aria-hidden="true">
                ↗
              </span>
            </button>
          </div>
        </nav>

        {/* Bottom Utility Dock: Plan/Quota + Guide + Install + Account */}
        <div className="border-t border-line p-2.5 space-y-2">
          <button
            type="button"
            onClick={session.isOwner ? () => setAccountOpen(true) : onOpenPlanModal}
            className="w-full rounded-xl border border-line bg-surface-raised p-2.5 text-left hover:border-line-strong transition space-y-1.5 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${statusMeta.tone}`}
              >
                {statusMeta.short}
              </span>
              {statusMeta.needsAction && (
                <span className="text-[11px] font-semibold text-primary-bright">
                  Ver plan →
                </span>
              )}
            </div>
            {session.isOwner ? (
              <p className="text-xs text-subtle">
                Acceso ilimitado · Vista SaaS
              </p>
            ) : (
              quota && (
                <p className="text-[11px] text-subtle tabular-nums">
                  IA mes: {quota.chatUsed}/{quota.chatLimit} chats · {quota.ocrUsed}/{quota.ocrLimit} fotos
                </p>
              )
            )}
          </button>

          <button
            type="button"
            onClick={() => openColibriHelpCenter()}
            className="w-full min-h-9 rounded-xl border border-line bg-surface-soft/55 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <HelpCircle
                size={15}
                className="text-primary-bright shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">Guía y Tour</span>
            </span>
            <span className="shrink-0 rounded-full border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-muted tabular-nums">
              {COLIBRI_FEATURE_SHOWCASE.length} videos
            </span>
          </button>

          <InstallFinanceAppButton variant="sidebar" />

          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="w-full min-h-11 rounded-xl px-2 py-1.5 flex items-center gap-2.5 text-left hover:bg-hover transition cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface-soft text-[11px] font-bold text-ink"
            >
              {userInitials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-ink truncate">
                {session.userName || "Mi cuenta"}
              </span>
              <span className="block text-[10px] text-subtle truncate">
                Cuenta, tema y ayuda
              </span>
            </span>
          </button>
        </div>
      </aside>

      {/* MAIN COLUMN (shifts right on desktop when sidebar is open) */}
      <div
        className={`min-h-[100dvh] flex flex-col motion-safe:transition-[padding-left] motion-safe:duration-200 ease-out ${
          sidebarOpen ? "lg:pl-56" : "lg:pl-0"
        }`}
      >
        {/* SLIM TOPBAR (52px + iOS safe-top, zero horizontal overflow on 375px) */}
        <header className="colibri-topbar sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur-sm safe-top">
          <div
            className={`mx-auto flex h-13 w-full max-w-6xl items-center justify-between gap-2 px-3.5 sm:px-6 ${
              !sidebarOpen ? "lg:pl-24" : ""
            }`}
          >
            {/* Left: Brand mark (mobile) + Full Active View Heading (zero truncation on 375px) */}
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => navigateTab("resumen")}
                aria-label="Ir al inicio de Colibrí Finanzas"
                className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer"
              >
                <ColibriLogo variant="tile" size={32} />
              </button>
              <div className="min-w-0 flex-1">
                <h1 className="block text-base font-semibold tracking-tight text-ink truncate">
                  {activeDestination.label}
                </h1>
              </div>
            </div>

            {/* Right: Offline Warning + Desktop Colibrí Shortcut + Notifications + Account */}
            <div className="flex items-center gap-2 shrink-0">
              {!isOnline && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning"
                >
                  <WifiOff size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Sin conexión</span>
                </span>
              )}

              {/* 1-Tap Quick Capture & Frequent Shortcuts (0 AI quota) */}
              <button
                type="button"
                onClick={() => setQuickCaptureOpen(true)}
                aria-label="Abrir captura rápida (atajo Q)"
                title="Captura rápida y atajos frecuentes (Q)"
                className="inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
              >
                <Plus size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                <span>Rápido</span>
              </button>

              {/* Desktop canonical Colibrí shortcut (companion to floating mascot & Cmd+K) */}
              <button
                type="button"
                onClick={() => openColibriForFinance({ voice: false })}
                aria-label="Abrir asistente Colibrí (Cmd+K)"
                className="hidden lg:inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
              >
                <ColibriMark size={14} className="text-brand-accent" />
                <span>Colibrí</span>
                <kbd className="rounded border border-line bg-surface-soft px-1 text-[10px] font-mono text-muted">
                  ⌘K
                </kbd>
              </button>

              <FinanceNotificationBell />

              <button
                type="button"
                onClick={() => setAccountOpen(true)}
                aria-label="Abrir cuenta, plan y ajustes"
                title={`Cuenta y ajustes · ${statusMeta.short}`}
                className={`relative inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-full border border-line bg-surface-soft text-xs font-bold text-ink hover:border-line-strong transition cursor-pointer ${
                  sidebarOpen ? "lg:hidden" : ""
                }`}
              >
                {userInitials}
                {!session.isOwner &&
                  statusMeta.needsAction &&
                  (access?.effectiveTier === "expired" ||
                    (access?.daysRemaining ?? 99) <= 3) && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-warning-accent"
                    />
                  )}
              </button>
            </div>
          </div>
        </header>

        {/* Universal Mobile Install Banner (Android 1-tap + iPhone guided) */}
        <InstallFinanceAppButton variant="banner" />

        {/* Proactive OS-Aware Push Activation Banner (defers to Install Banner when visible) */}
        <PushOnboardingBanner variant="finance" suppressWhenInstallBannerActive />

        {/* Draggable Floating Colibrí Mascot (Mobile + Desktop 1-tap chat gateway) */}
        <AiAgentShellLauncher />

        {/* MAIN CONTENT AREA */}
        <main
          id="main-content"
          tabIndex={-1}
          className="relative z-10 flex-1 mx-auto w-full max-w-6xl px-3.5 sm:px-6 pt-4 pb-[calc(var(--mobile-nav-height,4.5rem)+1.5rem)] lg:pb-10"
        >
          {isFinanceRoute ? (
            children
          ) : (
            <div
              className="min-h-[60vh] flex flex-col items-center justify-center gap-2 text-xs text-subtle"
              role="status"
              aria-live="polite"
            >
              <span>Abriendo Colibrí Finanzas…</span>
            </div>
          )}
        </main>
      </div>

      {/* MOBILE 5-SLOT THUMB-ZONE BOTTOM NAVIGATION (Option A: Colibrí floats cleanly above) */}
      <nav
        aria-label="Navegación inferior"
        className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line safe-bottom"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-1 pt-1 pb-1.5">
          <MobileNavButton
            label="Inicio"
            icon={BarChart3}
            active={activeTab === "resumen" && !mobileMenuOpen}
            onClick={() => navigateTab("resumen")}
          />
          <MobileNavButton
            label="Movimientos"
            icon={ArrowLeftRight}
            active={activeTab === "movimientos" && !mobileMenuOpen}
            onClick={() => navigateTab("movimientos")}
          />
          <MobileNavButton
            label="Cuentas"
            icon={Wallet}
            dataTour={!isDesktop ? "nav-patrimonio" : undefined}
            active={isPatrimonioTab(activeTab) && !mobileMenuOpen}
            onClick={() => navigateTab(effectivePatrimonioTarget)}
          />
          <MobileNavButton
            label="Pagos fijos"
            icon={Repeat}
            dataTour={!isDesktop ? "nav-suscripciones" : undefined}
            active={activeTab === "suscripciones" && !mobileMenuOpen}
            onClick={() => navigateTab("suscripciones")}
          />
          <MobileNavButton
            label="Más"
            icon={Menu}
            dataTour={!isDesktop ? "nav-menu" : undefined}
            isDialogTrigger
            dialogOpen={mobileMenuOpen}
            active={
              mobileMenuOpen ||
              activeTab === "calendario" ||
              activeTab === "estrategia"
            }
            onClick={() => setMobileMenuOpen(true)}
          />
        </div>
      </nav>

      {/* MOBILE "MÁS" SHEET (Secondary tools — zero overlap with top-right Account sheet) */}
      {mobileMenuOpen && (
        <FinanceModalFrame
          title="Más herramientas"
          subtitle="Plan IA, calendario de eventos y pagos, cierre semanal y guía."
          onClose={() => setMobileMenuOpen(false)}
          maxWidthClass="max-w-md"
        >
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={() => navigateTab("estrategia")}
              className={`min-h-14 rounded-2xl border p-3.5 text-left flex items-center gap-3 transition cursor-pointer ${
                activeTab === "estrategia"
                  ? "border-primary bg-primary/12 text-primary-bright"
                  : "border-line bg-surface-soft/50 text-ink hover:border-line-strong"
              }`}
            >
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-raised border border-line text-brand-accent">
                <Compass size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Plan IA</span>
                <span className="block text-xs text-subtle truncate">
                  Ruta para salir antes de tarjetas y deudas
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateTab("calendario")}
              className={`min-h-14 rounded-2xl border p-3.5 text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                activeTab === "calendario"
                  ? "border-primary bg-primary/12 text-primary-bright"
                  : "border-line bg-surface-soft/50 text-ink hover:border-line-strong"
              }`}
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-raised border border-line text-brand-accent">
                  <CalendarDays size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Calendario</span>
                  <span className="block text-xs text-subtle truncate">
                    Eventos, recordatorios y fechas de pago
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-muted">
                Incluido
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                window.requestAnimationFrame(() =>
                  dispatchFinanceShellAction("open-weekly-close")
                );
              }}
              className="min-h-14 rounded-2xl border border-line bg-surface-soft/50 p-3.5 text-left flex items-center justify-between gap-3 text-ink hover:border-line-strong transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-raised border border-line text-brand-accent">
                  <CalendarCheck2 size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Cierre semanal</span>
                  <span className="block text-xs text-subtle truncate">
                    Confirma gastos variables y cobros en 2 minutos
                  </span>
                </span>
              </span>
              <span className="text-xs text-subtle shrink-0" aria-hidden="true">
                ↗
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                window.requestAnimationFrame(() => openColibriHelpCenter());
              }}
              className="min-h-14 rounded-2xl border border-line bg-surface-soft/50 p-3.5 text-left flex items-center justify-between gap-3 text-ink hover:border-line-strong transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-raised border border-line text-brand-accent">
                  <HelpCircle size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Guía y videos</span>
                  <span className="block text-xs text-subtle truncate">
                    {COLIBRI_FEATURE_SHOWCASE.length} videos cortos y tour interactivo (0 cuota IA)
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-xs font-semibold text-muted tabular-nums">
                {COLIBRI_FEATURE_SHOWCASE.length} videos
              </span>
            </button>
          </div>
        </FinanceModalFrame>
      )}

      {/* 1-TAP QUICK CAPTURE & FREQUENT SHORTCUTS SHEET */}
      {quickCaptureOpen && (
        <LazyColibriQuickCaptureSheet
          onClose={() => setQuickCaptureOpen(false)}
        />
      )}

      {/* UNIFIED ACCOUNT & SETTINGS SHEET */}
      {accountOpen && (
        <ColibriAccountSheet
          session={session}
          onClose={() => setAccountOpen(false)}
          onOpenPlan={onOpenPlanModal}
        />
      )}

      {/* PLATFORM-AWARE PWA INSTALL GUIDE MODAL */}
      {installGuideOpen && (
        <InstallFinanceAppModal
          mode={installGuidance.mode}
          canPromptNative={installGuidance.canPromptNative}
          onTriggerNative={async () => {
            const res = await installGuidance.triggerNativeInstallPrompt();
            if (res === "accepted") setInstallGuideOpen(false);
          }}
          onClose={() => setInstallGuideOpen(false)}
        />
      )}

      {/* VIDEO HELP CENTER ("CÓMO SE HACE") */}
      {helpCenterState.open && (
        <LazyColibriHelpCenterSheet
          initialVideoId={helpCenterState.initialVideoId}
          onNavigateTab={navigateTab}
          onClose={() =>
            setHelpCenterState({ open: false, initialVideoId: null })
          }
        />
      )}

      {/* ZERO-QUOTA INTERACTIVE SETUP WIZARD */}
      {setupWizardState.open && (
        <LazyColibriSetupWizardModal
          key={setupWizardState.startStep}
          open={setupWizardState.open}
          initialStep={setupWizardState.startStep}
          userName={session.userName}
          overview={cachedOverview}
          onClose={() =>
            setSetupWizardState((prev) => ({ ...prev, open: false }))
          }
          onComplete={handleCompleteSetupWizard}
          onOpenScanner={() => dispatchFinanceShellAction("open-scanner")}
          onOpenColibriVoice={() =>
            openColibriForFinance({
              voice: true,
              guidedOnboarding: {
                startStep: "liquid",
                userName: session.userName,
              },
            })
          }
          onOpenColibriFreeCapture={() =>
            openColibriForFinance({
              voice: false,
              onboardingCapture: true,
            })
          }
          onStartScreenTour={() =>
            openColibriWelcomeTour({ startPhase: "spotlight" })
          }
        />
      )}

      {/* INTERACTIVE WELCOME TOUR (LAZY-LOADED ONLY WHEN NEEDED) */}
      {shouldMountTour && (
        <LazyColibriWelcomeTour
          key={manualTourLaunch ? `manual-${manualTourLaunch.nonce}` : "auto"}
          userId={user?.id}
          userName={session.userName}
          isOwner={session.isOwner}
          activeTab={activeTab}
          initialManualPhase={manualTourLaunch?.phase ?? null}
          onNavigateTab={navigateTab}
        />
      )}
    </div>
  );
}

function MobileNavButton({
  label,
  icon: Icon,
  active,
  dataTour,
  isDialogTrigger = false,
  dialogOpen = false,
  onClick,
}: {
  label: string;
  icon: typeof BarChart3;
  active: boolean;
  dataTour?: string;
  isDialogTrigger?: boolean;
  dialogOpen?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      aria-current={!isDialogTrigger && active ? "page" : undefined}
      aria-haspopup={isDialogTrigger ? "dialog" : undefined}
      aria-expanded={isDialogTrigger ? dialogOpen : undefined}
      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-12 min-w-0 rounded-xl text-[11px] transition motion-safe:active:scale-95 cursor-pointer ${
        active ? "text-primary-bright font-semibold" : "text-muted"
      }`}
    >
      <span
        className={`flex items-center justify-center w-9 h-7 rounded-full transition ${
          active ? "bg-brand-accent-soft text-brand-accent" : ""
        }`}
      >
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}
