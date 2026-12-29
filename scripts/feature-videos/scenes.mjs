async function tapLocator(page, locator) {
  await locator.waitFor({ state: "visible", timeout: 20_000 });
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
  // Wait for any loading skeleton (`animate-pulse`) to disappear before starting recording
  await page
    .locator(".animate-pulse")
    .first()
    .waitFor({ state: "hidden", timeout: 15_000 })
    .catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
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
      await tapLocator(page, confirmBtn);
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
      await tapLocator(page, colibriBtn);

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
      await tapLocator(page, colibriBtn);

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
    captions: [
      { start: "00:00.000", end: "00:03.200", text: "Revisa tus deudas pendientes: Juan · Q1,500.00." },
      { start: "00:03.200", end: "00:07.200", text: "Dile a Colibrí: «Le aboné Q500 a Juan desde BI Monetaria»." },
      { start: "00:07.200", end: "00:11.000", text: "El saldo baja a Q1,000.00 y descuenta tu banco sin duplicar gastos." },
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
      await tapLocator(page, colibriBtn);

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
      await page.waitForTimeout(600);
      await page.evaluate(() =>
        window.scrollTo({ top: 380, behavior: "smooth" })
      );
      await page.waitForTimeout(1500);
    },
  },
  {
    id: "investments",
    captions: [
      { start: "00:00.000", end: "00:03.500", text: "Separa tu dinero productivo del efectivo diario." },
      { start: "00:03.500", end: "00:07.000", text: "Ve capital invertido, rendimiento mensual (+Q75/mes) y retorno." },
      { start: "00:07.000", end: "00:10.200", text: "Controla plazos fijos, fondos y activos productivos en un solo lugar." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=inversiones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(900);

      await page.evaluate(() =>
        window.scrollTo({ top: 260, behavior: "smooth" })
      );
      await page.waitForTimeout(1800);

      await page.evaluate(() =>
        window.scrollTo({ top: 520, behavior: "smooth" })
      );
      await page.waitForTimeout(1800);

      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "smooth" })
      );
      await page.waitForTimeout(1200);
    },
  },
  {
    id: "reports",
    captions: [
      { start: "00:00.000", end: "00:03.500", text: "Mira tu capital actual, deudas y dinero libre a 30 días." },
      { start: "00:03.500", end: "00:07.200", text: "Cambia a Análisis para ver 6 meses de flujo y tus 6 categorías." },
      { start: "00:07.200", end: "00:10.500", text: "Gráficas claras y limpias sin armar hojas de cálculo." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(900);

      const analisisBtn = page
        .locator("button:visible", { hasText: /Análisis/i })
        .first();
      if (await analisisBtn.isVisible().catch(() => false)) {
        await tapLocator(page, analisisBtn);
        await page.waitForTimeout(1200);
      }

      await page.evaluate(() =>
        window.scrollTo({ top: 360, behavior: "smooth" })
      );
      await page.waitForTimeout(2000);

      await page.evaluate(() =>
        window.scrollTo({ top: 760, behavior: "smooth" })
      );
      await page.waitForTimeout(1700);
    },
  },
  {
    id: "plan-ia",
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Plan IA analiza tus deudas, tasas de interés e ingresos." },
      { start: "00:03.800", end: "00:07.500", text: "Compara Avalancha vs. Bola de nieve y cuántos meses ahorras." },
      { start: "00:07.500", end: "00:11.000", text: "Así sabes exactamente qué deuda atacar primero." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=estrategia`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await page
        .locator("button", { hasText: /Ruta y Coach/i })
        .first()
        .waitFor({ state: "visible", timeout: 15_000 })
        .catch(() => {});
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(900);

      await page.evaluate(() =>
        window.scrollTo({ top: 320, behavior: "smooth" })
      );
      await page.waitForTimeout(1900);

      await page.evaluate(() =>
        window.scrollTo({ top: 640, behavior: "smooth" })
      );
      await page.waitForTimeout(1900);

      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "smooth" })
      );
      await page.waitForTimeout(1000);
    },
  },
  {
    id: "card-scanner",
    captions: [
      { start: "00:00.000", end: "00:03.500", text: "Sube una captura de tu banca móvil (en Q y US$)." },
      { start: "00:03.500", end: "00:07.500", text: "El escáner IA lee saldo, pago de contado, mínimo y fecha de corte." },
      { start: "00:07.500", end: "00:11.500", text: "Revisas los valores y actualizas tu tarjeta en un toque." },
    ],
    run: async ({ page, baseUrl, statementPngPath, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=tarjetas`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(600);

      const scanBtn = page
        .locator("button:visible", { hasText: /^Captura$/i })
        .first();
      await tapLocator(page, scanBtn);

      const dialog = page.locator('dialog[open], [role="dialog"]').first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(550);

      const fileInput = dialog.locator('input[type="file"][multiple]').first();
      await fileInput.setInputFiles(statementPngPath);
      await page.waitForTimeout(850);

      const analyzeBtn = dialog
        .locator("button:visible", { hasText: /Analizar captura/i })
        .first();
      await tapLocator(page, analyzeBtn);

      const confirmSaveBtn = dialog
        .locator("button:visible", { hasText: /Confirmar y guardar/i })
        .first();
      await confirmSaveBtn.waitFor({ state: "visible", timeout: 38_000 });
      await page.waitForTimeout(1600);

      await tapLocator(page, confirmSaveBtn);
      // Wait for the entire scanner modal to close after PATCH + overview reload completes
      await dialog.waitFor({ state: "hidden", timeout: 25_000 });
      await page.waitForTimeout(500);
      await page.evaluate(() =>
        window.scrollTo({ top: 460, behavior: "smooth" })
      );
      await page.waitForTimeout(1600);
    },
  },
  {
    id: "receivables",
    captions: [
      { start: "00:00.000", end: "00:03.400", text: "Lleva aparte lo que clientes o amigos te deben." },
      { start: "00:03.400", end: "00:07.200", text: "Registra un abono parcial o cobro total en dos toques." },
      { start: "00:07.200", end: "00:10.800", text: "El dinero entra directo a tu banco y actualiza tu saldo por cobrar." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas?tab=cobrar`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(800);

      const collectBtn = page
        .locator("button:visible", { hasText: /Registrar cobro/i })
        .first();
      await tapLocator(page, collectBtn);

      const dialog = page.locator('dialog[open], [role="dialog"]').first();
      await dialog.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(700);

      const halfPreset = dialog
        .locator("button:visible", { hasText: /Abono 50%/i })
        .first();
      if (await halfPreset.isVisible().catch(() => false)) {
        await tapLocator(page, halfPreset);
        await page.waitForTimeout(800);
      }

      const confirmBtn = dialog
        .locator("button:visible", { hasText: /Confirmar cobro/i })
        .first();
      await tapLocator(page, confirmBtn);
      // Wait for the modal to close after collection request finishes so the settled state is shown
      await dialog.waitFor({ state: "hidden", timeout: 20_000 });
      await page.waitForTimeout(1700);
    },
  },
  {
    id: "weekly-close",
    captions: [
      { start: "00:00.000", end: "00:03.600", text: "El Radar marca lo que vence hoy en rojo y los próximos en amarillo." },
      { start: "00:03.600", end: "00:07.400", text: "Abre el Cierre semanal sugerido para cuadrar tu semana en 2 min." },
      { start: "00:07.400", end: "00:11.000", text: "Confirma variables y cobros pendientes sin dejar cabos sueltos." },
    ],
    run: async ({ page, baseUrl, startRecording }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await dismissInstallBannerIfVisible(page);
      await waitForPageSettled(page);
      await startRecording();
      await page.waitForTimeout(800);

      await page.evaluate(() =>
        window.scrollTo({ top: 380, behavior: "smooth" })
      );
      await page.waitForTimeout(1600);

      const reviewBtn = page
        .locator("button:visible", { hasText: /Revisar en 2 min|Cierre semanal/i })
        .first();
      if (await reviewBtn.isVisible().catch(() => false)) {
        await tapLocator(page, reviewBtn);
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
          const scroller =
            document.querySelector('dialog[open] .overflow-y-auto') ??
            document.querySelector('dialog[open], [role="dialog"]');
          if (scroller) scroller.scrollTo({ top: 220, behavior: "smooth" });
        });
        await page.waitForTimeout(1600);
      } else {
        await page.evaluate(() =>
          window.scrollTo({ top: 720, behavior: "smooth" })
        );
        await page.waitForTimeout(1800);
      }
    },
  },
];

export const HERO_REEL_CAPTIONS = [
  { start: "00:00.000", end: "00:03.800", text: "1. Toma foto a un ticket y Colibrí registra el gasto." },
  { start: "00:03.800", end: "00:07.600", text: "2. Dicta tus pagos recurrentes con tu voz en segundos." },
  { start: "00:07.600", end: "00:11.400", text: "3. Registra abonos a deudas sin duplicar gastos." },
  { start: "00:11.400", end: "00:15.000", text: "4. Ve 6 meses de flujo y tus categorías con claridad total." },
];
