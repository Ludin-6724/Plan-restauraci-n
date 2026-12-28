/**
 * Recording-only visual overlays injected via `page.addInitScript`
 * (never part of the production app bundle).
 * Renders a subtle touch tap indicator and a crisp simulated voice dictation pill
 * so muted mobile videos communicate touch and voice actions unmistakably.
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
        0% { transform: translate(-50%, -50%) scale(0.45); opacity: 0.95; }
        100% { transform: translate(-50%, -50%) scale(1.65); opacity: 0; }
      }
      @keyframes __colibriPulseBar {
        0%, 100% { transform: scaleY(0.4); }
        50% { transform: scaleY(1); }
      }
    \`;
    document.head.appendChild(style);
    return host;
  };

  window.__demoTap = (x, y) => {
    const host = ensureHost();
    const dot = document.createElement("div");
    dot.style.cssText = \`position:fixed;left:\${x}px;top:\${y}px;width:36px;height:36px;border-radius:9999px;border:2.5px solid #e6eaf0;background:rgba(230,234,240,0.24);transform:translate(-50%,-50%);animation:__colibriTapRing 520ms cubic-bezier(0.16,1,0.3,1) forwards;\`;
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
    pill.style.cssText = "position:fixed;left:16px;right:16px;top:62px;padding:12px 14px;border-radius:16px;background:rgba(16,18,22,0.96);border:1px solid rgba(230,234,240,0.28);box-shadow:0 16px 36px rgba(0,0,0,0.45);color:#f3f5f8;display:flex;flex-direction:column;gap:6px;";
    pill.innerHTML = \`
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:#9aa3b2;">
        <span style="display:inline-flex;align-items:center;gap:6px;color:#e6eaf0;">
          <span style="display:inline-flex;align-items:center;gap:2px;height:12px;">
            <i style="width:2.5px;height:12px;background:#34d399;border-radius:2px;display:block;animation:__colibriPulseBar 520ms infinite;"></i>
            <i style="width:2.5px;height:9px;background:#34d399;border-radius:2px;display:block;animation:__colibriPulseBar 420ms 120ms infinite;"></i>
            <i style="width:2.5px;height:12px;background:#34d399;border-radius:2px;display:block;animation:__colibriPulseBar 480ms 220ms infinite;"></i>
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
})();
`;

/**
 * Renders a crisp, fictional Guatemalan supermarket thermal receipt PNG
 * ("Supermercado La Torre · Total Q185.50 · BAC •••• 4512") so Gemini Vision OCR
 * reads a genuine image with zero personal data.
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
      <body style="margin:0;background:#16191f;display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:'Courier New',monospace;">
        <div style="width:330px;background:#faf9f5;color:#141619;padding:24px 22px;border-radius:8px;box-shadow:0 18px 42px rgba(0,0,0,0.45);">
          <div style="text-align:center;border-bottom:1px dashed #8a9099;padding-bottom:12px;">
            <div style="font-size:17px;font-weight:700;letter-spacing:0.5px;">SUPERMERCADO LA TORRE</div>
            <div style="font-size:11px;color:#4b515c;margin-top:3px;">Sucursal Zona 10 · Ciudad de Guatemala</div>
            <div style="font-size:11px;color:#4b515c;">Fecha: ${todayIso} · Caja 04</div>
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
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#4b515c;margin-top:4px;">
              <span>Tarjeta BAC Credomatic</span>
              <span>•••• 4512</span>
            </div>
          </div>
          <div style="padding-top:10px;text-align:center;font-size:10.5px;color:#5c6370;">
            Comprobante de demostración · Sin validez fiscal
          </div>
        </div>
      </body>
    </html>
  `);

  await page.screenshot({ path: outputPath, type: "png" });
  await context.close();
}
