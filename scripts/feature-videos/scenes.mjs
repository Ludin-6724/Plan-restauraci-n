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

async function dismissInstallBannerIfVisible(page) {
  const dismissBtn = page
    .locator('button[aria-label*="Ocultar"], button[aria-label*="Cerrar aviso"]')
    .first();
  if (await dismissBtn.isVisible().catch(() => false)) {
    await dismissBtn.click().catch(() => {});
  }
}

async function confirmDraftIfNeeded(page) {
  // Wait for Gemini streaming ("Detener" button) to appear and then finish completely
  const stopBtn = page.locator("button", { hasText: /^Detener$/ }).first();
  await stopBtn.waitFor({ state: "visible", timeout: 6_000 }).catch(() => {});
  await stopBtn.waitFor({ state: "hidden", timeout: 32_000 }).catch(() => {});
  await page.waitForTimeout(500);

  const confirmBtn = page
    .locator("button", { hasText: /^Confirmar( ajuste)?$/ })
    .first();

  if (await confirmBtn.isVisible().catch(() => false)) {
    await tapLocator(page, confirmBtn);
    await confirmBtn.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(1600);
  } else {
    await page.waitForTimeout(1700);
  }
}

export const FEATURE_VIDEO_SCENES = [
  {
    id: "receipt-photo",
    captions: [
      { start: "00:00.000", end: "00:03.200", text: "Abre Colibrí y adjunta la foto de tu ticket." },
      { start: "00:03.200", end: "00:06.800", text: "La IA lee Supermercado La Torre · Q185.50 con BAC." },
      { start: "00:06.800", end: "00:10.500", text: "Queda registrado y actualiza tu dinero libre al instante." },
    ],
    run: async ({ page, baseUrl, receiptPngPath }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await page.waitForTimeout(900);

      // Open Colibrí from topbar mobile trigger
      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn);

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });
      await page.waitForTimeout(450);

      // Attach realistic receipt photo into gallery file input
      const fileInput = page.locator('input[type="file"][multiple]').first();
      await fileInput.setInputFiles(receiptPngPath);
      await page.waitForTimeout(1100);

      await composer.fill("Registra este gasto con mi tarjeta BAC");
      await page.waitForTimeout(450);

      const sendBtn = page.locator('button[aria-label="Enviar mensaje"]').first();
      await tapLocator(page, sendBtn);

      await confirmDraftIfNeeded(page);
      await page.waitForTimeout(1500);
    },
  },
  {
    id: "voice-recurring",
    captions: [
      { start: "00:00.000", end: "00:03.400", text: "Dicta tu pago recurrente con tus propias palabras." },
      { start: "00:03.400", end: "00:07.000", text: "«Pago internet de Q295 cada día 10 con BI Monetaria»." },
      { start: "00:07.000", end: "00:10.500", text: "Queda programado en Compromisos con recordatorio automático." },
    ],
    run: async ({ page, baseUrl }) => {
      await page.goto(`${baseUrl}/finanzas?tab=suscripciones`, {
        waitUntil: "networkidle",
      });
      await page.waitForTimeout(800);

      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn);

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });

      const phrase = "Pago internet de Q295 cada día 10 con BI Monetaria";
      await page.evaluate((p) => window.__demoVoiceBubble?.(p), phrase);
      await page.waitForTimeout(1200);

      await composer.fill(phrase);
      await page.waitForTimeout(450);
      await page.evaluate(() => window.__demoHideVoiceBubble?.());

      const sendBtn = page.locator('button[aria-label="Enviar mensaje"]').first();
      await tapLocator(page, sendBtn);

      await confirmDraftIfNeeded(page);

      // Close modal to reveal Compromisos updated
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1500);
    },
  },
  {
    id: "debt-payment",
    captions: [
      { start: "00:00.000", end: "00:03.200", text: "Revisa tus deudas pendientes: Juan · Q1,500.00." },
      { start: "00:03.200", end: "00:07.200", text: "Dile a Colibrí: «Le aboné Q500 a Juan desde BI Monetaria»." },
      { start: "00:07.200", end: "00:11.000", text: "El saldo baja a Q1,000.00 y descuenta tu banco sin duplicar gastos." },
    ],
    run: async ({ page, baseUrl }) => {
      await page.goto(`${baseUrl}/finanzas?tab=deudas`, {
        waitUntil: "networkidle",
      });
      await page.waitForTimeout(1100);

      const colibriBtn = page.locator('button[aria-label="Abrir asistente Colibrí"]').first();
      await tapLocator(page, colibriBtn);

      const composer = page.locator("[data-chat-composer]").first();
      await composer.waitFor({ state: "visible", timeout: 15_000 });

      const phrase = "Le aboné Q500 a Juan desde BI Monetaria";
      await page.evaluate((p) => window.__demoVoiceBubble?.(p), phrase);
      await page.waitForTimeout(1100);

      await composer.fill(phrase);
      await page.waitForTimeout(400);
      await page.evaluate(() => window.__demoHideVoiceBubble?.());

      const sendBtn = page.locator('button[aria-label="Enviar mensaje"]').first();
      await tapLocator(page, sendBtn);

      await confirmDraftIfNeeded(page);

      await page.keyboard.press("Escape");
      await page.waitForTimeout(1600);
    },
  },
  {
    id: "investments",
    captions: [
      { start: "00:00.000", end: "00:03.500", text: "Separa tu dinero productivo del efectivo diario." },
      { start: "00:03.500", end: "00:07.000", text: "Ve capital invertido, rendimiento mensual (+Q75/mes) y retorno." },
      { start: "00:07.000", end: "00:10.200", text: "Controla plazos fijos, fondos y activos productivos en un solo lugar." },
    ],
    run: async ({ page, baseUrl }) => {
      await page.goto(`${baseUrl}/finanzas?tab=inversiones`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await page.waitForTimeout(1200);

      await page.evaluate(() =>
        window.scrollTo({ top: 240, behavior: "smooth" })
      );
      await page.waitForTimeout(1800);

      await page.evaluate(() =>
        window.scrollTo({ top: 480, behavior: "smooth" })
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
      { start: "00:00.000", end: "00:03.500", text: "Mira tu capital actual y cuánto te queda libre a 30 días." },
      { start: "00:03.500", end: "00:07.200", text: "Cambia a Análisis para ver tus gráficas y categorías del mes." },
      { start: "00:07.200", end: "00:10.500", text: "Sin armar fórmulas ni hojas de cálculo." },
    ],
    run: async ({ page, baseUrl }) => {
      await page.goto(`${baseUrl}/finanzas`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1300);

      const analisisBtn = page
        .locator("button", { hasText: /Análisis/i })
        .first();
      if (await analisisBtn.isVisible().catch(() => false)) {
        await tapLocator(page, analisisBtn);
        await page.waitForTimeout(1400);
      }

      await page.evaluate(() =>
        window.scrollTo({ top: 320, behavior: "smooth" })
      );
      await page.waitForTimeout(1800);

      await page.evaluate(() =>
        window.scrollTo({ top: 640, behavior: "smooth" })
      );
      await page.waitForTimeout(1500);
    },
  },
  {
    id: "plan-ia",
    captions: [
      { start: "00:00.000", end: "00:03.800", text: "Plan IA analiza tus deudas, tasas de interés e ingresos." },
      { start: "00:03.800", end: "00:07.500", text: "Compara Avalancha vs. Bola de nieve y cuántos meses ahorras." },
      { start: "00:07.500", end: "00:11.000", text: "Así sabes exactamente qué deuda atacar primero." },
    ],
    run: async ({ page, baseUrl }) => {
      await page.goto(`${baseUrl}/finanzas?tab=estrategia`, {
        waitUntil: "networkidle",
      });
      await dismissInstallBannerIfVisible(page);
      await page.waitForTimeout(1300);

      await page.evaluate(() =>
        window.scrollTo({ top: 300, behavior: "smooth" })
      );
      await page.waitForTimeout(1900);

      await page.evaluate(() =>
        window.scrollTo({ top: 620, behavior: "smooth" })
      );
      await page.waitForTimeout(1900);

      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "smooth" })
      );
      await page.waitForTimeout(1000);
    },
  },
];

export const HERO_REEL_CAPTIONS = [
  { start: "00:00.000", end: "00:05.000", text: "1. Toma foto a un ticket y Colibrí registra el gasto." },
  { start: "00:05.000", end: "00:10.000", text: "2. Dicta tus pagos recurrentes en 5 segundos." },
  { start: "00:10.000", end: "00:15.000", text: "3. Registra abonos a tus deudas y mira tu dinero libre al día." },
];
