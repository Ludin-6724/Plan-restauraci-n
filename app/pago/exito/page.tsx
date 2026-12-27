import type { Metadata } from "next";
import { PaymentSuccessView } from "@/features/finance-saas/components/PaymentSuccessView";

export const metadata: Metadata = {
  title: "Pago confirmado · Colibrí Finanzas",
  description: "Confirmación de suscripción activa en Colibrí Finanzas.",
};

export default function PaymentSuccessPage() {
  return <PaymentSuccessView />;
}
