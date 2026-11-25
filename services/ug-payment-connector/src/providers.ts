export type PaymentProvider = "mtn" | "airtel" | "interswitch";
export type MessagingProvider = "africastalking" | "egosms";

export class ProviderAdapterNotAcceptedError extends Error {
  constructor(provider: string) {
    super("Provider adapter has not passed the Uganda merchant-contract acceptance gate: " + provider);
    this.name = "ProviderAdapterNotAcceptedError";
  }
}

export interface ProviderOperation {
  referenceId: string;
  amountUgx: number;
  currency: "UGX";
  msisdn: string;
  description?: string;
}

export interface PaymentProviderAdapter {
  validatePayee(msisdn: string): Promise<{ eligible: boolean; providerReference?: string }>;
  collect(input: ProviderOperation): Promise<{ providerReference: string; status: "pending" }>;
  disburse(input: ProviderOperation): Promise<{ providerReference: string; status: "pending" }>;
  getStatus(referenceId: string): Promise<{
    referenceId: string;
    providerReference: string;
    amountUgx: number;
    currency: "UGX";
    status: "pending" | "succeeded" | "failed";
  }>;
}

export interface MessagingProviderAdapter {
  sendSms(input: { referenceId: string; recipientMsisdn: string; message: string }): Promise<{
    providerMessageId: string;
    status: "accepted";
  }>;
}

const acceptedPayments = new Map<PaymentProvider, PaymentProviderAdapter>();
const acceptedMessaging = new Map<MessagingProvider, MessagingProviderAdapter>();

export function registerAcceptedPaymentAdapter(provider: PaymentProvider, adapter: PaymentProviderAdapter): void {
  if (acceptedPayments.has(provider)) throw new Error("Payment adapter already registered: " + provider);
  acceptedPayments.set(provider, adapter);
}

export function registerAcceptedMessagingAdapter(provider: MessagingProvider, adapter: MessagingProviderAdapter): void {
  if (acceptedMessaging.has(provider)) throw new Error("Messaging adapter already registered: " + provider);
  acceptedMessaging.set(provider, adapter);
}

export function getAcceptedAdapter(provider: PaymentProvider): PaymentProviderAdapter {
  const adapter = acceptedPayments.get(provider);
  if (!adapter) throw new ProviderAdapterNotAcceptedError(provider);
  return adapter;
}

export function assertMessagingAdapterAccepted(provider: MessagingProvider): void {
  if (!acceptedMessaging.has(provider)) throw new ProviderAdapterNotAcceptedError(provider);
}

export function providerReadiness(): Record<string, boolean> {
  return {
    mtn: acceptedPayments.has("mtn"),
    airtel: acceptedPayments.has("airtel"),
    interswitch: acceptedPayments.has("interswitch"),
    africastalking: acceptedMessaging.has("africastalking"),
    egosms: acceptedMessaging.has("egosms")
  };
}
