export const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'OTHER'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
