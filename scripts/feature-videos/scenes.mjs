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

async function tapLocator(page, locator, { scrollIfNeeded = true } = {}) {
  await locator.waitFor({ state: "visible", timeout: 20_000 });
  if (scrollIfNeeded) {
    const initialBox = await locator.boundingBox();
    const isInsideDialog = await locator
      .evaluate((el) => Boolean(el.closest("dialog[open]")))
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
  await page.waitForTimeout(280);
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
      await page.waitForTimeout(1600);
    } else {
      await page.waitForTimeout(1600);
    }
    return;
  }
}

export const FEATURE_VIDEO_SCENES = [
  {
    id: "receipt-photo",
    clearAiThread: true,
    captions: [
      { start: "00:00.000", end: "00:03.200", text: "Abre Colibrí y adjunta la foto de tu ticket." },
      { start: "00:03.200", end: "00:06.800", text: "La IA lee Supermercado La Torre · Q185.50 con BAC." },
      { start: "00:06.800", end: "00:10.500", text: "Queda registrado y actualiza tu dinero libre al instante." },
    ],
    run: async ({ page, baseUrl, receiptPngPath, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(450);

      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn, { scrollIfNeeded: false });

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(450);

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
    captions: [
      { start: "00:00.000", end: "00:03.400", text: "Dicta tu pago recurrente con tus propias palabras." },
      { start: "00:03.400", end: "00:07.000", text: "«Pago internet de Q295 cada día 10 con BI Monetaria»." },
      { start: "00:07.000", end: "00:10.500", text: "Queda programado en Compromisos con recordatorio automático." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=suscripciones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(450);

      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn, { scrollIfNeeded: false });

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });

      const phrase = "Pago internet de Q295 cada día 10 con BI Monetaria";
      await page.evaluate((p) => window.__demoVoiceBubble?.(p), phrase);
      await page.waitForTimeout(1150);

      await composer.fill(phrase);
      await page.waitForTimeout(350);
      await page.evaluate(() => window.__demoHideVoiceBubble?.());

      await submitComposer(page, composer);
      await confirmDraftIfNeeded(page);

      await page.keyboard.press("Escape");
      await page.waitForTimeout(1400);
    },
  },
  {
    id: "debt-payment",
    clearAiThread: true,
    speedFactor: 0.85,
    maxDurationSec: 13.5,
    captions: [
      { start: "00:00.000", end: "00:03.500", text: "Revisa tus deudas pendientes: Juan · Q1,500.00." },
      { start: "00:03.500", end: "00:07.800", text: "Dile a Colibrí: «Le aboné Q500 a Juan desde BI Monetaria»." },
      { start: "00:07.800", end: "00:12.500", text: "El saldo baja a Q1,000.00 y descuenta tu banco sin duplicar gastos." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=deudas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(600);

      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn, { scrollIfNeeded: false });

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });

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
    id: "investments",
    speedFactor: 0.9,
    maxDurationSec: 12.5,
    posterAtSec: 5.5,
    captions: [
      { start: "00:00.000", end: "00:03.600", text: "Separa tus inversiones del efectivo diario y mide cuánto te dejan al mes." },
      { start: "00:03.600", end: "00:07.400", text: "Plazo Fijo BI Q10,000 · +Q75/mes con historial de últimos 6 meses." },
      { start: "00:07.400", end: "00:11.000", text: "Revisa tu avance de recuperación de capital y cada activo productivo." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=inversiones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Frame the 4-KPI cashflow summary (+Q495/mes real pace & Q14,800 invested)
      await page.waitForTimeout(2100);

      // 2. Smoothly frame Plazo Fijo BI 9% (+Q75.00 this month, Q10,000 invested, ROI)
      const plazoFijoHeading = page.locator("h3", { hasText: /Plazo Fijo BI/i }).first();
      await smoothScrollToLocator(page, plazoFijoHeading, { offsetTop: 128, durationMs: 580 });
      await page.waitForTimeout(1600);

      // 3. Expand the 6-month monthly breakdown bars on Plazo Fijo BI 9%
      const breakdownBtn = page
        .locator("button:visible", { hasText: /Desglose mensual/i })
        .first();
      await tapLocator(page, breakdownBtn);
      await page.waitForTimeout(450);
      await smoothScrollToLocator(page, breakdownBtn, { offsetTop: 340, durationMs: 480 });
      await page.waitForTimeout(2100);

      // 4. Smoothly scroll to the productive asset card showing payback progress & months to recover
      const coffeeHeading = page
        .locator("h3", { hasText: /Equipo cafetería oficina/i })
        .first();
      if (await coffeeHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, coffeeHeading, { offsetTop: 128, durationMs: 620 });
        await page.waitForTimeout(2200);
      }

      // 5. Reveal the monthly investment movements ledger at bottom
      const ledgerHeading = page
        .locator("h3", { hasText: /Movimientos de inversiones/i })
        .first();
      if (await ledgerHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, ledgerHeading, { offsetTop: 92, durationMs: 560 });
        await page.waitForTimeout(1600);
      }
    },
  },
  {
    id: "reports",
    speedFactor: 0.9,
    maxDurationSec: 12.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.400", text: "Mira tu capital actual, deudas y tu dinero libre a 30 días." },
      { start: "00:03.400", end: "00:07.200", text: "Abre Análisis y compara 6 meses de ingresos, gastos y flujo neto." },
      { start: "00:07.200", end: "00:11.200", text: "Explora tus 6 categorías a color en la dona sin armar hojas de cálculo." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Establishing shot: Capital actual + Libre 30d badge + Monthly summary
      await page.waitForTimeout(1600);

      // 2. Switch to "Análisis y gráficas"
      const analisisBtn = page
        .locator("button:visible", { hasText: /Análisis y gráficas/i })
        .first();
      await tapLocator(page, analisisBtn);
      await page.waitForTimeout(450);

      // 3. Smoothly frame "Flujo de los últimos 6 meses" bar + net polyline chart
      const flowHeading = page
        .locator("h2", { hasText: /Flujo de los últimos 6 meses/i })
        .first();
      await smoothScrollToLocator(page, flowHeading, { offsetTop: 72, durationMs: 560 });
      await page.waitForTimeout(1700);

      // Tap a prior month pill to demonstrate live interactive readout
      const monthPills = page.locator(
        '[aria-label="Seleccionar mes en la gráfica"] button'
      );
      if ((await monthPills.count()) >= 5) {
        await tapLocator(page, monthPills.nth(3));
        await page.waitForTimeout(1400);
      }

      // 4. Smoothly frame "Distribución de gastos" (6-color SVG Donut + 6 categories)
      const donutHeading = page
        .locator("h2", { hasText: /Distribución de gastos/i })
        .first();
      await smoothScrollToLocator(page, donutHeading, { offsetTop: 72, durationMs: 620 });
      await page.waitForTimeout(1700);

      // Highlight the 2nd category slice directly on the SVG donut without navigating away
      const donutSlices = page.locator(
        'svg[aria-label*="Distribución de gastos"] circle'
      );
      if ((await donutSlices.count()) >= 3) {
        const slice = donutSlices.nth(2);
        const svgBox = await page
          .locator('svg[aria-label*="Distribución de gastos"]')
          .first()
          .boundingBox();
        if (svgBox) {
          await page.evaluate(
            ([x, y]) => {
              if (typeof window.__demoTap === "function") window.__demoTap(x, y);
            },
            [Math.round(svgBox.x + svgBox.width * 0.25), Math.round(svgBox.y + svgBox.height * 0.65)]
          );
          await page.waitForTimeout(90);
        }
        await slice.dispatchEvent("click");
        await page.waitForTimeout(2100);
      } else {
        await page.waitForTimeout(1800);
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
      { start: "00:03.800", end: "00:08.000", text: "Ve cuántos meses e intereses ahorras y en qué orden liquidarlas." },
      { start: "00:08.000", end: "00:12.000", text: "En Reparto y Gasto simula tu ingreso para saber cuánto apartar cada quincena." },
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

      // 1. Brief establishing view of Plan IA 3-tab header + Etapa 2/6 roadmap
      await page.waitForTimeout(1300);

      // 2. Open "Salida de deudas" (Avalancha vs. Bola de nieve)
      const debtPlanTab = page
        .locator('button[role="tab"]', { hasText: /Salida de deudas/i })
        .first();
      await tapLocator(page, debtPlanTab);
      await page.waitForTimeout(450);

      const strategyGroup = page
        .locator('[aria-label="Estrategia de pago de deudas"]')
        .first();
      await smoothScrollToLocator(page, strategyGroup, { offsetTop: 120, durationMs: 480 });
      await page.waitForTimeout(1200);

      // Compare Bola de nieve -> back to Avalancha + bump extra monthly payment to +Q2,000
      const snowballBtn = page
        .locator("button:visible", { hasText: /^Bola de nieve$/i })
        .first();
      await tapLocator(page, snowballBtn);
      await page.waitForTimeout(950);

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

      // 3. Smoothly frame the Accelerated vs. Minimums trajectory curve & payoff schedule
      const curveLabel = page.locator("text=Trayectoria del saldo total").first();
      await smoothScrollToLocator(page, curveLabel, { offsetTop: 76, durationMs: 560 });
      await page.waitForTimeout(2100);

      // 4. Switch to "Reparto y Gasto" to show paycheck waterfall allocation simulator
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
      await page.waitForTimeout(2400);
    },
  },
  {
    id: "card-scanner",
    speedFactor: 0.72,
    maxDurationSec: 13.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.600", text: "Abre Captura en tu tarjeta y sube tu estado de cuenta en Q y US$." },
      { start: "00:03.600", end: "00:08.000", text: "El escáner IA lee Q2,480 + US$95, pago de contado, mínimo y fecha de corte." },
      { start: "00:08.000", end: "00:12.000", text: "Confirma en un toque y tu tarjeta queda actualizada al instante." },
    ],
    run: async ({ page, baseUrl, statementPngPath, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=tarjetas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);

      // Pre-frame the Tarjetas de crédito section (BAC Clásica ••••4512) before recording starts
      const cardsHeading = page
        .locator("h2", { hasText: /Tarjetas de crédito/i })
        .first();
      if (await cardsHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, cardsHeading, { offsetTop: 120, durationMs: 0 });
      }
      await page.waitForTimeout(250);

      await startRecording();
      await page.waitForTimeout(850);

      // Tap the "Captura" button directly inside the BAC Clásica card
      const bacCard = page
        .locator("div, section, article")
        .filter({ hasText: /BAC Clásica/i })
        .filter({ hasText: /Corte día/i })
        .last();
      const cardScanBtn = bacCard
        .locator("button:visible", { hasText: /^Captura$/i })
        .first();
      if (await cardScanBtn.isVisible().catch(() => false)) {
        await tapLocator(page, cardScanBtn);
      } else {
        const fallbackScanBtn = page
          .locator("button:visible", { hasText: /^Captura$/i })
          .last();
        await tapLocator(page, fallbackScanBtn);
      }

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

      // Re-frame the updated BAC Clásica card (now Q2,480.00 + US$95.00)
      if (await cardsHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, cardsHeading, { offsetTop: 120, durationMs: 380 });
      }
      await page.waitForTimeout(2400);
    },
  },
  {
    id: "receivables",
    speedFactor: 0.78,
    maxDurationSec: 13.5,
    posterFromEndSec: 0.6,
    captions: [
      { start: "00:00.000", end: "00:03.400", text: "Lleva aparte lo que clientes o amigos te deben en Por cobrar." },
      { start: "00:03.400", end: "00:07.800", text: "Toca Abono 50% para registrar Q1,200.00 directo a BI Monetaria." },
      { start: "00:07.800", end: "00:12.000", text: "Tu saldo pendiente se actualiza al instante: restan Q1,200.00 (50%)." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=cobrar`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Top executive summary: Q3,000.00 por cobrar + 30d coverage bar
      await page.waitForTimeout(1150);

      // 2. Smoothly scroll to Estudio Norte card (+Q2,400.00)
      const clientHeading = page
        .locator("h3", { hasText: /Estudio Norte/i })
        .first();
      await smoothScrollToLocator(page, clientHeading, { offsetTop: 128, durationMs: 480 });
      await page.waitForTimeout(950);

      // 3. Open "Registrar cobro" modal
      const collectBtn = page
        .locator("button:visible", { hasText: /Registrar cobro/i })
        .first();
      await tapLocator(page, collectBtn);

      const dialog = page.locator("dialog[open]").first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(600);

      // 4. Tap "Abono 50%" and show green preview (+Q1,200 a BI Monetaria · Restan Q1,200)
      const halfPreset = dialog
        .locator("button:visible", { hasText: /Abono 50%/i })
        .first();
      await tapLocator(page, halfPreset);
      await page.waitForTimeout(1150);

      // 5. Confirm collection
      const confirmBtn = dialog
        .locator("button:visible", { hasText: /Confirmar cobro/i })
        .first();
      await tapLocator(page, confirmBtn);
      await confirmBtn.waitFor({ state: "hidden", timeout: 20_000 }).catch(() => {});

      // 6. If Income Autopilot modal opens ("Entraron Q1,200.00"), show briefly then dismiss to reveal updated 50% card
      const skipAutopilotBtn = page
        .locator('dialog[open] button:visible', { hasText: /Omitir por ahora/i })
        .first();
      const autopilotOpened = await skipAutopilotBtn
        .waitFor({ state: "visible", timeout: 4_000 })
        .then(() => true)
        .catch(() => false);
      if (autopilotOpened) {
        await page.waitForTimeout(950);
        await tapLocator(page, skipAutopilotBtn);
        await page
          .locator("dialog[open]")
          .first()
          .waitFor({ state: "hidden", timeout: 10_000 })
          .catch(() => {});
      }

      // 7. Frame settled Estudio Norte card showing 50% green progress bar & Q1,200 remaining
      await page.waitForTimeout(300);
      if (await clientHeading.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, clientHeading, { offsetTop: 128, durationMs: 380 });
      }
      await page.waitForTimeout(2300);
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
      { start: "00:07.600", end: "00:11.200", text: "Revisa gastos variables, cobros esperados y saldos líquidos en un solo panel." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();

      // 1. Brief start on Inicio, then scroll directly to the Payment Radar card
      await page.waitForTimeout(750);
      const radarHeading = page
        .locator("h2", { hasText: /Radar de pagos y tarjetas/i })
        .first();
      await smoothScrollToLocator(page, radarHeading, { offsetTop: 80, durationMs: 580 });
      // Hold so Vence hoy (red), En 2d (yellow), and En 3d (yellow) badges are unmistakable
      await page.waitForTimeout(2600);

      // 2. Scroll slightly up to "Cierre semanal sugerido" card and tap "Revisar en 2 min →"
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
      // Show Pagos próximos 7 días + Gastos variables por confirmar (Energía eléctrica) + Cobros esperados
      await page.waitForTimeout(2300);

      // 3. Smoothly scroll inside the weekly close drawer to show Cobros esperados + Saldos líquidos
      await smoothScrollContainer(page, "dialog[open] .overflow-y-auto", 320, 620);
      await page.waitForTimeout(2500);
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

      // 1. Establishing shot: Included Calendar gift banner + monthly summary + colored month grid
      await page.waitForTimeout(1600);

      // 2. Toggle SaaS quick filter: Pagos y cobros -> Todo
      const paymentsFilterBtn = page
        .locator("button:visible", { hasText: /^Pagos y cobros$/i })
        .first();
      if (await paymentsFilterBtn.isVisible().catch(() => false)) {
        await tapLocator(page, paymentsFilterBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(1150);
      }

      const allFilterBtn = page
        .locator("button:visible", { hasText: /^Todo$/i })
        .first();
      if (await allFilterBtn.isVisible().catch(() => false)) {
        await tapLocator(page, allFilterBtn, { scrollIfNeeded: false });
        await page.waitForTimeout(700);
      }

      // 3. Smoothly reveal Day Agenda showing personal events + projected payments together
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
      await page.waitForTimeout(1650);

      // 4. Scroll back up and tap "Nuevo evento" to schedule a real reminder (0 AI quota)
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

      // 5. Frame the updated Day Agenda showing the newly created event + existing payments
      const createdEvent = page.locator("text=Cita con contador").first();
      if (await createdEvent.isVisible().catch(() => false)) {
        await smoothScrollToLocator(page, createdEvent, {
          offsetTop: 150,
          durationMs: 520,
        });
      } else {
        await smoothScrollToY(page, 460, 520);
      }
      await page.waitForTimeout(2200);
    },
  },
];

export const HERO_REEL_CAPTIONS = [
  { start: "00:00.000", end: "00:03.800", text: "1. Toma foto a un ticket y Colibrí registra el gasto." },
  { start: "00:03.800", end: "00:07.600", text: "2. Dicta tus pagos recurrentes con tu voz en segundos." },
  { start: "00:07.600", end: "00:11.400", text: "3. Registra abonos a deudas sin duplicar gastos." },
  { start: "00:11.400", end: "00:15.000", text: "4. Ve 6 meses de flujo y tus categorías con claridad total." },
];
