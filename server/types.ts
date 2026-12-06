export type MerchantType = 'PRIVATE' | 'GOVERNMENT';
export type KycStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type PaymentChannel = 'MPESA_STK' | 'MPESA_C2B' | 'VISA' | 'MASTERCARD';
export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REVERSED' | 'REFUNDED';
export type UserRole = 'MERCHANT' | 'COMPLIANCE_ADMIN';

export interface UserAccount {
  id: string;
  email: string;
  password: string;
  name: string;
  role: UserRole;
  merchantId?: string;
}

export interface KycFileMeta {
  id: string;
  merchantId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface Merchant {
  id: string;
  businessName: string;
  merchantType: MerchantType;
  registrationNumber: string;
  kraPin: string;
  contactEmail: string;
  contactPhone: string;
  settlementAccount: string;
  paybillNumber?: string;
  supportedRails?: PaymentChannel[];
  kycDocuments: string[];
  kycFiles?: KycFileMeta[];
  kycStatus: KycStatus;
  merchantStatus: KycStatus;
  consentAccepted: boolean;
  createdAt: string;
}

export interface GatewayTrace {
  endpoint: string;
  requestPayload: Record<string, unknown>;
  responsePayload: Record<string, unknown>;
  callbackPayload?: Record<string, unknown>;
}

export interface Transaction {
  id: string;
  reference: string;
  merchantId: string;
  merchantName: string;
  channel: PaymentChannel;
  amountKes: number;
  customerPhoneOrCard: string;
  status: TransactionStatus;
  providerRef: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  gatewayTrace?: GatewayTrace;
}

export interface Settlement {
  id: string;
  merchantId: string;
  merchantName: string;
  grossKes: number;
  feeKes: number;
  netKes: number;
  transactionCount: number;
  status: 'SETTLED' | 'PENDING_RECONCILIATION';
  settledAt: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  action: string;
  entity: string;
  details: string;
  timestamp: string;
}
