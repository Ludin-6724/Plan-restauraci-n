import type { Metadata } from "next";
import { PaymentCancelledView } from "@/features/finance-saas/components/PaymentCancelledView";

export const metadata: Metadata = {
  title: "Pago cancelado · Colibrí Finanzas",
  description: "El pago fue cancelado sin cargos en Colibrí Finanzas.",
};

export default function PaymentCancelledPage() {
  return <PaymentCancelledView />;
}
