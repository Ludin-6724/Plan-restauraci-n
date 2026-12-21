# Playbook de Opciones · Método Cardona + Regla de ≥ 15 DTE

Fuente de verdad para el motor determinista en `features/options-trading/engine/cardona-playbook.ts`, `setup-engine.ts` y `combined-verdict.ts`.

> **Regla de arquitectura:** la IA solo transcribe hechos visibles del gráfico y de la tabla de Interactive Brokers. **Nunca recomienda ni califica.** Toda la evaluación, el bloqueo por DTE y el tamaño de posición se calculan de forma determinista en TypeScript.

---

## 1. Orden de decisión (no se invierte)

1. **Zona (gráfico diario + hora):** ¿el precio está en zona cara (techo, lejos sobre el PM40) o en zona barata (piso, sobre PM40/PM100/PM200)?
2. **Vela cerrada (gráfico de 1H):** ¿la vela final confirma la señal con volumen? Nunca se compra una vela en formación.
3. **Filtro de mercado (SPY) y calendario:** antes de un Call en acciones se mira el SPY diario; antes de cualquier trade se revisan Fed (FOMC), IPC, empleo y resultados dentro de la vida del contrato.
4. **Tabla de opciones (mínimo 15 DTE):** se filtra liquidez, Theta/Delta, IV y costo contra el riesgo máximo. **Una cadena perfecta sin señal en el gráfico no es un trade.**

---

## 2. Tu regla personal: mínimo 15 días al vencimiento (DTE)

Los apuntes del seminario permiten 7–15 DTE para señales cortas y opciones baratas OTM ($0.25–$0.30). **Tu regla fija un piso duro de 15 DTE en todos los horizontes**, respaldado por los estudios de plazo corto:

- Comprar opciones sueltas de 0–1 DTE o muy OTM promedió **−11,3%** por operación (iPresage 2020–2025) y concentra la mayor pérdida minorista (Gayda et al., 2024).
- A menos de 14 días el Gamma se acelera y el bid-ask en contratos de centavos puede consumir 15–20% al entrar.

| Señal / Reloj | Horizonte en la app | Vencimiento a capturar |
|---|---|---|
| Primera vela roja, caída al PM40, ruptura 1H (1–3 días) | `INTRADAY` (Rápido) | **15–21 DTE** |
| Hanger diario, piso fuerte, techo fuerte (2–5 días) | `SHORT` (Corto) | **15–21 DTE** |
| Hanger semanal (2–4 semanas) | `SWING` | **22–35 DTE** |
| Ruptura de PM200 en el diario (2–4 meses) | `SWING` | **45–90 DTE** |

---

## 3. Las 6 señales evaluadas por el motor

### Puts (bajistas)
1. **Hanger en techo (`HANGER_PUT`):** precio lejos y por encima del PM40 (zona cara), vela roja con cola superior ≥ 2× el cuerpo borrando ~4 velas verdes, volumen ~2× la anterior, cerca de techo. Compra con la hora cerrada (~15:57 NY).
2. **Primera vela roja + ruptura del piso del gap (`FIRST_RED_PUT`):** apertura 9:30–10:15 con vela roja/hanger y cierre de la hora (11:00) bajo el piso del gap.
   - **2B (bajo PM40 y PM20 < PM40):** entrada limpia, puede calificar **A**.
   - **2A (canal alcista):** limitada a grado **B** por riesgo de rebote al tocar PM20/PM40.
3. **Techo fuerte en el diario (`STRONG_CEILING_PUT`):** en el diario, PM200 sobre PM100 con velas abajo, o techo de máximos con hanger.

### Calls (alcistas)
4. **Caída normal al PM40 (`PM40_PULLBACK_CALL`):** PM20 > PM40 en la hora y PM100 > PM200 en el diario; 2–3 rojas rompen PM20 sin romper PM40; martillo verde y vela verde de volumen que cierra sobre el techo del canal corto. **Bloqueado si las rojas del diario rompen el PM200.**
5. **Ruptura del techo (`CEILING_BREAKOUT_CALL`):** viene de una caída hacia los promedios, aparece martillo verde y una vela verde final de volumen cierra sobre el techo trazado.
6. **Piso fuerte en el diario (`STRONG_FLOOR_CALL`):** diario con PM100 > PM200 tocando PM100/PM200 con martillo verde y confirmación verde en la hora.

> **Filtro del SPY:** si el ticker no es SPY y el SPY diario está ≥ 4% por encima de su PM40 y cerró rojo, **todos los Calls quedan bloqueados**.

---

## 4. Plantilla de gráfico estándar

- **1H (Señal):** ~60–100 velas japonesas, **PM20**, **PM40**, **Volumen**. Opcionales (suman confluencia extra): **Bollinger (20, 2)** y **MFI (14)**.
- **Diario (Contexto):** **PM100**, **PM200**, **PM40** y **Volumen** con etiquetas visibles.
- **SPY Diario (Filtro):** cuando operas acciones individuales al alza.

---

## 5. Matriz de veredicto combinado (Gráfico × Cadena × Riesgo)

| Setup \ Cadena | VERDE | ÁMBAR | ROJO |
|---|---|---|---|
| **Grado A** | Operar (spread obligatorio si la opción simple supera tu riesgo) | Solo Spread | No operar |
| **Grado B** | Spread con **½ riesgo** | Solo papel | No operar |
| **Grado C / Sin señal** | **No operar** | No operar | No operar |

---

## 6. Reglas de cuenta pequeña ($500) y salidas

- **Preset $500:** riesgo máximo **$25/trade (5%)**, pérdida diaria **$50**, semanal **$100**, modo conservador **100% prima**, máximo **2 contratos**, bloqueo emocional activo.
- **Orden limitada en el Mid:** nunca Market ni perseguir el Ask.
- **Salida escalonada (método):**
  - **Puts:** 30% al +30%, 60% al +60%, 10% al +100% *(ponderado 55% si cumplen los 3 trozos)*.
  - **Calls:** 50% al +50%, 40% al +80%, 10% al +100% *(ponderado 67% si cumplen los 3 trozos)*.
- **Salida por vela:** put sale con martillo verde o verde de volumen que rompe techo; call sale con roja que rompe el piso del gap/canal.
- **Salida por tiempo:** si en 5 días hábiles el subyacente no recorrió la mitad del objetivo, cierra.
- **Bitácora obligatoria:** anotar *todas* las operaciones (incluyendo descartadas y las que salen en pérdida) hasta reunir **≥ 20 trades cerrados por setup** para medir la expectativa real en R.
