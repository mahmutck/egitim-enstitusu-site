/**
 * Payment providers. Bank transfer needs no provider: the registrant sees the bank details and a
 * reference code, and the team marks the registration as paid in the admin panel.
 *
 * Adding card payments later (iyzico, PayTR…):
 *  1. Implement `startCardPayment` for the chosen provider: create the checkout session with the
 *     registration reference and amount, store the provider's token in
 *     `registrations.payment_reference`, and return the hosted payment page URL.
 *  2. Implement `handlePaymentCallback`: verify the provider's signature, then call
 *     `markRegistrationPaid` with the provider name.
 *  3. Enable `card` in PAYMENT_METHODS (app/registration/shared.ts) and add the provider's secret
 *     keys as worker secrets.
 */

import type { PaymentMethod } from "../app/registration/shared";

export type PaymentStart =
  | { kind: "transfer" }
  | { kind: "redirect"; url: string };

export type PaymentRegistration = { id: number; reference: string; amount: number; email: string; fullName: string };

export async function startPayment(method: PaymentMethod, registration: PaymentRegistration): Promise<PaymentStart> {
  if (method === "transfer") return { kind: "transfer" };
  return startCardPayment(registration);
}

async function startCardPayment(_registration: PaymentRegistration): Promise<PaymentStart> {
  throw new Error("Kartla ödeme henüz etkin değil.");
}

/** Provider callback endpoint: /api/payments/callback/<provider>. Not active until a provider is connected. */
export async function handlePaymentCallback(_request: Request, provider: string): Promise<Response> {
  return Response.json({ ok: false, message: `Ödeme sağlayıcısı bağlı değil: ${provider}` }, { status: 501 });
}
