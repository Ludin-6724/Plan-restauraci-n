import type { BosqueOperationType } from "../types/bosque-operations";
import { parseDirectTimeReply } from "./spanish-datetime-parser";

export type LocalFollowUpAction = "confirm" | "modify" | "cancel" | "patch";

export interface BosqueLocalPatch {
  currentOptionPrice?: number;
  invalidationUnderlyingPrice?: number;
  minutes?: number;
  intensityBefore?: number;
  routineStatus?: "done" | "partial" | "skipped" | "pending";
  localTime?: string;
  allDay?: boolean;
  financeAmount?: number;
}

export interface LocalFastPathResult<TPatch = BosqueLocalPatch> {
  action: LocalFollowUpAction | null;
  patch?: TPatch;
  summary: string | null;
}

export function normalizeVoiceText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.,;!?¡¿]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Safety barrier: negations, error corrections, topic switches, or questions
 * MUST ALWAYS defer to the LLM Intent Router (`return { action: null }`).
 */
const DEFAULT_DEFER_TO_LLM_RE =
  /\b(no|not|but|pero|error|wrong|mistake|equivoc\w*|instead|en vez|mejor|sino|also|tambien|ademas|aparte|wait|espera|why|how|what|who|where|por que|como|cuanto|cual|quien|donde|que)\b/;

const DEFAULT_EDIT_IN_CHAT_RE =
  /\b(change|fix|correct|update|cambiar|cambia|corregir|corrige|modificar|modifica|editar|edita)\b/;

const SHORT_CANCEL_RE =
  /^(cancel|discard|nevermind|never mind|abort|don t save|cancelar|cancela|descartar|descarta|anular|no guardar|borrar borrador|cancelar borrador|descartar borrador)$/;

const OPEN_FORM_RE =
  /^(modify|edit|modificar|editar)$|\b(open form|manual form|edit in form|abrir formulario|en formulario|en el formulario|editar en formulario|formulario manual)\b/;

const CONFIRM_RE =
  /\b(confirm|save|yes|ok|okay|done|looks good|confirmar|confirmo|confirma|guardar|guarda|listo|correcto|aceptar|acepto|dale|si|solo eso|nada mas|es todo)\b/;

/**
 * Domain action verbs/nouns that signal a new write instruction or question -> always defer to LLM.
 */
export const BOSQUE_DOMAIN_SIGNAL_RE =
  /\b(compre|comprar|compro|cerre|cerrar|cierra|vendi|vender|ticket|tickets|opcion|opciones|trade|trades|recuerdame|recordatorio|recordatorios|alerta|alertas|reprogramar|reprograma|mover|mueve|revisa|revisar|rentable|stop|parcial|entrene|entrenar|camine|caminar|ejercicio|diario|habito|pilar|pilares|rutina|software|sesion|meta|anota|anotar|agrega|agregar|crea|crear|marca|marcar|sube|subir|captura|panico|ansiedad|crisis|libro|libros|lectura|paginas|capitulo|lei|gastado|gasto|gaste|pague|pagar|ingreso|ingresos|cobre|tarjeta|deuda|suscripcion|inversion|inversiones|dividendo|quetzales|dolares|tokens|creditos|fue|era|calendario|agenda|agendar|agendame|reunion|reuniones|cita|citas|junta|juntas|evento|eventos|llamada|llamadas|posponer|pospon|avisame|empresa|cliente|clientes|responsabilidad|responsabilidades|por hacer|tarea|tareas)\b/;

export interface InterpretFastPathOptions<TPatch> {
  activeOperationType?: BosqueOperationType | null;
  domainOperationSignalRe?: RegExp;
  extractDomainPatch?: (normalizedText: string) => {
    patch?: TPatch;
    notes: string[];
  };
  maxWords?: number;
}

function extractBosqueDefaultPatch(
  rawTranscript: string,
  normalizedText: string,
  activeOperationType?: BosqueOperationType | null
): { patch?: BosqueLocalPatch; notes: string[] } {
  if (!activeOperationType) return { notes: [] };

  // Direct technical stop price reply on active TRADE_CREATE (e.g. "$245" or "en 245.50")
  if (activeOperationType === "TRADE_CREATE") {
    const m = /^(?:a\s+|en\s+|precio\s+)?\$?\s*(\d+(?:[.,]\d{1,4})?)\s*(?:usd|dolares?)?$/i.exec(
      rawTranscript.trim()
    );
    if (m) {
      const val = Number(m[1]!.replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val <= 100_000) {
        return {
          patch: { invalidationUnderlyingPrice: val },
          notes: [`stop técnico $${val.toFixed(2)}`],
        };
      }
    }
  }

  // Direct option price reply on active TRADE_HEALTH_CHECK (e.g. "$5.10" or "5,25" or "a 4.80")
  if (activeOperationType === "TRADE_HEALTH_CHECK") {
    const m = /^(?:a\s+|en\s+|precio\s+)?\$?\s*(\d+(?:[.,]\d{1,4})?)\s*(?:usd|dolares?)?$/i.exec(
      rawTranscript.trim()
    );
    if (m) {
      const val = Number(m[1]!.replace(",", "."));
      if (Number.isFinite(val) && val >= 0 && val <= 1000) {
        return {
          patch: { currentOptionPrice: val },
          notes: [`precio opción $${val.toFixed(2)}`],
        };
      }
    }
  }

  // Direct minutes reply on active EXERCISE_LOG or WORK_SESSION (e.g. "35 min", "45 minutos")
  if (activeOperationType === "EXERCISE_LOG" || activeOperationType === "WORK_SESSION") {
    const m = /^(\d{1,3})\s*(?:m|min|mins|minuto|minutos)$/.exec(normalizedText);
    if (m) {
      const mins = Number(m[1]);
      if (Number.isInteger(mins) && mins >= 1 && mins <= 600) {
        return {
          patch: { minutes: mins },
          notes: [`${mins} minutos`],
        };
      }
    }
  }

  // Direct time or all-day reply on active CALENDAR_EVENT draft (e.g. "a las 3pm", "14:30", "todo el día")
  if (activeOperationType === "CALENDAR_EVENT") {
    const timeReply = parseDirectTimeReply(rawTranscript);
    if (timeReply) {
      return {
        patch: timeReply.allDay ? { allDay: true } : { localTime: timeReply.localTime },
        notes: [timeReply.label],
      };
    }
  }

  // Direct intensity 1..10 reply on active PANIC_LOG
  if (activeOperationType === "PANIC_LOG") {
    const m = /^(?:nivel\s+|intensidad\s+)?(\d{1,2})(?:\s*\/\s*10)?$/i.exec(normalizedText);
    if (m) {
      const val = Number(m[1]);
      if (Number.isInteger(val) && val >= 1 && val <= 10) {
        return {
          patch: { intensityBefore: val },
          notes: [`intensidad ${val}/10`],
        };
      }
    }
  }

  // Direct amount reply on active FINANCE_TX / FINANCE_RECURRING / FINANCE_INVESTMENT / FINANCE_DEBT draft (e.g. "Q85", "$120", "350.50")
  if (
    activeOperationType === "FINANCE_TX" ||
    activeOperationType === "FINANCE_RECURRING" ||
    activeOperationType === "FINANCE_INVESTMENT" ||
    activeOperationType === "FINANCE_DEBT"
  ) {
    const m = /^(?:fueron\s+|son\s+)?(?:q\.?|\$)?\s*(\d+(?:[.,]\d{1,2})?)$/i.exec(
      rawTranscript.trim()
    );
    if (m) {
      const val = Number(m[1]!.replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val <= 10_000_000) {
        return {
          patch: { financeAmount: val },
          notes: [`monto ${val.toFixed(2)}`],
        };
      }
    }
  }

  return { notes: [] };
}

/**
 * Deterministic <5ms local fast-path for short, unambiguous, negation-free
 * follow-up commands when an active draft is open.
 *
 * Returns `{ action: null }` on ANY negation, question, correction, domain verb,
 * multi-topic signal, or utterance > 6 words so the Gemini Intent Router handles it.
 */
export function interpretLocalFollowUp<TPatch = BosqueLocalPatch>(
  rawTranscript: string,
  options?: InterpretFastPathOptions<TPatch>
): LocalFastPathResult<TPatch> {
  if (rawTranscript.includes("?") || rawTranscript.includes("¿")) {
    return { action: null, summary: null };
  }

  const norm = normalizeVoiceText(rawTranscript);
  if (!norm) return { action: null, summary: null };

  const words = norm.split(" ").filter(Boolean);
  const maxWords = options?.maxWords ?? 6;

  // 1. Explicit short cancel phrases only (<= 4 words)
  if (words.length <= 4 && SHORT_CANCEL_RE.test(norm)) {
    return { action: "cancel", summary: "Borrador descartado." };
  }

  // 2. Safety barrier: negations, corrections, pivots, or questions -> ALWAYS defer to LLM
  if (DEFAULT_DEFER_TO_LLM_RE.test(norm)) {
    return { action: null, summary: null };
  }

  // 3. Domain operation verbs/nouns -> ALWAYS defer to LLM
  const domainRe = options?.domainOperationSignalRe ?? BOSQUE_DOMAIN_SIGNAL_RE;
  if (domainRe.test(norm)) {
    return { action: null, summary: null };
  }

  // 4. Utterances > 6 words -> ALWAYS defer to LLM
  if (words.length > maxWords) {
    return { action: null, summary: null };
  }

  // 5. Explicit request to open manual form
  if (OPEN_FORM_RE.test(norm)) {
    return { action: "modify", summary: "Abriendo vista manual…" };
  }

  // 6. Natural in-chat edit verbs -> defer to LLM
  if (DEFAULT_EDIT_IN_CHAT_RE.test(norm)) {
    return { action: null, summary: null };
  }

  const extracted = options?.extractDomainPatch
    ? options.extractDomainPatch(norm)
    : (extractBosqueDefaultPatch(rawTranscript, norm, options?.activeOperationType) as {
        patch?: TPatch;
        notes: string[];
      });

  const hasPatch = Boolean(extracted?.patch);
  const notes = extracted?.notes ?? [];
  const wantsConfirm = CONFIRM_RE.test(norm);

  if (wantsConfirm && (hasPatch || words.length <= 3)) {
    return {
      action: "confirm",
      patch: extracted?.patch,
      summary:
        notes.length > 0
          ? `Aplicado (${notes.join(", ")}) y confirmando…`
          : "Confirmando y guardando…",
    };
  }

  if (hasPatch) {
    const p = extracted?.patch as BosqueLocalPatch | undefined;
    const autoConfirm =
      options?.activeOperationType === "CALENDAR_EVENT" &&
      Boolean(p?.localTime || p?.allDay);
    return {
      action: autoConfirm ? "confirm" : "patch",
      patch: extracted?.patch,
      summary: autoConfirm
        ? `Agendando (${notes.join(", ")})…`
        : notes.length > 0
          ? `Actualizado: ${notes.join(", ")}.`
          : "Actualizado.",
    };
  }

  return { action: null, summary: null };
}
