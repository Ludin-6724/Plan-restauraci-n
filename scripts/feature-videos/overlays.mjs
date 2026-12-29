/**
 * Recording-only visual overlays injected via `page.addInitScript`
 * (never part of the production app bundle).
 * Tuned for the Papel (Notion light) theme: crisp dark ink touch ripples
 * and a high-contrast floating voice dictation pill so muted mobile videos
 * communicate touch and voice actions unmistakably.
 */
export const OVERLAY_INIT_SCRIPT = `
(() => {
  const ensureHost = () => {
    let host = document.getElementById("__colibri_rec_overlay");
    if (host) return host;
    host = document.createElement("div");
    host.id = "__colibri_rec_overlay";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483646;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;";
    document.body.appendChild(host);

    const style = document.createElement("style");
    style.textContent = \`
      nextjs-portal, [data-nextjs-toast], [data-nextjs-dialog-overlay] {
        display: none !important;
      }
      @keyframes __colibriTapRing {
        0% { transform: translate(-50%, -50%) scale(0.42); opacity: 0.9; }
        100% { transform: translate(-50%, -50%) scale(1.65); opacity: 0; }
      }
      @keyframes __colibriPulseBar {
        0%, 100% { transform: scaleY(0.38); }
        50% { transform: scaleY(1); }
      }
    \`;
    document.head.appendChild(style);
    return host;
  };

  window.__demoTap = (x, y) => {
    const host = ensureHost();
    const dot = document.createElement("div");
    dot.style.cssText = \`position:fixed;left:\${x}px;top:\${y}px;width:36px;height:36px;border-radius:9999px;border:2.5px solid #191919;background:rgba(25,25,25,0.14);box-shadow:0 0 0 2px rgba(255,255,255,0.7);transform:translate(-50%,-50%);animation:__colibriTapRing 520ms cubic-bezier(0.16,1,0.3,1) forwards;\`;
    host.appendChild(dot);
    setTimeout(() => dot.remove(), 560);
  };

  window.__demoVoiceBubble = (phrase, label = "Dictando a Colibrí") => {
    const host = ensureHost();
    let pill = document.getElementById("__colibri_rec_voice");
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "__colibri_rec_voice";
      host.appendChild(pill);
    }
    pill.style.cssText = "position:fixed;left:16px;right:16px;top:62px;padding:12px 14px;border-radius:16px;background:#191919;border:1px solid rgba(25,25,25,0.14);box-shadow:0 16px 36px rgba(15,15,15,0.22);color:#f7f6f3;display:flex;flex-direction:column;gap:6px;";
    pill.innerHTML = \`
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:#b0b0ac;">
        <span style="display:inline-flex;align-items:center;gap:6px;color:#ffffff;">
          <span style="display:inline-flex;align-items:center;gap:2px;height:12px;">
            <i style="width:2.5px;height:12px;background:#22c55e;border-radius:2px;display:block;animation:__colibriPulseBar 520ms infinite;"></i>
            <i style="width:2.5px;height:9px;background:#22c55e;border-radius:2px;display:block;animation:__colibriPulseBar 420ms 120ms infinite;"></i>
            <i style="width:2.5px;height:12px;background:#22c55e;border-radius:2px;display:block;animation:__colibriPulseBar 480ms 220ms infinite;"></i>
          </span>
          \${label}
        </span>
        <span>Voz IA</span>
      </div>
      <div style="font-size:13.5px;font-weight:600;line-height:1.35;color:#ffffff;">«\${phrase}»</div>
    \`;
  };

  window.__demoHideVoiceBubble = () => {
    document.getElementById("__colibri_rec_voice")?.remove();
  };

  // Inject overlay styles immediately on every page load so Next.js dev badges stay hidden even in no-tap scenes
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => ensureHost(), { once: true });
  } else {
    ensureHost();
  }
})();
`;

/**
 * Renders a crisp, fictional Guatemalan supermarket thermal receipt PNG
 * ("Supermercado La Torre · Total Q185.50 · BAC •••• 4512") over warm Papel paper
 * so Gemini Vision OCR reads a genuine image with zero personal data.
 */
export async function generateFictionalReceiptPng(browser, outputPath) {
  const context = await browser.newContext({
    viewport: { width: 420, height: 580 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const todayIso = new Date().toISOString().slice(0, 10);

  await page.setContent(`
    <!doctype html>
    <html lang="es">
      <body style="margin:0;background:#f3f2ee;display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:'Courier New',monospace;">
        <div style="width:330px;background:#ffffff;color:#191919;padding:24px 22px;border-radius:10px;border:1px solid rgba(25,25,25,0.1);box-shadow:0 12px 30px rgba(15,15,15,0.1);">
          <div style="text-align:center;border-bottom:1px dashed #8a9099;padding-bottom:12px;">
            <div style="font-size:17px;font-weight:700;letter-spacing:0.5px;">SUPERMERCADO LA TORRE</div>
            <div style="font-size:11px;color:#55534e;margin-top:3px;">Sucursal Zona 10 · Ciudad de Guatemala</div>
            <div style="font-size:11px;color:#55534e;">Fecha: ${todayIso} · Caja 04</div>
          </div>
          <div style="padding:14px 0;border-bottom:1px dashed #8a9099;font-size:12px;line-height:1.75;">
            <div style="display:flex;justify-content:space-between;"><span>Café tostado grano 450g</span><span>Q64.00</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Frutas y verduras frescas</span><span>Q58.50</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Pan artesanal y lácteos</span><span>Q63.00</span></div>
          </div>
          <div style="padding:12px 0;border-bottom:1px dashed #8a9099;">
            <div style="display:flex;justify-content:space-between;font-size:16px;font-weight:700;">
              <span>TOTAL PAGADO</span>
              <span>Q185.50</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#55534e;margin-top:4px;">
              <span>Tarjeta BAC Credomatic</span>
              <span>•••• 4512</span>
            </div>
          </div>
          <div style="padding-top:10px;text-align:center;font-size:10.5px;color:#615f59;">
            Comprobante de demostración · Sin validez fiscal
          </div>
        </div>
      </body>
    </html>
  `);

  await page.screenshot({ path: outputPath, type: "png" });
  await context.close();
}

/**
 * Renders a fictional Guatemalan mobile banking statement screenshot PNG
 * for BAC Clásica •••• 4512 (dual-currency GTQ + USD balances, payment due, cut-off)
 * so StatementScannerModal OCR parses genuine banking UI with zero personal data.
 */
export async function generateFictionalStatementPng(browser, outputPath) {
  const context = await browser.newContext({
    viewport: { width: 420, height: 640 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  await page.setContent(`
    <!doctype html>
    <html lang="es">
      <body style="margin:0;background:#f4f5f7;color:#191919;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif;padding:24px;">
        <div style="background:#ffffff;border:1px solid rgba(25,25,25,0.1);border-radius:16px;padding:20px;box-shadow:0 8px 24px rgba(15,15,15,0.06);">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ecebe7;padding-bottom:14px;margin-bottom:16px;">
            <div>
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#c81e1e;">BAC Credomatic · Banca Móvil</div>
              <div style="font-size:18px;font-weight:700;margin-top:2px;">Tarjeta BAC Clásica</div>
              <div style="font-size:12px;color:#615f59;margin-top:2px;">Terminación •••• 4512 · Estado de cuenta</div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
            <div style="background:#f7f6f3;border-radius:12px;padding:12px;">
              <div style="font-size:11px;color:#615f59;">Saldo actual Quetzales</div>
              <div style="font-size:20px;font-weight:800;margin-top:4px;color:#191919;">Q 2,480.00</div>
              <div style="font-size:11px;color:#55534e;margin-top:4px;">Pago de contado: Q 2,150.00</div>
              <div style="font-size:11px;color:#615f59;">Pago mínimo: Q 245.00</div>
            </div>
            <div style="background:#f7f6f3;border-radius:12px;padding:12px;">
              <div style="font-size:11px;color:#615f59;">Saldo actual Dólares</div>
              <div style="font-size:20px;font-weight:800;margin-top:4px;color:#191919;">US$ 95.00</div>
              <div style="font-size:11px;color:#55534e;margin-top:4px;">Pago de contado: US$ 95.00</div>
              <div style="font-size:11px;color:#615f59;">Pago mínimo: US$ 15.00</div>
            </div>
          </div>

          <div style="border-top:1px solid #ecebe7;padding-top:14px;font-size:12.5px;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;"><span style="color:#615f59;">Límite de crédito</span><strong>Q 12,000.00</strong></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#615f59;">Disponible actual</span><strong style="color:#15803d;">Q 8,783.75</strong></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#615f59;">Día de corte</span><strong>Día 18 de cada mes</strong></div>
            <div style="display:flex;justify-content:space-between;"><span style="color:#615f59;">Fecha límite de pago</span><strong>Día 10 de cada mes</strong></div>
          </div>

          <div style="margin-top:18px;padding-top:10px;border-top:1px dashed #d4d3ce;text-align:center;font-size:10.5px;color:#787774;">
            Captura ficticia de demostración · Ana Morales
          </div>
        </div>
      </body>
    </html>
  `);

  await page.screenshot({ path: outputPath, type: "png" });
  await context.close();
}
