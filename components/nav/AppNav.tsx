"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ComponentType, type MouseEvent } from "react";
import {
  Archive,
  Bird,
  BookOpen,
  Brain,
  CalendarDays,
  Code2,
  Dumbbell,
  HeartPulse,
  Home,
  LayoutGrid,
  LineChart,
  Menu,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Sparkles,
  Sunrise,
  TreePine,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useCloudStatus, useData } from "@/lib/data-context";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import {
  META_SECTIONS,
  REGISTER_SECTIONS,
  getFocus,
  priorityHrefsForUser,
  registerSectionsFor,
} from "@/lib/focus-areas";
import { purposeLabelFor, tradingEnabledFor } from "@/lib/purpose";
import { ThemePickerCompact } from "@/components/theme/ThemePicker";
import { InstallColibriAction } from "@/features/ai-agent/components/install-colibri-action";
import {
  InstallFinanceAppButton,
  useFinanceInstallGuidance,
} from "@/features/finance-saas/components/InstallFinanceAppButton";
import { InstallFinanceAppModal } from "@/features/finance-saas/components/InstallFinanceAppModal";

type NavIcon = ComponentType<{ size?: number; className?: string }>;

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  /** Short hint shown in navigation lists */
  hint?: string;
  spiritual?: boolean;
  badgeCount?: number;
};

type NavGroup = {
  id: string;
  title: string;
  subtitle?: string;
  items: NavItem[];
};

const NAV_BY_HREF: Record<string, NavItem> = {
  "/": { href: "/", label: "Hoy", icon: Home, hint: "Resumen del día" },
  "/calendario": { href: "/calendario", label: "Calendario", icon: CalendarDays, hint: "Reuniones, agenda y avisos" },
  "/rutina": { href: "/rutina", label: "Rutina", icon: TreePine, hint: "Checklist del día" },
  "/diario": { href: "/diario", label: "Diario", icon: NotebookPen, hint: "3 líneas", spiritual: true },
  "/verdades": { href: "/verdades", label: "Verdades", icon: Sparkles, hint: "Repetir y archivar", spiritual: true },
  "/palabra": { href: "/palabra", label: "Palabra", icon: BookOpen, hint: "Lectura bíblica", spiritual: true },
  "/ejercicio": { href: "/ejercicio", label: "Cuerpo", icon: Dumbbell, hint: "Calistenia, MTB y cuerpo" },
  "/panico": { href: "/panico", label: "Pánico", icon: HeartPulse, hint: "Protocolo y registro" },
  "/software": { href: "/software", label: "Software", icon: Code2, hint: "Sesión y meta semanal" },
  "/finanzas": { href: "/finanzas", label: "Finanzas", icon: Wallet, hint: "Tarjetas, gastos e inversiones" },
  "/trading": { href: "/trading", label: "Trading", icon: LineChart, hint: "Analizador visual de opciones" },
  "/lecturas": { href: "/lecturas", label: "Lecturas", icon: Brain, hint: "Libros y notas" },
  "/tablero": { href: "/tablero", label: "Tablero", icon: LayoutGrid, hint: "Pilares de la semana" },
  "/santidad": { href: "/santidad", label: "Santidad", icon: Shield, hint: "Líneas y log de luz", spiritual: true },
  "/progreso": { href: "/progreso", label: "Progreso", icon: TrendingUp, hint: "Puntaje y gráfica" },
  "/archivo": { href: "/archivo", label: "Archivo", icon: Archive, hint: "Todo lo guardado" },
  "/ajustes": { href: "/ajustes", label: "Ajustes", icon: Settings, hint: "Tema, nube, perfil" },
};

function itemsFromHrefs(hrefs: string[], labelOverrides?: Record<string, string>): NavItem[] {
  return hrefs
    .map((h) => {
      const item = NAV_BY_HREF[h];
      if (!item) return undefined;
      const label = labelOverrides?.[h];
      return label ? { ...item, label } : item;
    })
    .filter(Boolean) as NavItem[];
}

/** Builds grouped navigation sections ordered by user focus. */
export function buildNavGroups(
  primaryFocus: string,
  focusAreas: string[],
  tradingEnabled: boolean = true,
  purposeLabel: string = "Software"
): NavGroup[] {
  const priority = priorityHrefsForUser(primaryFocus, focusAreas, tradingEnabled);
  const prioritySet = new Set(priority);
  const focusLabel = getFocus(primaryFocus)?.label;
  const labelOverrides = { "/software": purposeLabel };
  const sections = registerSectionsFor(tradingEnabled);

  const registerGroups: NavGroup[] = [
    {
      id: "prioridad",
      title: focusLabel ? `Tu prioridad · ${focusLabel}` : "Tu prioridad",
      subtitle: "Empieza por aquí según lo que marcaste al entrar",
      items: itemsFromHrefs(priority, labelOverrides),
    },
    ...sections
      .map((sec) => ({
        id: sec.id,
        title: sec.title,
        subtitle: sec.subtitle,
        items: itemsFromHrefs(sec.hrefs.filter((h) => !prioritySet.has(h)), labelOverrides),
      }))
      .filter((g) => g.items.length > 0),
  ];

  const listed = new Set(registerGroups.flatMap((g) => g.items.map((i) => i.href)));
  const allRegister = sections.flatMap((s) => s.hrefs);
  const missing = allRegister.filter((h) => !listed.has(h) && !prioritySet.has(h));
  if (missing.length) {
    registerGroups.push({
      id: "mas",
      title: "Más",
      items: itemsFromHrefs(missing, labelOverrides),
    });
  }

  const meta: NavGroup[] = META_SECTIONS.map((sec) => ({
    id: sec.id,
    title: sec.title,
    subtitle: sec.subtitle,
    items: itemsFromHrefs(sec.hrefs),
  }));

  return [...registerGroups, ...meta];
}

/** Flat list of registration items for backward compatibility. */
export function allRegisterItems(): NavItem[] {
  return REGISTER_SECTIONS.flatMap((s) => itemsFromHrefs(s.hrefs));
}

function buildFlatRegisterTasks(tradingEnabled: boolean, purposeLabel: string): NavItem[] {
  const tasks: NavItem[] = [
    {
      href: "/diario",
      label: "Escribir diario",
      icon: NotebookPen,
      hint: "3 líneas del día",
      spiritual: true,
    },
    {
      href: "/ejercicio",
      label: "Registrar ejercicio",
      icon: Dumbbell,
      hint: "Calistenia, MTB o movilidad",
    },
    {
      href: "/verdades",
      label: "Practicar verdades",
      icon: Sparkles,
      hint: "Repetir frases activas",
      spiritual: true,
    },
    {
      href: "/palabra",
      label: "Estudiar la Palabra",
      icon: BookOpen,
      hint: "Lectura bíblica y notas",
      spiritual: true,
    },
  ];

  if (tradingEnabled) {
    tasks.push({
      href: "/trading",
      label: "Analizar trading",
      icon: LineChart,
      hint: "Analizador y bitácora",
    });
  }

  tasks.push(
    {
      href: "/finanzas",
      label: "Finanzas personales",
      icon: Wallet,
      hint: "Gastos, ingresos, tarjetas e inversiones",
    },
    {
      href: "/calendario",
      label: "Agendar en calendario",
      icon: CalendarDays,
      hint: "Reuniones y recordatorios",
    },
    {
      href: "/lecturas",
      label: "Registrar lectura",
      icon: Brain,
      hint: "Libros y apuntes",
    },
    {
      href: "/software",
      label: "Sesión de enfoque",
      icon: Code2,
      hint:
        purposeLabel && purposeLabel !== "Software"
          ? `${purposeLabel} y meta semanal`
          : "Bloque de enfoque y meta semanal",
    },
    {
      href: "/santidad",
      label: "Líneas de santidad",
      icon: Shield,
      hint: "Líneas y registro de luz",
      spiritual: true,
    }
  );

  return tasks;
}

function humanSyncStatus(
  status: "idle" | "syncing" | "saved" | "error" | "offline"
): string {
  switch (status) {
    case "syncing":
      return "Sincronizando…";
    case "saved":
      return "Sincronizado";
    case "error":
      return "Sin sincronizar";
    case "offline":
      return "Sin conexión (local)";
    default:
      return "Listo";
  }
}

const HOME: NavItem = NAV_BY_HREF["/"];
const RUTINA: NavItem = { ...NAV_BY_HREF["/rutina"], icon: Sunrise };

const SIDEBAR_KEY = "bosque-sidebar-open";
const sidebarListeners = new Set<() => void>();

function subscribeSidebarOpen(cb: () => void) {
  sidebarListeners.add(cb);
  return () => {
    sidebarListeners.delete(cb);
  };
}

function getSidebarOpenClient(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== "0";
  } catch {
    return true;
  }
}

function getSidebarOpenServer(): boolean {
  return true;
}

function writeSidebarOpen(next: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
  } catch {
    // Ignore storage write failures
  }
  sidebarListeners.forEach((cb) => cb());
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { data } = useData();
  const { session: saasSession } = useSaasSession();
  const isSaasOwner = Boolean(saasSession?.isOwner);
  const saasAlertCount =
    (saasSession?.pendingProofsCount ?? 0) +
    (saasSession?.unclaimedPaymentsCount ?? 0);
  const open = useSyncExternalStore(
    subscribeSidebarOpen,
    getSidebarOpenClient,
    getSidebarOpenServer
  );
  const [menuState, setMenuState] = useState<{
    open: boolean;
    openedPath: string;
  }>({ open: false, openedPath: pathname });
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const menuOpen = menuState.openedPath === pathname ? menuState.open : false;
  const setMenuOpen = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) => {
      setMenuState((prev) => {
        const current = prev.openedPath === pathname ? prev.open : false;
        const next = typeof updater === "function" ? updater(current) : updater;
        return { open: next, openedPath: pathname };
      });
    },
    [pathname]
  );

  const primaryFocus = data.profile.settings.primary_focus || "";
  const rawFocusAreas = data.profile.settings.focus_areas;
  const tradingEnabled = tradingEnabledFor(data.profile.settings);
  const purposeLabel = purposeLabelFor(data.profile.settings);
  const navGroups = useMemo(
    () => buildNavGroups(primaryFocus, rawFocusAreas || [], tradingEnabled, purposeLabel),
    [primaryFocus, rawFocusAreas, tradingEnabled, purposeLabel]
  );
  const registerGroups = useMemo(
    () => navGroups.filter((g) => !["ver", "cuenta"].includes(g.id)),
    [navGroups]
  );
  const flatRegisterTasks = useMemo(
    () => buildFlatRegisterTasks(tradingEnabled, purposeLabel),
    [tradingEnabled, purposeLabel]
  );
  const registerHrefs = useMemo(
    () => new Set(flatRegisterTasks.map((item) => item.href)),
    [flatRegisterTasks]
  );

  const menuTasks = useMemo(() => {
    const base = flatRegisterTasks.filter((item) => item.href !== "/finanzas");
    if (!isSaasOwner) return base;
    return [
      {
        href: "/suscriptores",
        label: "Suscriptores",
        icon: Users,
        hint:
          saasAlertCount > 0
            ? `${saasAlertCount} pendiente${saasAlertCount === 1 ? "" : "s"}`
            : "Clientes y cobros SaaS",
        badgeCount: saasAlertCount,
      },
      ...base,
    ];
  }, [flatRegisterTasks, isSaasOwner, saasAlertCount]);

  // Prefetch daily high-traffic routes on mount
  useEffect(() => {
    const hrefs = ["/", "/rutina", "/finanzas", "/diario", "/panico"];
    hrefs.forEach((h) => {
      try {
        router.prefetch(h);
      } catch {
        // Ignore prefetch errors
      }
    });
  }, [router]);

  // Warm secondary routes during browser idle time
  useEffect(() => {
    const rest = [
      "/calendario",
      "/verdades",
      "/palabra",
      "/ejercicio",
      "/software",
      ...(tradingEnabled ? ["/trading"] : []),
      "/lecturas",
      "/tablero",
      "/santidad",
      "/archivo",
      "/progreso",
      "/ajustes",
    ];
    const warm = () => {
      rest.forEach((h) => {
        try {
          router.prefetch(h);
        } catch {
          // Ignore prefetch errors
        }
      });
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warm, { timeout: 6000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(warm, 3500);
    return () => window.clearTimeout(t);
  }, [router, tradingEnabled]);

  // Eagerly prefetch menu routes when opening the Menú sheet
  useEffect(() => {
    if (!menuOpen) return;
    registerHrefs.forEach((h) => {
      try {
        router.prefetch(h);
      } catch {
        // Ignore prefetch errors
      }
    });
  }, [menuOpen, registerHrefs, router]);

  useEffect(() => {
    document.documentElement.classList.toggle("sidebar-open", open);
    document.documentElement.classList.toggle("sidebar-closed", !open);
  }, [open]);

  // Lock background scroll and allow Escape to close the mobile menu sheet
  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, setMenuOpen]);

  // Defer router push to the next frame so closing the sheet does not cancel navigation on mobile
  const goFromSheet = (href: string) => (e: MouseEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    requestAnimationFrame(() => {
      router.push(href);
    });
  };

  const openColibriFromNav = () => {
    setMenuOpen(false);
    window.dispatchEvent(new CustomEvent("bosque:open-colibri"));
  };

  const finanzasActive = isActive(pathname, "/finanzas") && !menuOpen;
  const menuActive =
    menuOpen ||
    (pathname !== "/" &&
      !isActive(pathname, "/rutina") &&
      !isActive(pathname, "/finanzas") &&
      !isActive(pathname, "/panico"));

  return (
    <>
      {/* Desktop sidebar open toggle (shown only when collapsed so it never overlaps .app-topbar) */}
      {!open && (
        <button
          type="button"
          onClick={() => writeSidebarOpen(true)}
          className="sidebar-toggle hidden lg:inline-flex"
          title="Mostrar menú"
          aria-label="Mostrar menú"
          aria-expanded={false}
        >
          <PanelLeftOpen size={18} />
          <span className="sidebar-toggle-label">Menú</span>
        </button>
      )}

      {/* Desktop sidebar */}
      <aside
        className={`desktop-sidebar hidden lg:flex fixed left-0 top-0 bottom-0 w-56 z-50 flex-col border-r border-line backdrop-blur-xl pointer-events-auto transition-transform duration-200 ease-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-line flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-ink font-semibold">
              <TreePine className="text-primary-bright" size={22} aria-hidden="true" />
              <span>Bosque</span>
            </div>
            <p className="text-xs text-subtle mt-1">Restauración</p>
          </div>
          <button
            type="button"
            onClick={() => writeSidebarOpen(false)}
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-soft/80 transition"
            title="Ocultar menú"
            aria-label="Ocultar menú"
          >
            <PanelLeftClose size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-3" aria-label="Menú lateral">
          <div className="space-y-0.5">
            <DesktopLink item={HOME} pathname={pathname} />
            <DesktopLink item={RUTINA} pathname={pathname} />
            <DesktopLink item={NAV_BY_HREF["/finanzas"]} pathname={pathname} />
            {isSaasOwner && (
              <DesktopLink
                item={{
                  href: "/suscriptores",
                  label: "Suscriptores",
                  icon: Users,
                  hint: "Admin Colibrí Finanzas",
                  badgeCount: saasAlertCount,
                }}
                pathname={pathname}
              />
            )}
            <DesktopLink
              item={{ ...NAV_BY_HREF["/software"], label: purposeLabel }}
              pathname={pathname}
            />
          </div>
          {registerGroups
            .map((group) => ({
              ...group,
              items: group.items.filter(
                (i) =>
                  i.href !== "/rutina" &&
                  i.href !== "/finanzas" &&
                  i.href !== "/software" &&
                  i.href !== "/tablero"
              ),
            }))
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <div key={group.id}>
                <p className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-subtle font-semibold">
                  {group.title}
                </p>
                {group.subtitle && (
                  <p className="px-3 pb-1 text-[10px] text-subtle/80 leading-snug">
                    {group.subtitle}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => (
                    <DesktopLink key={`${group.id}-${item.href}`} item={item} pathname={pathname} />
                  ))}
                </div>
              </div>
            ))}

          <div>
            <p className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-subtle font-semibold">
              Seguimiento
            </p>
            <div className="space-y-0.5">
              <DesktopLink item={NAV_BY_HREF["/progreso"]} pathname={pathname} />
              <DesktopLink item={NAV_BY_HREF["/archivo"]} pathname={pathname} />
              <DesktopLink item={NAV_BY_HREF["/tablero"]} pathname={pathname} />
            </div>
          </div>

          <div>
            <p className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-subtle font-semibold">
              Configuración
            </p>
            <div className="space-y-0.5">
              <DesktopLink item={NAV_BY_HREF["/ajustes"]} pathname={pathname} />
            </div>
            <div className="pt-2 space-y-1.5">
              <InstallFinanceAppButton variant="sidebar" />
              <InstallColibriAction variant="sidebar-link" />
            </div>
          </div>
        </nav>
      </aside>

      {/* Mobile bottom navigation bar — 5 focused 1-tap destinations (Pánico lives in .app-topbar to avoid overlap) */}
      <nav
        className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-[70] border-t border-line backdrop-blur-xl safe-bottom"
        aria-label="Navegación principal"
      >
        <div className="grid grid-cols-5 items-center gap-0 px-1 pt-1 pb-1.5 max-w-lg mx-auto">
          <BottomTab
            href="/"
            label="Hoy"
            icon={Home}
            active={pathname === "/" && !menuOpen}
          />
          <BottomTab
            href="/rutina"
            label="Rutina"
            icon={Sunrise}
            active={isActive(pathname, "/rutina") && !menuOpen}
          />
          <BottomTab
            href="/finanzas"
            label="Finanzas"
            icon={Wallet}
            active={finanzasActive}
          />
          <button
            type="button"
            onClick={openColibriFromNav}
            className="flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] font-medium text-primary-bright hover:text-ink transition active:scale-95"
            aria-label="Abrir asistente Colibrí"
          >
            <span className="flex items-center justify-center w-9 h-7 rounded-full bg-primary/14 transition">
              <Bird size={19} aria-hidden="true" />
            </span>
            Colibrí
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] transition active:scale-95 ${
              menuActive ? "text-primary-bright font-medium" : "text-muted"
            }`}
            aria-expanded={menuOpen}
          >
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-full transition ${
                menuActive ? "bg-primary/16" : ""
              }`}
            >
              <Menu size={20} aria-hidden="true" />
            </span>
            Menú
          </button>
        </div>
      </nav>

      {/* Unified Mobile "Menú" sheet rendered cleanly above bottom nav */}
      {menuOpen && (
        <div className="mobile-sheet-layer lg:hidden fixed inset-x-0 top-0 z-[60] flex flex-col justify-end pointer-events-none">
          <button
            type="button"
            className="absolute inset-0 bg-scrim pointer-events-auto"
            aria-label="Cerrar"
            onClick={() => setMenuOpen(false)}
          />
          <div
            className="relative mobile-sheet overflow-hidden flex flex-col rounded-t-3xl border border-line shadow-2xl pointer-events-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Menú"
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-line shrink-0">
              <div>
                <p className="text-base font-semibold text-ink">Menú</p>
                <p className="text-[11px] text-subtle">
                  Módulos, seguimiento, apariencia y ajustes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-surface-soft text-muted hover:text-ink transition"
                aria-label="Cerrar menú"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-3 py-3 pb-5 space-y-4 touch-pan-y">
              <MoreMenu
                tasks={menuTasks}
                pathname={pathname}
                onGo={goFromSheet}
                onCloseSheet={() => setMenuOpen(false)}
                onOpenInstallGuide={() => {
                  setMenuOpen(false);
                  setInstallGuideOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {installGuideOpen && (
        <AppNavInstallModal onClose={() => setInstallGuideOpen(false)} />
      )}
    </>
  );
}

function AppNavInstallModal({ onClose }: { onClose: () => void }) {
  const guidance = useFinanceInstallGuidance();
  return (
    <InstallFinanceAppModal
      mode={guidance.mode}
      canPromptNative={guidance.canPromptNative}
      identityOverride={guidance.identity}
      onTriggerNative={async () => {
        const res = await guidance.triggerNativeInstallPrompt();
        if (res === "accepted") onClose();
      }}
      onClose={onClose}
    />
  );
}

function DesktopLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition ${
        active
          ? item.spiritual
            ? "bg-spiritual/12 text-ink font-medium"
            : "bg-primary/16 text-ink font-medium"
          : "text-muted hover:bg-surface-soft/70 hover:text-ink"
      }`}
    >
      {active && (
        <span
          className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full ${
            item.spiritual ? "bg-spiritual" : "bg-primary-bright"
          }`}
        />
      )}
      <Icon
        size={16}
        aria-hidden="true"
        className={item.spiritual ? "text-spiritual" : active ? "text-primary-bright" : ""}
      />
      <span className="flex-1 truncate">{item.label}</span>
      {item.badgeCount && item.badgeCount > 0 ? (
        <span className="rounded-full border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold leading-none text-warning tabular-nums">
          {item.badgeCount}
        </span>
      ) : null}
    </Link>
  );
}

function BottomTab({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: NavIcon;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      prefetch
      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] transition active:scale-95 ${
        active ? "text-primary-bright font-medium" : "text-muted"
      }`}
    >
      <span
        className={`flex items-center justify-center w-9 h-7 rounded-full transition ${
          active ? "bg-primary/16" : ""
        }`}
      >
        <Icon size={20} aria-hidden="true" />
      </span>
      {label}
    </Link>
  );
}

/** Unified Mobile "Menú" sheet: 2-column quick modules, tracking, settings, appearance, and Colibrí install. */
function MoreMenu({
  tasks,
  pathname,
  onGo,
  onCloseSheet,
  onOpenInstallGuide,
}: {
  tasks: NavItem[];
  pathname: string;
  onGo: (href: string) => (e: MouseEvent) => void;
  onCloseSheet: () => void;
  onOpenInstallGuide: () => void;
}) {
  const { user, forceSync } = useData();
  const cloudStatus = useCloudStatus();
  const [syncMsg, setSyncMsg] = useState("");
  const [syncError, setSyncError] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncError(false);
    setSyncMsg("Sincronizando…");
    try {
      await forceSync();
      setSyncMsg("Datos actualizados en la nube.");
    } catch {
      setSyncError(true);
      setSyncMsg("No se pudo sincronizar. Intenta de nuevo.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact 2-column activities & modules grid */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Módulos y registro</p>
        <div className="grid grid-cols-2 gap-2">
          {tasks.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={onGo(item.href)}
                className={`nav-tile flex min-h-12 items-center gap-2.5 rounded-2xl px-3 py-2.5 transition active:scale-[0.98] select-none ${
                  active ? "nav-tile--active" : ""
                } ${item.spiritual ? "nav-tile--spiritual" : ""}`}
              >
                <span className="nav-icon-box flex items-center justify-center w-8 h-8 rounded-xl shrink-0">
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="nav-tile__title block text-xs font-semibold leading-tight truncate">
                    {item.label}
                  </span>
                  {item.hint && (
                    <span className="nav-tile__hint block text-[10px] leading-tight truncate mt-0.5">
                      {item.hint}
                    </span>
                  )}
                </span>
              </a>
            );
          })}
        </div>
      </section>
      {/* Tracking section: Progreso, Archivo, Tablero */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Seguimiento</p>
        <div className="nav-menu-group rounded-2xl border border-line overflow-hidden">
          <a
            href="/progreso"
            onClick={onGo("/progreso")}
            className="nav-tile nav-tile--row nav-tile--flat flex min-h-12 items-center gap-3 px-3 py-3 select-none"
          >
            <span className="nav-icon-box flex items-center justify-center w-8 h-8 rounded-lg shrink-0">
              <TrendingUp size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="nav-tile__title block text-sm font-medium">Progreso</span>
              <span className="nav-tile__hint block text-[11px]">Puntaje y gráfica</span>
            </span>
          </a>
          <a
            href="/archivo"
            onClick={onGo("/archivo")}
            className="nav-tile nav-tile--row nav-tile--flat flex min-h-12 items-center gap-3 px-3 py-3 border-t border-line select-none"
          >
            <span className="nav-icon-box flex items-center justify-center w-8 h-8 rounded-lg shrink-0">
              <Archive size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="nav-tile__title block text-sm font-medium">Archivo</span>
              <span className="nav-tile__hint block text-[11px]">Historial guardado</span>
            </span>
          </a>
          <a
            href="/tablero"
            onClick={onGo("/tablero")}
            className="nav-tile nav-tile--row nav-tile--flat flex min-h-12 items-center gap-3 px-3 py-3 border-t border-line select-none"
          >
            <span className="nav-icon-box flex items-center justify-center w-8 h-8 rounded-lg shrink-0">
              <LayoutGrid size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="nav-tile__title block text-sm font-medium">Tablero</span>
              <span className="nav-tile__hint block text-[11px]">Pilares de la semana</span>
            </span>
          </a>
        </div>
      </section>

      {/* Settings & manual sync */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Configuración</p>
        <div className="nav-menu-group rounded-2xl border border-line overflow-hidden">
          <a
            href="/ajustes"
            onClick={onGo("/ajustes")}
            className="nav-tile nav-tile--row nav-tile--flat flex min-h-12 items-center gap-3 px-3 py-3 select-none"
          >
            <span className="nav-icon-box flex items-center justify-center w-8 h-8 rounded-lg shrink-0">
              <Settings size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="nav-tile__title block text-sm font-medium">Ajustes</span>
              <span className="nav-tile__hint block text-[11px]">
                Enfoque, frase, audio, nube y respaldo
              </span>
            </span>
          </a>
        </div>
        <button
          type="button"
          disabled={syncing}
          className="w-full min-h-11 text-sm font-medium rounded-xl border border-line px-3 py-2.5 text-ink bg-surface-raised hover:bg-hover transition disabled:opacity-60"
          onClick={() => void handleManualSync()}
        >
          {syncing
            ? "Sincronizando…"
            : `Sincronizar ahora · ${humanSyncStatus(cloudStatus)}`}
        </button>
        {syncMsg && (
          <p
            className={`text-[11px] text-center ${
              syncError ? "text-danger-text" : "text-primary-bright"
            }`}
          >
            {syncMsg}
          </p>
        )}
      </section>

      {/* Quick appearance picker */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Apariencia</p>
        <p className="text-[11px] text-subtle px-0.5 -mt-1">
          Cambio rápido. Vista previa completa en Ajustes.
        </p>
        <div className="rounded-2xl border border-line bg-surface-raised p-3">
          <ThemePickerCompact />
        </div>
      </section>

      {/* Install current PWA + Standalone Colibrí */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">
          Instalar app en tu teléfono
        </p>
        <div className="nav-menu-group rounded-2xl border border-primary/35 overflow-hidden divide-y divide-line">
          <InstallFinanceAppButton
            variant="menu-row"
            onOpenExternalGuide={onOpenInstallGuide}
          />
          <InstallColibriAction variant="menu-tile" onOpened={onCloseSheet} />
        </div>
      </section>

      {user?.email && (
        <p className="text-[11px] text-subtle text-center truncate px-2">
          Sesión: {user.email} · Perfil y respaldo en{" "}
          <a
            href="/ajustes"
            onClick={onGo("/ajustes")}
            className="font-medium text-primary-bright hover:underline"
          >
            Ajustes
          </a>
        </p>
      )}
    </div>
  );
}
