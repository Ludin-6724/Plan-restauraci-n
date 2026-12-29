"use client";

import { useEffect, useState } from "react";
import {
  attemptChunkErrorReload,
  isChunkLoadLikeError,
  performCleanAppReload,
} from "@/lib/boot-resilience";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (isChunkLoadLikeError(error)) {
      attemptChunkErrorReload();
    }
  }, [error]);

  const handleCleanReload = async () => {
    if (reloading) return;
    setReloading(true);
    await performCleanAppReload();
  };

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily: "system-ui, -apple-system, sans-serif",
          backgroundColor: "#141414",
          color: "#f3f4f6",
        }}
      >
        <div
          role="alert"
          style={{
            maxWidth: "360px",
            width: "100%",
            borderRadius: "16px",
            border: "1px solid #2b2f36",
            backgroundColor: "#1c1f24",
            padding: "24px",
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 8px" }}>
            No se pudo completar la carga
          </h1>
          <p
            style={{
              fontSize: "13px",
              lineHeight: 1.5,
              color: "#a1a8b3",
              margin: "0 0 18px",
            }}
          >
            La aplicación se actualizó o perdió la conexión durante la recarga. Tus datos
            están seguros.
          </p>
          <div
            style={{
              display: "flex",
              gap: "8px",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={() => retry()}
              disabled={reloading}
              style={{
                borderRadius: "10px",
                border: "1px solid #353b45",
                backgroundColor: "transparent",
                color: "#f3f4f6",
                padding: "10px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => void handleCleanReload()}
              disabled={reloading}
              style={{
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#10b981",
                color: "#052e16",
                padding: "10px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {reloading ? "Recargando…" : "Recargar página"}
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
