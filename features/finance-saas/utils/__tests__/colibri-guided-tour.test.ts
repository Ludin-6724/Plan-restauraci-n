import { describe, expect, it } from "vitest";
import {
  buildGuidedPostSaveFollowUp,
  buildGuidedStepIntro,
  classifySavedGuidedItem,
  COLIBRI_GUIDE_TOPICS,
  COLIBRI_PRIVACY_NOTE,
  getColibriGuideTopic,
  matchGuidedStepTransitionIntent,
} from "../colibri-guided-tour";

describe("colibri-guided-tour", () => {
  it("opens Step 1 (liquid) with confidentiality assurance and clear capital prompt", () => {
    const intro = buildGuidedStepIntro("liquid", "Lionel");
    expect(intro).toContain("Lionel");
    expect(intro).toContain(COLIBRI_PRIVACY_NOTE);
    expect(intro).toMatch(/cuentas bancarias/i);
  });

  it("after saving cash (auto-executed or confirmed), asks about bank accounts with privacy note and stays in liquid step", () => {
    const saved = classifySavedGuidedItem({
      receiptTitle: "Cuenta guardada · Efectivo",
      undoKind: "FINANCE_ACCOUNT_CREATED",
    });
    expect(saved.kind).toBe("liquid_cash");

    const followUp = buildGuidedPostSaveFollowUp("liquid", saved);
    expect(followUp).not.toBeNull();
    expect(followUp!.message).toMatch(/cuentas bancarias \(monetarias o de ahorro\)/i);
    expect(followUp!.message).toContain(COLIBRI_PRIVACY_NOTE);
    expect(followUp!.message).toMatch(/Listo con cuentas/i);
  });

  it("supports multi-account, multi-card, and multi-obligation loops without premature step jumps", () => {
    const bankSaved = classifySavedGuidedItem({
      operationType: "FINANCE_ACCOUNT",
      accountType: "checking",
      receiptTitle: "Cuenta guardada · Banrural",
    });
    expect(bankSaved.kind).toBe("liquid_bank");
    expect(buildGuidedPostSaveFollowUp("liquid", bankSaved)?.message).toMatch(
      /otra cuenta/i
    );

    const cardSaved = classifySavedGuidedItem({
      operationType: "FINANCE_ACCOUNT",
      accountType: "credit_card",
      receiptTitle: "Tarjeta guardada · BI Visa ••••3383",
    });
    const cardFollowUp = buildGuidedPostSaveFollowUp("card", cardSaved);
    expect(cardFollowUp?.markCardAdded).toBe(true);
    expect(cardFollowUp?.message).toMatch(/otra tarjeta de crédito/i);

    const debtSaved = classifySavedGuidedItem({
      operationType: "FINANCE_DEBT",
      receiptTitle: "Deuda registrada · Banrural",
    });
    expect(buildGuidedPostSaveFollowUp("obligations", debtSaved)?.message).toMatch(
      /Guía rápida de Colibrí/i
    );
  });

  it("detects explicit zero-quota step-completion phrases without intercepting numeric amounts", () => {
    expect(matchGuidedStepTransitionIntent("liquid", "ya terminé con mis cuentas")).toBe("card");
    expect(matchGuidedStepTransitionIntent("liquid", "no tengo más cuentas")).toBe("card");
    expect(matchGuidedStepTransitionIntent("liquid", "Tengo 4500 en Banrural")).toBeNull();
    expect(matchGuidedStepTransitionIntent("card", "no tengo tarjetas")).toBe("obligations");
    expect(matchGuidedStepTransitionIntent("obligations", "listo, ver guía")).toBe("guide");
  });

  it("provides all 6 interactive Colibri Finanzas guide topics including Calendario", () => {
    expect(COLIBRI_GUIDE_TOPICS.map((t) => t.id)).toEqual([
      "patrimonio",
      "operaciones",
      "deudas",
      "calendario",
      "inversiones",
      "plan_ia",
    ]);
    expect(getColibriGuideTopic("patrimonio").body).toMatch(/Patrimonio neto/i);
    expect(getColibriGuideTopic("patrimonio").videoId).toBe("reports");
    expect(getColibriGuideTopic("operaciones").body).toMatch(/Operaciones diarias/i);
    expect(getColibriGuideTopic("operaciones").videoId).toBe("receipt-photo");
    expect(getColibriGuideTopic("deudas").body).toMatch(/Deudas/i);
    expect(getColibriGuideTopic("deudas").videoId).toBe("debt-payment");
    expect(getColibriGuideTopic("calendario").body).toMatch(/Calendario integrado/i);
    expect(getColibriGuideTopic("calendario").videoId).toBe("calendar-gift");
    expect(getColibriGuideTopic("inversiones").body).toMatch(/Inversiones/i);
    expect(getColibriGuideTopic("inversiones").videoId).toBe("investments");
    expect(getColibriGuideTopic("plan_ia").body).toMatch(/Plan con IA/i);
    expect(getColibriGuideTopic("plan_ia").videoId).toBe("plan-ia");
  });

  it("adapts post-save follow-ups when user already registered a bank account and confirms exact saved balance", () => {
    const cashSaved = classifySavedGuidedItem({
      receiptTitle: "Cuenta guardada · Efectivo",
      undoKind: "FINANCE_ACCOUNT_CREATED",
    });

    const followUp = buildGuidedPostSaveFollowUp("liquid", cashSaved, {
      hasBank: true,
      hasCash: true,
      savedDetail: "Saldo Q350.00",
      privacyAlreadyShown: true,
    });

    expect(followUp).not.toBeNull();
    expect(followUp!.message).toContain("Efectivo");
    expect(followUp!.message).toContain("Saldo Q350.00");
    // Must NOT ask from scratch "¿Tienes cuentas bancarias?" or repeat the full privacy blurb
    expect(followUp!.message).toMatch(/otra cuenta bancaria/i);
    expect(followUp!.message).not.toContain(COLIBRI_PRIVACY_NOTE);
  });

  it("renders sequential 1..6 guide numbering with updated app terminology and neutral Spanish", () => {
    const guideIntro = buildGuidedStepIntro("guide", "Ana");
    expect(guideIntro).toContain("6 temas");
    expect(guideIntro).toMatch(/Inicio y capital/i);
    expect(guideIntro).toMatch(/notas de voz/i);
    expect(guideIntro).toMatch(/Plan IA/i);
    expect(guideIntro).not.toMatch(/\bpisto\b/i);

    COLIBRI_GUIDE_TOPICS.forEach((topic, idx) => {
      expect(topic.body.startsWith(`**${idx + 1}. `)).toBe(true);
      expect(topic.body).not.toMatch(/\bpisto\b/i);
    });

    expect(getColibriGuideTopic("operaciones").body).toMatch(/notas de voz/i);
    expect(getColibriGuideTopic("operaciones").body).toMatch(/0 cuota/i);
    expect(getColibriGuideTopic("plan_ia").body).toMatch(/Plan IA/i);
  });
});
