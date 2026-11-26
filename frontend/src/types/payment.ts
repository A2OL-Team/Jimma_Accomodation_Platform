export type PaymentMethod = 'TELEBIRR' | 'CBE_BIRR' | 'BANK_TRANSFER' | 'CASH' | 'OTHER';
export type PaymentStatus = 'PENDING' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
export type FeeSettlementStatus = 'PENDING' | 'PAID' | 'WAIVED';

export interface SubmitPaymentProofResponse {
  paymentId: number;
  uuid: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  referenceNumber: string | null;
  paidAt: string | null;
  reservationStatus: string;
  hasReceipt: boolean;
}

export interface PlatformFeeRecord {
  id: number;
  reservationId: number;
  hotelId: number;
  feeAmount: string | number;
  currency: string;
  status: FeeSettlementStatus;
  settlementRef: string | null;
  settledAt: string | null;
  settledById: number | null;
  notes: string | null;
  createdAt: string;
}
