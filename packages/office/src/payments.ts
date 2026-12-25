export interface PaymentRequest {
  /** Comes back with the confirmation, to find the bill again. */
  reference: string;
  amountPaise: number;
  clinic: string;
  /** Where the provider sends the patient afterwards. */
  returnUrl: string;
}

/**
 * Takes money for a bill. A real provider returns the address of its own payment page, so card details never reach
 * CareCrew. Its signed message about the money then goes to `PublicLinks.confirmPayment`.
 */
export interface PaymentProvider {
  readonly name: string;
  start(payment: PaymentRequest): Promise<{ isPaid: true } | { url: string }>;
}

/** Every payment succeeds at once and no money moves. */
export class DemoPayments implements PaymentProvider {
  readonly name = 'demo';

  start(): Promise<{ isPaid: true }> {
    return Promise.resolve({ isPaid: true });
  }
}
