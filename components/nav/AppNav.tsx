"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, type ComponentType, type MouseEvent } from "react";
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
  Plus,
  Settings,
  Shield,
  Sparkles,
  Sunrise,
  TreePine,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { useData } from "@/lib/data-context";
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

type NavIcon = ComponentType<{ size?: number; className?: string }>;

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  /** Short hint shown in navigation lists */
  hint?: string;
  spiritual?: boolean;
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
  "/ejercicio": { href: "/ejercicio", label: "Cuerpo", icon: Dumbbell, hint: "Ejercicio / caminata" },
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
      hint: "Circuito o caminata",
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
  const open = useSyncExternalStore(
    subscribeSidebarOpen,
    getSidebarOpenClient,
    getSidebarOpenServer
  );
  const [sheetState, setSheetState] = useState<{
    sheet: "registrar" | "menu" | null;
    openedPath: string;
  }>({ sheet: null, openedPath: pathname });

  const sheet = sheetState.openedPath === pathname ? sheetState.sheet : null;
  const setSheet = (
    updater:
      | "registrar"
      | "menu"
      | null
      | ((prev: "registrar" | "menu" | null) => "registrar" | "menu" | null)
  ) => {
    setSheetState((prev) => {
      const current = prev.openedPath === pathname ? prev.sheet : null;
      const next = typeof updater === "function" ? updater(current) : updater;
      return { sheet: next, openedPath: pathname };
    });
  };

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

  // Prefetch daily high-traffic routes on mount
  useEffect(() => {
    const hrefs = ["/", "/rutina", "/diario", "/verdades", "/panico"];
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
      "/finanzas",
      "/calendario",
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

  // Eagerly prefetch register routes when opening the Registrar sheet
  useEffect(() => {
    if (sheet !== "registrar") return;
    registerHrefs.forEach((h) => {
      try {
        router.prefetch(h);
      } catch {
        // Ignore prefetch errors
      }
    });
  }, [sheet, registerHrefs, router]);

  useEffect(() => {
    document.documentElement.classList.toggle("sidebar-open", open);
    document.documentElement.classList.toggle("sidebar-closed", !open);
  }, [open]);

  // Lock background scroll while a mobile sheet is open
  useEffect(() => {
    if (!sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheet]);

  // Defer router push to the next frame so closing the sheet does not cancel navigation on mobile
  const goFromSheet = (href: string) => (e: MouseEvent) => {
    e.preventDefault();
    setSheet(null);
    requestAnimationFrame(() => {
      router.push(href);
    });
  };

  const openColibriFromNav = () => {
    setSheet(null);
    window.dispatchEvent(new CustomEvent("bosque:open-colibri"));
  };

  const registrarActive =
    sheet === "registrar" ||
    [...registerHrefs].some((h) => isActive(pathname, h));
  const menuActive =
    sheet === "menu" ||
    ["/progreso", "/archivo", "/tablero", "/ajustes"].some((h) =>
      isActive(pathname, h)
    );
  const panicActive = isActive(pathname, "/panico");

  return (
    <>
      {/* Desktop sidebar collapse toggle */}
      <button
        type="button"
        onClick={() => writeSidebarOpen(!open)}
        className="sidebar-toggle hidden lg:inline-flex"
        title={open ? "Ocultar menú" : "Mostrar menú"}
        aria-label={open ? "Ocultar menú" : "Mostrar menú"}
        aria-expanded={open}
      >
        {open ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
        <span className="sidebar-toggle-label">{open ? "Ocultar menú" : "Menú"}</span>
      </button>

      {/* Desktop sidebar */}
      <aside
        className={`desktop-sidebar hidden lg:flex fixed left-0 top-0 bottom-0 w-56 z-50 flex-col border-r border-line backdrop-blur-xl pointer-events-auto transition-transform duration-200 ease-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-line flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-ink font-semibold">
              <TreePine className="text-primary-bright" size={22} />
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
            <PanelLeftClose size={18} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-3" aria-label="Menú lateral">
          <div className="space-y-0.5">
            <DesktopLink item={HOME} pathname={pathname} />
            <DesktopLink item={RUTINA} pathname={pathname} />
            <DesktopLink
              item={{ ...NAV_BY_HREF["/software"], label: purposeLabel }}
              pathname={pathname}
            />
          </div>
          {registerGroups
            .map((group) => ({
              ...group,
              items: group.items.filter(
                (i) => i.href !== "/rutina" && i.href !== "/software" && i.href !== "/tablero"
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
            <div className="pt-2">
              <InstallColibriAction variant="sidebar-link" />
            </div>
          </div>
        </nav>
      </aside>

      {/* Mobile floating 1-tap Pánico button (clear of bottom nav and right-side mascot) */}
      <Link
        href="/panico"
        aria-label="Protocolo de pánico"
        className={`lg:hidden fixed left-3.5 z-[55] inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold text-on-solid shadow-lg shadow-danger-deep/40 transition active:scale-95 ${
          panicActive
            ? "bg-danger-solid border-on-solid/45"
            : "bg-danger-deep border-danger/70"
        }`}
        style={{ bottom: "calc(var(--mobile-nav-height, 4.5rem) + 0.75rem)" }}
      >
        <HeartPulse size={18} className="shrink-0 text-on-solid" aria-hidden="true" />
        <span>Pánico</span>
      </Link>

      {/* Mobile bottom navigation bar — 5 focused destinations */}
      <nav
        className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-[70] border-t border-line backdrop-blur-xl safe-bottom"
        aria-label="Navegación principal"
      >
        <div className="grid grid-cols-5 items-center gap-0 px-1 pt-1 pb-1.5 max-w-lg mx-auto">
          <BottomTab
            href="/"
            label="Hoy"
            icon={Home}
            active={pathname === "/" && !sheet}
          />
          <BottomTab
            href="/rutina"
            label="Rutina"
            icon={Sunrise}
            active={isActive(pathname, "/rutina") && !sheet}
          />
          <button
            type="button"
            onClick={() => setSheet((s) => (s === "registrar" ? null : "registrar"))}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] font-medium transition active:scale-95 ${
              registrarActive ? "text-primary-bright" : "text-ink"
            }`}
            aria-expanded={sheet === "registrar"}
          >
            <span
              className={`flex items-center justify-center w-10 h-7 rounded-full transition ${
                sheet === "registrar"
                  ? "bg-primary text-on-primary"
                  : registrarActive
                    ? "bg-primary/20 text-primary-bright"
                    : "bg-primary/14 text-primary-bright"
              }`}
            >
              <Plus size={19} strokeWidth={2.5} aria-hidden="true" />
            </span>
            + Registrar
          </button>
          <button
            type="button"
            onClick={openColibriFromNav}
            className="flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] text-muted hover:text-ink transition active:scale-95"
            aria-label="Abrir asistente Colibrí"
          >
            <span className="flex items-center justify-center w-9 h-7 rounded-full transition">
              <Bird size={20} aria-hidden="true" />
            </span>
            Colibrí
          </button>
          <button
            type="button"
            onClick={() => setSheet((s) => (s === "menu" ? null : "menu"))}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-11 min-w-0 rounded-xl text-[10px] transition active:scale-95 ${
              menuActive ? "text-primary-bright" : "text-muted"
            }`}
            aria-expanded={sheet === "menu"}
          >
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-full transition ${
                menuActive ? "bg-primary/16" : ""
              }`}
            >
              <Menu size={20} aria-hidden="true" />
            </span>
            Más
          </button>
        </div>
      </nav>

      {/* Mobile sheets rendered above bottom nav */}
      {sheet && (
        <div className="mobile-sheet-layer lg:hidden fixed inset-x-0 top-0 z-[60] flex flex-col justify-end pointer-events-none">
          <button
            type="button"
            className="absolute inset-0 bg-scrim pointer-events-auto"
            aria-label="Cerrar"
            onClick={() => setSheet(null)}
          />
          <div
            className="relative mobile-sheet overflow-hidden flex flex-col rounded-t-3xl border border-line shadow-2xl pointer-events-auto"
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "registrar" ? "Registrar" : "Más"}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-line shrink-0">
              <div>
                <p className="text-base font-semibold text-ink">
                  {sheet === "registrar" ? "Registrar" : "Más"}
                </p>
                <p className="text-[11px] text-subtle">
                  {sheet === "registrar"
                    ? "Elige una actividad para anotar hoy"
                    : "Seguimiento, apariencia y ajustes"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheet(null)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-surface-soft text-muted hover:text-ink transition"
                aria-label={sheet === "registrar" ? "Cerrar registro" : "Cerrar menú"}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-3 py-3 pb-4 space-y-4 touch-pan-y">
              {sheet === "registrar" ? (
                <RegisterTaskList
                  tasks={flatRegisterTasks}
                  pathname={pathname}
                  onGo={goFromSheet}
                />
              ) : (
                <MoreMenu onGo={goFromSheet} onCloseSheet={() => setSheet(null)} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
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
        className={item.spiritual ? "text-spiritual" : active ? "text-primary-bright" : ""}
      />
      {item.label}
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
        <Icon size={20} />
      </span>
      {label}
    </Link>
  );
}

/** Flat task-named registration list for the mobile Registrar sheet. */
function RegisterTaskList({
  tasks,
  pathname,
  onGo,
}: {
  tasks: NavItem[];
  pathname: string;
  onGo: (href: string) => (e: MouseEvent) => void;
}) {
  return (
    <div className="nav-menu-group rounded-2xl border border-line overflow-hidden">
      {tasks.map((item, idx) => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href);
        return (
          <a
            key={item.href}
            href={item.href}
            onClick={onGo(item.href)}
            className={`nav-tile nav-tile--row nav-tile--flat flex min-h-12 items-center gap-3 px-3.5 py-3 transition active:scale-[0.99] select-none ${
              idx > 0 ? "border-t border-line" : ""
            } ${active ? "nav-tile--active" : ""} ${item.spiritual ? "nav-tile--spiritual" : ""}`}
          >
            <span className="nav-icon-box flex items-center justify-center w-9 h-9 rounded-xl shrink-0">
              <Icon size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="nav-tile__title block text-sm font-semibold leading-tight truncate">
                {item.label}
              </span>
              {item.hint && (
                <span className="nav-tile__hint block text-[11px] leading-snug truncate">
                  {item.hint}
                </span>
              )}
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** Mobile "Más" sheet: tracking, settings, appearance, profile, and Colibrí install. */
function MoreMenu({
  onGo,
  onCloseSheet,
}: {
  onGo: (href: string) => (e: MouseEvent) => void;
  onCloseSheet: () => void;
}) {
  const { data, updateProfile, user, cloudStatus, forceSync } = useData();
  const [syncMsg, setSyncMsg] = useState("");
  const [syncError, setSyncError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Local draft commits on blur to avoid global state updates per keystroke
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameValue = nameDraft ?? data.profile.name;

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

      {/* Quick profile editor */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Perfil</p>
        <div className="rounded-2xl border border-line bg-surface-raised p-3 space-y-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] text-muted">Nombre</span>
            <input
              className="input-field !py-2"
              value={nameValue}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => {
                if (nameDraft !== null && nameDraft !== data.profile.name) {
                  updateProfile({ name: nameDraft });
                }
                setNameDraft(null);
              }}
              placeholder="Tu nombre"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-muted">Inicio del plan</span>
            <input
              className="input-field !py-2"
              type="date"
              value={data.profile.plan_start_date}
              onChange={(e) => updateProfile({ plan_start_date: e.target.value })}
            />
          </label>
          {user?.email && (
            <p className="text-[11px] text-subtle truncate">Sesión: {user.email}</p>
          )}
        </div>
      </section>

      {/* Standalone Colibrí install */}
      <section className="space-y-2">
        <p className="text-xs font-semibold text-ink px-0.5">Asistente Colibrí</p>
        <div className="nav-menu-group rounded-2xl border border-primary/35 overflow-hidden">
          <InstallColibriAction variant="menu-tile" onOpened={onCloseSheet} />
        </div>
      </section>
    </div>
  );
}
