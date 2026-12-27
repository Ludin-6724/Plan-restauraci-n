import { z } from "zod";
import {
  SAAS_CANCEL_REASON_CODES,
  SAAS_FOLLOWUP_STATUSES,
  SAAS_WOULD_RETURN_OPTIONS,
} from "../types";

export const cancelSubscriptionBodySchema = z
  .object({
    reasonCode: z.enum(SAAS_CANCEL_REASON_CODES).optional().default("skipped"),
    reasonDetail: z.string().trim().max(1000).optional().default(""),
    wouldReturn: z.enum(SAAS_WOULD_RETURN_OPTIONS).optional().default(""),
  })
  .strict();

export type CancelSubscriptionBodyInput = z.infer<
  typeof cancelSubscriptionBodySchema
>;

export const exitFeedbackBodySchema = z
  .object({
    reasonCode: z
      .enum(SAAS_CANCEL_REASON_CODES)
      .refine((v) => v !== "skipped", {
        message: "Selecciona un motivo principal.",
      }),
    reasonDetail: z.string().trim().max(1000).optional().default(""),
    wouldReturn: z.enum(SAAS_WOULD_RETURN_OPTIONS).optional().default(""),
  })
  .strict();

export type ExitFeedbackBodyInput = z.infer<typeof exitFeedbackBodySchema>;

export const updateCancellationFollowupSchema = z
  .object({
    status: z.enum(SAAS_FOLLOWUP_STATUSES),
    note: z.string().trim().max(500).optional().default(""),
  })
  .strict();
