import { ImageResponse } from "next/og";

export const alt = "Colibrí Finanzas — Tu liquidez real en Q y US$";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "#0c0e11",
          color: "#f2f4f7",
          fontFamily: "system-ui, -apple-system, sans-serif",
          border: "1px solid rgba(242,244,247,0.1)",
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
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "#1b1f26",
                border: "1px solid rgba(242, 244, 247, 0.22)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#f2f4f7",
                fontSize: "22px",
                fontWeight: 700,
              }}
            >
              C
            </div>
            <span
              style={{
                fontSize: "26px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#f2f4f7",
              }}
            >
              Colibrí Finanzas
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(242, 244, 247, 0.18)",
              background: "#14171c",
              color: "#d4dae3",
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
            flexDirection: "column",
            gap: "20px",
            maxWidth: "980px",
          }}
        >
          <div
            style={{
              fontSize: "64px",
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
              color: "#f2f4f7",
              display: "flex",
              flexWrap: "wrap",
            }}
          >
            Deja de adivinar cuánto te queda libre este mes.
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.45,
              color: "#a4adb9",
            }}
          >
            Dicta un gasto en 5 segundos o sube una captura bancaria. Tarjetas bimoneda,
            cuentas por cobrar y liquidez real a 30 días.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(242,244,247,0.12)",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#919ba8",
          }}
        >
          <div style={{ display: "flex", gap: "28px" }}>
            <span style={{ color: "#f2f4f7", fontWeight: 600 }}>14 días gratis</span>
            <span>Sin contraseñas bancarias</span>
            <span>Tarjeta o transferencia 0%</span>
          </div>
          <span style={{ color: "#d4dae3", fontWeight: 600 }}>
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
