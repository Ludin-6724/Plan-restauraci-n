async function smoothScrollToY(page, targetY, durationMs = 520) {
  await page.evaluate(
    ([destY, ms]) =>
      new Promise((resolve) => {
        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const clamped = Math.max(0, Math.min(maxScroll, Math.round(destY)));
        const startY = window.scrollY;
        const delta = clamped - startY;
        if (Math.abs(delta) < 2 || ms <= 0) {
          window.scrollTo(0, clamped);
          resolve();
          return;
        }
        const t0 = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - t0) / ms);
          const eased =
            t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          window.scrollTo(0, Math.round(startY + delta * eased));
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            window.scrollTo(0, clamped);
            resolve();
          }
        };
        requestAnimationFrame(step);
      }),
    [targetY, durationMs]
  );
  await page.waitForTimeout(120);
}

async function smoothScrollToLocator(
  page,
  locator,
  { offsetTop = 80, durationMs = 520 } = {}
) {
  await locator.waitFor({ state: "visible", timeout: 20_000 });
  const targetY = await locator.evaluate((el, offset) => {
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.round(rect.top + window.scrollY - offset));
  }, offsetTop);
  await smoothScrollToY(page, targetY, durationMs);
}

async function smoothScrollContainer(
  page,
  selector,
  targetTop,
  durationMs = 520
) {
  await page.evaluate(
    ([sel, destTop, ms]) =>
      new Promise((resolve) => {
        const el = document.querySelector(sel);
        if (!el) {
          resolve();
          return;
        }
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        const clamped = Math.max(0, Math.min(maxScroll, Math.round(destTop)));
        const startTop = el.scrollTop;
        const delta = clamped - startTop;
        if (Math.abs(delta) < 2 || ms <= 0) {
          el.scrollTop = clamped;
          resolve();
          return;
        }
        const t0 = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - t0) / ms);
          const eased =
            t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          el.scrollTop = Math.round(startTop + delta * eased);
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            el.scrollTop = clamped;
            resolve();
          }
        };
        requestAnimationFrame(step);
      }),
    [selector, targetTop, durationMs]
  );
  await page.waitForTimeout(120);
}

async function smoothScrollHorizontal(
  page,
  selector,
  targetLeft,
  durationMs = 540
) {
  await page.evaluate(
    ([sel, destLeft, ms]) =>
      new Promise((resolve) => {
        const el = document.querySelector(sel);
        if (!el) {
          resolve();
          return;
        }
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const clamped = Math.max(0, Math.min(maxScroll, Math.round(destLeft)));
        const startLeft = el.scrollLeft;
        const delta = clamped - startLeft;
        if (Math.abs(delta) < 2 || ms <= 0) {
          el.scrollLeft = clamped;
          resolve();
          return;
        }
        const t0 = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - t0) / ms);
          const eased =
            t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          el.scrollLeft = Math.round(startLeft + delta * eased);
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            el.scrollLeft = clamped;
            resolve();
          }
        };
        requestAnimationFrame(step);
      }),
    [selector, targetLeft, durationMs]
  );
  await page.waitForTimeout(140);
}

async function tapLocator(page, locator, { scrollIfNeeded = true } = {}) {
  await locator.waitFor({ state: "visible", timeout: 20_000 });
  if (scrollIfNeeded) {
    const initialBox = await locator.boundingBox();
    const isInsideDialog = await locator
      .evaluate((el) => Boolean(el.closest("dialog[open], [role='dialog']")))
      .catch(() => false);
    if (
      !isInsideDialog &&
      initialBox &&
      (initialBox.y < 68 || initialBox.y + initialBox.height > 780)
    ) {
      await smoothScrollToLocator(page, locator, {
        offsetTop: 260,
        durationMs: 420,
      });
    } else if (isInsideDialog) {
      await locator.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
  const box = await locator.boundingBox();
  if (box) {
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    await page.evaluate(
      ([x, y]) => {
        if (typeof window.__demoTap === "function") window.__demoTap(x, y);
      },
      [cx, cy]
    );
    await page.waitForTimeout(90);
  }
  await locator.click();
}

async function openColibriMascot(page) {
  const colibriBtn = page
    .locator(
      'button[data-tour="colibri-trigger"]:visible, button[aria-label^="Abrir asistente Colibrí"]:visible'
    )
    .first();
  await tapLocator(page, colibriBtn, { scrollIfNeeded: false });
  const composer = page.locator("[data-chat-composer]").first();
  await composer.waitFor({ state: "visible", timeout: 15_000 });
  await page.waitForTimeout(350);
  return composer;
}

async function submitComposer(page, composer) {
  const sendBtn = page.locator('button[aria-label="Enviar mensaje"]').first();
  await sendBtn.waitFor({ state: "visible", timeout: 15_000 });
  const box = await sendBtn.boundingBox();
  if (box) {
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    await page.evaluate(
      ([x, y]) => {
        if (typeof window.__demoTap === "function") window.__demoTap(x, y);
      },
      [cx, cy]
    );
    await page.waitForTimeout(90);
  }
  try {
    await sendBtn.click({ timeout: 3_000 });
  } catch {
    await composer.focus();
    await composer.press("Enter");
  }
}

async function dismissInstallBannerIfVisible(page) {
  const dismissBtn = page
    .locator('button[aria-label*="Ocultar"], button[aria-label*="Cerrar aviso"]')
    .first();
  if (await dismissBtn.isVisible().catch(() => false)) {
    await dismissBtn.click().catch(() => {});
  }
}

async function waitForPageSettled(page) {
  await page
    .locator(".animate-pulse")
    .first()
    .waitFor({ state: "hidden", timeout: 15_000 })
    .catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(320);
}

async function confirmDraftIfNeeded(page) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const stopBtn = page.locator("button", { hasText: /^Detener$/ }).first();
    await stopBtn.waitFor({ state: "visible", timeout: 8_000 }).catch(() => {});
    await stopBtn.waitFor({ state: "hidden", timeout: 38_000 }).catch(() => {});
    await page.waitForTimeout(550);

    const retryBtn = page.locator("button", { hasText: /^Reintentar$/ }).first();
    if (await retryBtn.isVisible().catch(() => false)) {
      if (attempt === 0) {
        console.log("  ↻ Transient AI error detected — retrying once…");
        await retryBtn.click();
        continue;
      }
      throw new Error("AI returned a visible error card ('Reintentar') after retry.");
    }

    const confirmBtn = page
      .locator("button", { hasText: /^Confirmar( ajuste)?$/ })
      .first();

    if (await confirmBtn.isVisible().catch(() => false)) {
      await tapLocator(page, confirmBtn, { scrollIfNeeded: false });
      await confirmBtn.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1500);
    } else {
      await page.waitForTimeout(1500);
    }
    return;
  }
}

/**
 * Ordered so read-only dashboard scenes capture pristine seeded numbers first,
 * followed by account/payables/chat/transaction flows without cross-scene interference.
 */
export const FEATURE_VIDEO_SCENES = [
  {
    id: "reports",
    speedFactor: 0.9,
    maxDurationSec: 13.5,
    posterAtSec: 6.2,
    captions: [
      { start: "00:00.000", end: "00:04.200", text: "Inicio en vivo: Capital actual, cuentas favoritas, Libre 30d y Flujo del mes." },
      { start: "00:04.200", end: "00:08.800", text: "Cambia entre Flujo 6m y la dona de Gastos por categoría en un solo toque." },
      { start: "00:08.800", end: "00:13.000", text: "Revisa tu Disponible para gastar hoy, topes mensuales y comparativa Vs. mes anterior." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Establishing shot: colored HomeKpiDeck (Capital actual + quick accounts + Libre 30d + Flujo del mes)
      await page.waitForTimeout(2100);

      // 2. Smoothly frame HomeQuickChartsCard directly on Inicio ("Flujo 6m")
      const quickCharts = page.locator("#home-quick-charts").first();
      await smoothScrollToLocator(page, quickCharts, { offsetTop: 68, durationMs: 560 });
      await page.waitForTimeout(1300);

      // Tap a prior month pill in Flujo 6m
      const monthPills = page.locator(
        '[aria-label="Seleccionar mes en la gráfica"] button'
      );
      if ((await monthPills.count()) >= 5) {
        await tapLocator(page, monthPills.nth(3));
        await page.waitForTimeout(1150);
      }

      // Switch to Gastos tab (6-color SVG Donut)
      const gastosTab = page
        .locator('[aria-label="Cambiar gráfica en Inicio"] button[role="tab"]', {
          hasText: /^Gastos$/i,
        })
        .first();
      await tapLocator(page, gastosTab, { scrollIfNeeded: false });
      await page.waitForTimeout(1750);

      // 3. Smoothly frame DailyPulseAndBudgetsCard ("Disponible para gastar hoy" + Topes del mes)
      const dailyHeading = page
        .locator("text=Disponible para gastar hoy")
        .first();
      await smoothScrollToLocator(page, dailyHeading, { offsetTop: 84, durationMs: 600 });
      await page.waitForTimeout(2800);
    },
  },
  {
    id: "weekly-close",
    speedFactor: 0.9,
    maxDurationSec: 12.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "El Radar marca lo que vence hoy en rojo y los próximos en amarillo." },
      { start: "00:03.800", end: "00:07.600", text: "Abre el Cierre semanal sugerido para cuadrar tu semana en 2 min." },
      { start: "00:07.600", end: "00:11.600", text: "Revisa gastos variables, cobros esperados y saldos líquidos en un solo panel." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      await page.waitForTimeout(700);
      const radarHeading = page
        .locator("h2", { hasText: /Radar de pagos y tarjetas/i })
        .first();
      await smoothScrollToLocator(page, radarHeading, { offsetTop: 80, durationMs: 580 });
      await page.waitForTimeout(2500);

      const weeklyCloseBanner = page
        .locator("text=Cierre semanal sugerido")
        .first();
      if (await weeklyCloseBanner.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, weeklyCloseBanner, {
          offsetTop: 88,
          durationMs: 440,
        });
        await page.waitForTimeout(750);
      }

      const reviewBtn = page
        .locator("button:visible", { hasText: /Revisar en 2 min|Cierre semanal/i })
        .first();
      await tapLocator(page, reviewBtn);

      const dialog = page.locator("dialog[open]").first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(2300);

      await smoothScrollContainer(page, "dialog[open] .overflow-y-auto", 320, 620);
      await page.waitForTimeout(2500);
    },
  },
  {
    id: "investments",
    speedFactor: 0.9,
    maxDurationSec: 12.5,
    posterAtSec: 5.5,
    captions: [
      { start: "00:00.000", end: "00:03.600", text: "Separa tus inversiones del efectivo diario y mide cuánto te dejan al mes." },
      { start: "00:03.600", end: "00:07.600", text: "Plazo Fijo BI Q10,000 · +Q75/mes con historial de últimos 6 meses." },
      { start: "00:07.600", end: "00:11.600", text: "Revisa tu avance de recuperación de capital y cada activo productivo." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=inversiones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      await page.waitForTimeout(2000);

      const plazoFijoHeading = page.locator("h3", { hasText: /Plazo Fijo BI/i }).first();
      await smoothScrollToLocator(page, plazoFijoHeading, { offsetTop: 128, durationMs: 580 });
      await page.waitForTimeout(1550);

      const breakdownBtn = page
        .locator("button:visible", { hasText: /Desglose mensual/i })
        .first();
      await tapLocator(page, breakdownBtn);
      await page.waitForTimeout(450);
      await smoothScrollToLocator(page, breakdownBtn, { offsetTop: 340, durationMs: 480 });
      await page.waitForTimeout(2000);

      const coffeeHeading = page
        .locator("h3", { hasText: /Equipo cafetería oficina/i })
        .first();
      if (await coffeeHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, coffeeHeading, { offsetTop: 128, durationMs: 620 });
        await page.waitForTimeout(2100);
      }

      const ledgerHeading = page
        .locator("h3", { hasText: /Movimientos de inversiones/i })
        .first();
      if (await ledgerHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, ledgerHeading, { offsetTop: 92, durationMs: 560 });
        await page.waitForTimeout(1500);
      }
    },
  },
  {
    id: "plan-ia",
    speedFactor: 0.9,
    maxDurationSec: 13.0,
    posterAtSec: 6.2,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Plan IA analiza tus deudas y compara Avalancha vs. Bola de nieve." },
      { start: "00:03.800", end: "00:08.200", text: "Ve cuántos meses e intereses ahorras y en qué orden liquidarlas." },
      { start: "00:08.200", end: "00:12.400", text: "En Reparto y Gasto simula tu ingreso para saber cuánto apartar cada quincena." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=estrategia`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await page
        .locator('button[role="tab"]', { hasText: /Salida de deudas/i })
        .first()
        .waitFor({ state: "visible", timeout: 15_000 });
      await waitForPageSettled(page);
      await startRecording();

      await page.waitForTimeout(1300);

      const debtPlanTab = page
        .locator('button[role="tab"]', { hasText: /Salida de deudas/i })
        .first();
      await tapLocator(page, debtPlanTab);
      await page.waitForTimeout(450);

      const strategyGroup = page
        .locator('[aria-label="Estrategia de pago de deudas"]')
        .first();
      await smoothScrollToLocator(page, strategyGroup, { offsetTop: 120, durationMs: 480 });
      await page.waitForTimeout(1150);

      const snowballBtn = page
        .locator("button:visible", { hasText: /^Bola de nieve$/i })
        .first();
      await tapLocator(page, snowballBtn);
      await page.waitForTimeout(900);

      const avalancheBtn = page
        .locator("button:visible", { hasText: /Avalancha/i })
        .first();
      await tapLocator(page, avalancheBtn);
      await page.waitForTimeout(750);

      const extraPresets = page.locator('[aria-label="Abono extra rápido"] button');
      if ((await extraPresets.count()) >= 4) {
        await tapLocator(page, extraPresets.nth(3));
        await page.waitForTimeout(1000);
      }

      const curveLabel = page.locator("text=Trayectoria del saldo total").first();
      await smoothScrollToLocator(page, curveLabel, { offsetTop: 76, durationMs: 560 });
      await page.waitForTimeout(2000);

      await smoothScrollToY(page, 0, 480);
      const repartoTab = page
        .locator('button[role="tab"]', { hasText: /Reparto y Gasto/i })
        .first();
      await tapLocator(page, repartoTab);
      await page.waitForTimeout(450);

      const simHeading = page
        .locator("h2", { hasText: /Me ingresó dinero/i })
        .first();
      await smoothScrollToLocator(page, simHeading, { offsetTop: 76, durationMs: 520 });
      await page.waitForTimeout(2300);
    },
  },
  {
    id: "accounts-hub",
    speedFactor: 0.88,
    maxDurationSec: 13.5,
    posterAtSec: 7.4,
    captions: [
      { start: "00:00.000", end: "00:04.200", text: "Desliza tus bancos, ahorros y tarjetas bimoneda con tu deck Patrimonio en vivo." },
      { start: "00:04.200", end: "00:08.800", text: "Personaliza cada cuenta con 8 colores y marca tus favoritas con estrella." },
      { start: "00:08.800", end: "00:13.000", text: "Tus tarjetas a color y favoritas quedan listas para acceso rápido desde Inicio." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=tarjetas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Frame PatrimonioNavDeck 2x2 + Liquid Accounts Slider (BI Monetaria ocean -> Ahorro Banrural emerald -> Efectivo)
      await page.waitForTimeout(1600);

      const liquidSliderSelector =
        '[aria-label="Carrusel de cuentas en bancos, ahorros y efectivo"]';
      await smoothScrollHorizontal(page, liquidSliderSelector, 260, 580);
      await page.waitForTimeout(700);

      // Select Ahorro Banrural slide card
      const ahorroBtn = page
        .locator(`${liquidSliderSelector} button`, { hasText: /Ahorro Banrural/i })
        .first();
      if (await ahorroBtn.isVisible().catch(() => false)) {
        await tapLocator(page, ahorroBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(700);
      }

      // 2. Open AccountColorPicker on Ahorro Banrural and pick Teal -> then back to Esmeralda to show live color change
      const colorBtn = page
        .locator('button[aria-label^="Cambiar color de "]')
        .first();
      await tapLocator(page, colorBtn);
      await page.waitForTimeout(850);

      const tealPreset = page
        .locator('[aria-label="Color de la cuenta o tarjeta"] button', {
          hasText: /^Teal$/i,
        })
        .first();
      if (await tealPreset.isVisible().catch(() => false)) {
        await tapLocator(page, tealPreset, { scrollIfNeeded: false });
        await page.waitForTimeout(1200);
      }

      // Close color picker cleanly
      await tapLocator(page, colorBtn, { scrollIfNeeded: false });
      await page.waitForTimeout(350);

      // 3. Smoothly frame Credit Cards slider (BAC Clásica crimson + BI Visa Oro slate)
      const cardsHeading = page
        .locator("h2", { hasText: /Tarjetas de crédito/i })
        .first();
      await smoothScrollToLocator(page, cardsHeading, { offsetTop: 72, durationMs: 560 });
      await page.waitForTimeout(1300);

      const cardSliderSelector = '[aria-label="Carrusel de tarjetas de crédito"]';
      await smoothScrollHorizontal(page, cardSliderSelector, 240, 560);
      await page.waitForTimeout(1150);
      await smoothScrollHorizontal(page, cardSliderSelector, 0, 480);
      await page.waitForTimeout(1450);
    },
  },
  {
    id: "card-scanner",
    speedFactor: 0.72,
    maxDurationSec: 13.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Abre Captura en tu tarjeta y sube tu estado de cuenta en Q y US$." },
      { start: "00:03.800", end: "00:08.200", text: "El escáner IA lee Q2,480 + US$95, pago de contado, mínimo y fecha de corte." },
      { start: "00:08.200", end: "00:12.600", text: "Confirma en un toque y tu tarjeta queda actualizada al instante." },
    ],
    run: async ({ page, baseUrl, statementPngPath, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=tarjetas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);

      // Pre-frame the colored Credit Cards slider & detail panel (BAC Clásica selected first as favorite)
      const cardsHeading = page
        .locator("h2", { hasText: /Tarjetas de crédito/i })
        .first();
      if (await cardsHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, cardsHeading, { offsetTop: 76, durationMs: 0 });
      }
      await page.waitForTimeout(300);

      await startRecording();
      await page.waitForTimeout(1050);

      // Scroll slightly to the selected BAC Clásica detail panel and tap "Captura"
      const cardCaptureBtn = page
        .locator("button:visible", { hasText: /^Captura$/i })
        .last();
      await tapLocator(page, cardCaptureBtn);

      const dialog = page.locator("dialog[open]").first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(500);

      const fileInput = dialog.locator('input[type="file"][multiple]').first();
      await fileInput.setInputFiles(statementPngPath);
      await page.waitForTimeout(950);

      const analyzeBtn = dialog
        .locator("button:visible", { hasText: /Analizar captura/i })
        .first();
      await tapLocator(page, analyzeBtn);

      const confirmSaveBtn = dialog
        .locator("button:visible", { hasText: /Confirmar y guardar/i })
        .first();
      await confirmSaveBtn.waitFor({ state: "visible", timeout: 40_000 });
      await page.waitForTimeout(1600);

      await tapLocator(page, confirmSaveBtn);
      await dialog.waitFor({ state: "hidden", timeout: 25_000 });
      await page.waitForTimeout(350);

      if (await cardsHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, cardsHeading, { offsetTop: 76, durationMs: 420 });
      }
      await page.waitForTimeout(2400);
    },
  },
  {
    id: "payables-hub",
    speedFactor: 0.88,
    maxDurationSec: 13.0,
    posterAtSec: 6.0,
    captions: [
      { start: "00:00.000", end: "00:04.000", text: "Pagos fijos agrupa tus cuentas por estado: Pendientes, Próximos y Pagados." },
      { start: "00:04.000", end: "00:08.500", text: "Si ya anotaste el pago en Movimientos, toca Vincular sin duplicar en 1 toque." },
      { start: "00:08.500", end: "00:12.400", text: "Despliega el historial de pagos de cada compromiso cuando lo necesites." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=suscripciones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Frame the Monthly Status Progress Summary & status-grouped pending items
      await page.waitForTimeout(1850);

      // 2. Smoothly frame "Agua potable" showing the smart "Vincular sin duplicar" banner
      const linkBtn = page
        .locator("button:visible", { hasText: /Vincular sin duplicar/i })
        .first();
      await smoothScrollToLocator(page, linkBtn, { offsetTop: 320, durationMs: 540 });
      await page.waitForTimeout(1450);

      // Tap "Vincular sin duplicar" so Agua potable moves to Pagados without duplicating expenses
      await tapLocator(page, linkBtn, { scrollIfNeeded: false });
      await linkBtn.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1250);

      // 3. Scroll to "Al día / Pagados" and expand Historial on Alquiler apartamento
      const historyBtn = page
        .locator("button:visible", { hasText: /^Historial/i })
        .first();
      await smoothScrollToLocator(page, historyBtn, { offsetTop: 280, durationMs: 540 });
      await page.waitForTimeout(750);
      await tapLocator(page, historyBtn, { scrollIfNeeded: false });
      await page.waitForTimeout(2400);
    },
  },
  {
    id: "colibri-smart-chat",
    clearAiThread: true,
    speedFactor: 0.88,
    maxDurationSec: 13.5,
    posterAtSec: 4.5,
    captions: [
      { start: "00:00.000", end: "00:04.400", text: "Pregunta qué tarjeta o pago vence pronto: responde al instante con 0 cuota IA." },
      { start: "00:04.400", end: "00:09.000", text: "Abre Memoria (cerebro) para guardar tus bancos, fechas de pago o metas." },
      { start: "00:09.000", end: "00:13.000", text: "Usa la lupa para buscar en todo tu historial local en milisegundos." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(550);

      // 1. Open floating draggable Colibrí mascot
      const composer = await openColibriMascot(page);

      // 2. Tap the 0-token instant starter prompt ("¿Qué tarjeta o pago vence pronto?")
      const starterPrompt = page
        .locator("button:visible", {
          hasText: /¿Qué tarjeta o pago vence pronto\?/i,
        })
        .first();
      if (await starterPrompt.isVisible().catch(() => false)) {
        await tapLocator(page, starterPrompt, { scrollIfNeeded: false });
      } else {
        await composer.fill("¿Qué tarjeta o pago vence pronto?");
        await page.waitForTimeout(300);
        await submitComposer(page, composer);
      }

      // Wait for instant deterministic response (shows "Instantáneo · 0 cuota" and 0/500 quota)
      await page
        .locator("text=Próximos vencimientos")
        .first()
        .waitFor({ state: "visible", timeout: 12_000 })
        .catch(() => {});
      await page.waitForTimeout(2300);

      // 3. Open Memoria de Colibrí (Brain icon) to show durable facts & add one
      const memoryBtn = page
        .locator('button[aria-label="Memoria de Colibrí"]')
        .first();
      await tapLocator(page, memoryBtn, { scrollIfNeeded: false });
      await page
        .locator("text=Memoria de Colibrí")
        .first()
        .waitFor({ state: "visible", timeout: 10_000 });
      await page.waitForTimeout(1600);

      const memoryInput = page
        .locator('input[placeholder*="Mi tarjeta principal"]')
        .first();
      await memoryInput.fill("Aparto 15% de ahorro cada quincena");
      await page.waitForTimeout(450);

      const saveMemoryBtn = page
        .locator('[aria-label="Memoria personal de Colibrí"] button[type="submit"]')
        .first();
      await tapLocator(page, saveMemoryBtn, { scrollIfNeeded: false });
      await page.waitForTimeout(1300);

      // Close memory drawer
      const closeMemoryBtn = page
        .locator('button[aria-label="Cerrar memoria de Colibrí"]')
        .first();
      await tapLocator(page, closeMemoryBtn, { scrollIfNeeded: false });
      await page.waitForTimeout(400);

      // 4. Open local chat archive search bar (lupa) and filter "vence"
      const searchBtn = page
        .locator('button[aria-label="Buscar en el chat"]')
        .first();
      if (await searchBtn.isVisible().catch(() => false)) {
        await tapLocator(page, searchBtn, { scrollIfNeeded: false });
        const searchInput = page
          .locator('input[aria-label="Buscar en mensajes"]')
          .first();
        await searchInput.waitFor({ state: "visible", timeout: 8_000 });
        await searchInput.fill("Netflix");
        await page.waitForTimeout(1800);
      } else {
        await page.waitForTimeout(1400);
      }
    },
  },
  {
    id: "receipt-photo",
    clearAiThread: true,
    speedFactor: 0.85,
    maxDurationSec: 12.5,
    captions: [
      { start: "00:00.000", end: "00:03.600", text: "Toca tu Colibrí flotante y adjunta la foto de tu ticket." },
      { start: "00:03.600", end: "00:07.600", text: "La IA lee Supermercado La Torre · Q185.50 con tarjeta BAC." },
      { start: "00:07.600", end: "00:11.600", text: "Confirma en un toque y actualiza tu Libre a 30 días al instante." },
    ],
    run: async ({ page, baseUrl, receiptPngPath, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(550);

      const composer = await openColibriMascot(page);

      const fileInput = page.locator('input[type="file"][multiple]').first();
      await fileInput.setInputFiles(receiptPngPath);
      await page.waitForTimeout(950);

      await composer.fill("Registra este gasto con mi tarjeta BAC");
      await page.waitForTimeout(400);

      await submitComposer(page, composer);
      await confirmDraftIfNeeded(page);
      await page.waitForTimeout(1400);
    },
  },
  {
    id: "voice-recurring",
    clearAiThread: true,
    useFakeVoiceCapture: true,
    speedFactor: 0.72,
    maxDurationSec: 14.2,
    captions: [
      { start: "00:00.000", end: "00:04.200", text: "Graba una nota de voz estilo WhatsApp con onda en vivo y modo manos libres." },
      { start: "00:04.200", end: "00:09.200", text: "«Pago internet de Q295 cada día 10 con BI Monetaria» — transcrito en tu dispositivo." },
      { start: "00:09.200", end: "00:13.800", text: "Confirma en un toque y queda programado en Pagos fijos." },
    ],
    run: async ({
      page,
      baseUrl,
      voiceWavPath,
      voiceWavDurationMs = 5800,
      startRecording,
    }) => {
      await page.goto(`${baseUrl}/finanzas?tab=suscripciones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);

      const phrase = "Pago internet de Q295 cada día 10 con BI Monetaria";
      let usedRealVoice = false;

      await startRecording();
      await page.waitForTimeout(450);

      const composer = await openColibriMascot(page);

      const micBtn = page
        .locator('button[data-voice-control="true"]')
        .first();

      if (voiceWavPath && (await micBtn.isVisible().catch(() => false))) {
        // Quick tap (<450ms) enters real WhatsApp locked hands-free recording dock with 60fps live waveform!
        await tapLocator(page, micBtn, { scrollIfNeeded: false });

        const sendVoiceBtn = page
          .locator('button[aria-label="Enviar nota de voz"]')
          .first();
        const recorderOpened = await sendVoiceBtn
          .waitFor({ state: "visible", timeout: 6_000 })
          .then(() => true)
          .catch(() => false);

        if (recorderOpened) {
          // Hold for full spoken phrase so TinyASR transcribes every word & digit cleanly
          const recordHoldMs = Math.min(7200, Math.max(5400, voiceWavDurationMs + 350));
          await page.waitForTimeout(recordHoldMs);
          await tapLocator(page, sendVoiceBtn, { scrollIfNeeded: false });

          // Wait for TinyASR WASM transcription + AI router to finish (Detener disappears)
          const stopBtn = page.locator("button", { hasText: /^Detener$/ }).first();
          await stopBtn.waitFor({ state: "visible", timeout: 25_000 }).catch(() => {});
          await stopBtn.waitFor({ state: "hidden", timeout: 45_000 }).catch(() => {});
          await page.waitForTimeout(800);

          const enabledConfirmBtn = page
            .locator("button:not([disabled])", {
              hasText: /^Confirmar( ajuste)?$/,
            })
            .first();
          const gotReadyDraft = await enabledConfirmBtn
            .waitFor({ state: "visible", timeout: 6_000 })
            .then(() => true)
            .catch(() => false);

          if (gotReadyDraft) {
            usedRealVoice = true;
            await page.waitForTimeout(850);
            await tapLocator(page, enabledConfirmBtn, { scrollIfNeeded: false });
            await enabledConfirmBtn
              .waitFor({ state: "hidden", timeout: 15_000 })
              .catch(() => {});
            await page.waitForTimeout(1300);
          } else {
            // If TinyASR misheard a digit on synthetic audio, send a crisp follow-up correction in the same chat
            await composer.fill(phrase);
            await page.waitForTimeout(250);
            await submitComposer(page, composer);
            await confirmDraftIfNeeded(page);
            usedRealVoice = true;
          }
        }
      }

      if (!usedRealVoice) {
        await page.evaluate((p) => window.__demoVoiceBubble?.(p), phrase);
        await page.waitForTimeout(1150);
        await composer.fill(phrase);
        await page.waitForTimeout(350);
        await page.evaluate(() => window.__demoHideVoiceBubble?.());
        await submitComposer(page, composer);
        await confirmDraftIfNeeded(page);
      }

      await page.keyboard.press("Escape");
      await page.waitForTimeout(1500);
    },
  },
  {
    id: "debt-payment",
    clearAiThread: true,
    speedFactor: 0.85,
    maxDurationSec: 13.5,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Tu hub Deudas consolida tarjetas y préstamos: Juan · Q1,500.00." },
      { start: "00:03.800", end: "00:08.400", text: "Dile a Colibrí: «Le aboné Q500 a Juan desde BI Monetaria»." },
      { start: "00:08.400", end: "00:12.800", text: "El saldo baja a Q1,000.00 y descuenta tu banco sin duplicar gastos." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=deudas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(1200);

      const composer = await openColibriMascot(page);

      const phrase = "Le aboné Q500 a Juan desde BI Monetaria";
      await page.evaluate((p) => window.__demoVoiceBubble?.(p), phrase);
      await page.waitForTimeout(1050);

      await composer.fill(phrase);
      await page.waitForTimeout(350);
      await page.evaluate(() => window.__demoHideVoiceBubble?.());

      await submitComposer(page, composer);
      await confirmDraftIfNeeded(page);

      await page.keyboard.press("Escape");
      await page.waitForTimeout(450);

      const juanDebt = page.locator("text=Préstamo personal Juan").first();
      if (await juanDebt.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, juanDebt, { offsetTop: 120, durationMs: 520 });
      } else {
        await smoothScrollToY(page, 420, 520);
      }
      await page.waitForTimeout(1900);
    },
  },
  {
    id: "receivables",
    speedFactor: 0.78,
    maxDurationSec: 13.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Ve tu Dinero por cobrar directo en Inicio y abre la vista completa." },
      { start: "00:03.800", end: "00:08.400", text: "Toca Abono 50% en Estudio Norte para acreditar Q1,200 a BI Monetaria." },
      { start: "00:08.400", end: "00:12.600", text: "El progreso sube a 50% y tu capital disponible se actualiza al instante." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);

      // Pre-frame the emerald HomeReceivablesCard on Inicio
      const homeReceivables = page
        .locator('section[aria-label="Dinero por cobrar"]')
        .first();
      await smoothScrollToLocator(page, homeReceivables, { offsetTop: 76, durationMs: 0 });
      await page.waitForTimeout(250);

      await startRecording();
      await page.waitForTimeout(1350);

      // Tap "Ver todos" to jump straight to Por cobrar tab
      const viewAllBtn = homeReceivables
        .locator("button:visible", { hasText: /Ver todos/i })
        .first();
      await tapLocator(page, viewAllBtn, { scrollIfNeeded: false });

      const clientHeading = page
        .locator("h3", { hasText: /Estudio Norte/i })
        .first();
      await clientHeading.waitFor({ state: "visible", timeout: 15_000 });
      await smoothScrollToLocator(page, clientHeading, { offsetTop: 120, durationMs: 480 });
      await page.waitForTimeout(850);

      const collectBtn = page
        .locator("button:visible", { hasText: /Registrar cobro/i })
        .first();
      await tapLocator(page, collectBtn);

      const dialog = page.locator("dialog[open]").first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(550);

      const halfPreset = dialog
        .locator("button:visible", { hasText: /Abono 50%/i })
        .first();
      await tapLocator(page, halfPreset);
      await page.waitForTimeout(1050);

      const confirmBtn = dialog
        .locator("button:visible", { hasText: /Confirmar cobro/i })
        .first();
      await tapLocator(page, confirmBtn);
      await confirmBtn.waitFor({ state: "hidden", timeout: 20_000 }).catch(() => {});

      const skipAutopilotBtn = page
        .locator("dialog[open] button:visible", { hasText: /Omitir por ahora/i })
        .first();
      const autopilotOpened = await skipAutopilotBtn
        .waitFor({ state: "visible", timeout: 4_000 })
        .then(() => true)
        .catch(() => false);
      if (autopilotOpened) {
        await page.waitForTimeout(900);
        await tapLocator(page, skipAutopilotBtn);
        await page
          .locator("dialog[open]")
          .first()
          .waitFor({ state: "hidden", timeout: 10_000 })
          .catch(() => {});
      }

      await page.waitForTimeout(300);
      if (await clientHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, clientHeading, { offsetTop: 120, durationMs: 380 });
      }
      await page.waitForTimeout(2300);
    },
  },
  {
    id: "calendar-gift",
    speedFactor: 0.86,
    maxDurationSec: 12.5,
    posterFromEndSec: 0.7,
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Tu Calendario incluido gratis une pagos de tarjetas, cobros y citas." },
      { start: "00:03.800", end: "00:07.800", text: "Filtra pagos y cobros o agenda eventos con recordatorio Push 24/7." },
      { start: "00:07.800", end: "00:11.800", text: "Todo ordenado en un solo calendario y sin gastar tu cuota IA." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=calendario`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await page
        .locator("button:visible", { hasText: /Nuevo evento/i })
        .first()
        .waitFor({ state: "visible", timeout: 20_000 });
      await waitForPageSettled(page);
      await startRecording();

      await page.waitForTimeout(1500);

      const paymentsFilterBtn = page
        .locator("button:visible", { hasText: /^Pagos y cobros$/i })
        .first();
      if (await paymentsFilterBtn.isVisible().catch(() => false)) {
        await tapLocator(page, paymentsFilterBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(1100);
      }

      const allFilterBtn = page
        .locator("button:visible", { hasText: /^Todo$/i })
        .first();
      if (await allFilterBtn.isVisible().catch(() => false)) {
        await tapLocator(page, allFilterBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(650);
      }

      const agendaItem = page
        .locator("text=Reunión mensual con cliente")
        .first();
      if (await agendaItem.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, agendaItem, {
          offsetTop: 150,
          durationMs: 560,
        });
      } else {
        await smoothScrollToY(page, 460, 560);
      }
      await page.waitForTimeout(1550);

      await smoothScrollToY(page, 0, 480);
      const newEventBtn = page
        .locator("button:visible", { hasText: /Nuevo evento/i })
        .first();
      await tapLocator(page, newEventBtn, { scrollIfNeeded: false });

      const modal = page.locator('[role="dialog"][aria-label="Nuevo evento"]').first();
      await modal.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(450);

      const titleInput = modal.locator('input[type="text"]').first();
      await titleInput.fill("Cita con contador");
      await page.waitForTimeout(450);

      const finanzasCatBtn = modal
        .locator("button:visible", { hasText: /^Finanzas$/i })
        .first();
      if (await finanzasCatBtn.isVisible().catch(() => false)) {
        await tapLocator(page, finanzasCatBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(350);
      }

      const submitBtn = modal
        .locator('button[type="submit"]', { hasText: /Agendar evento/i })
        .first();
      await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(300);
      await tapLocator(page, submitBtn, { scrollIfNeeded: false });
      await modal.waitFor({ state: "hidden", timeout: 15_000 });
      await page.waitForTimeout(400);

      const createdEvent = page.locator("text=Cita con contador").first();
      if (await createdEvent.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, createdEvent, {
          offsetTop: 150,
          durationMs: 520,
        });
      } else {
        await smoothScrollToY(page, 460, 520);
      }
      await page.waitForTimeout(2100);
    },
  },
];

export const HERO_REEL_CAPTIONS = [
  { start: "00:00.000", end: "00:03.750", text: "1. Toma foto a un ticket y Colibrí registra el gasto al instante." },
  { start: "00:03.750", end: "00:07.500", text: "2. Envía notas de voz estilo WhatsApp para gastos y pagos fijos." },
  { start: "00:07.500", end: "00:11.250", text: "3. Personaliza cuentas con sliders, colores y tarjetas bimoneda." },
  { start: "00:11.250", end: "00:15.000", text: "4. Ve tu Libre a 30 días, gráficas y cupo diario en Inicio." },
];
