import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Colibrí Finanzas — Cada centavo cuenta. Tu dinero bajo control.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

function loadOfficialLogoDataUri(): string {
  const buf = readFileSync(
    join(process.cwd(), "public", "icons", "colibri-mark-light.png")
  );
  return `data:image/png;base64,${buf.toString("base64")}`;
}

export default function OpenGraphImage() {
  const logoSrc = loadOfficialLogoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 64px",
          background: "#ffffff",
          color: "#191919",
          fontFamily: "system-ui, -apple-system, sans-serif",
          border: "1px solid rgba(25,25,25,0.1)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "54px",
                height: "54px",
                borderRadius: "12px",
                background: "#f7f6f3",
                border: "1px solid rgba(25, 25, 25, 0.14)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "4px",
              }}
            >
              <img
                src={logoSrc}
                alt=""
                width={44}
                height={44}
                style={{ objectFit: "contain" }}
              />
            </div>
            <span
              style={{
                fontSize: "26px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#191919",
              }}
            >
              Colibrí Finanzas
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(25, 25, 25, 0.16)",
              background: "#f7f6f3",
              color: "#191919",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            Guatemala · Q y US$
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "40px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              maxWidth: "780px",
            }}
          >
            <div
              style={{
                fontSize: "72px",
                fontWeight: 700,
                lineHeight: 0.98,
                letterSpacing: "-0.04em",
                color: "#191919",
                display: "flex",
                flexWrap: "wrap",
              }}
            >
              CADA CENTAVO CUENTA
            </div>
            <div
              style={{
                fontSize: "34px",
                fontStyle: "italic",
                lineHeight: 1.25,
                color: "#191919",
              }}
            >
              Tu dinero bajo control. Con solo hablar o tomar una foto.
            </div>
          </div>

          <img
            src={logoSrc}
            alt=""
            width={220}
            height={220}
            style={{ objectFit: "contain", flexShrink: 0 }}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(25,25,25,0.12)",
            paddingTop: "22px",
            fontSize: "20px",
            color: "#55534e",
          }}
        >
          <div style={{ display: "flex", gap: "28px" }}>
            <span style={{ color: "#191919", fontWeight: 600 }}>14 días gratis</span>
            <span>Sin claves bancarias</span>
            <span>Tarjeta o transferencia 0%</span>
          </div>
          <span style={{ color: "#191919", fontWeight: 600 }}>
            finanzas-colibri.vercel.app
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
