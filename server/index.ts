import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AuditLog,
  KycStatus,
  Merchant,
  PaymentChannel,
  Settlement,
  Transaction,
  TransactionStatus,
} from './types';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 4000;

// In-memory mocked datastore (seeded for live interview demo)
const merchants: Merchant[] = [
  {
    id: 'MRC-1001',
    businessName: 'Nairobi Water & Sewerage Co.',
    merchantType: 'GOVERNMENT',
    registrationNumber: 'GOV-NWC-2019',
    kraPin: 'P051234567A',
    contactEmail: 'revenue@nairobiwater.go.ke',
    contactPhone: '+254711223344',
    settlementAccount: 'CBK-0100293847',
    kycDocuments: ['Gazette_Notice.pdf', 'KRA_PIN_Cert.pdf', 'Signatory_ID.pdf'],
    kycStatus: 'APPROVED',
    consentAccepted: true,
    createdAt: '2026-11-28T09:15:00+03:00',
  },
  {
    id: 'MRC-1002',
    businessName: 'Savannah Mart Retail Ltd',
    merchantType: 'PRIVATE',
    registrationNumber: 'PVT-884920',
    kraPin: 'P051998877B',
    contactEmail: 'finance@savannahmart.co.ke',
    contactPhone: '+254722334455',
    settlementAccount: 'KCB-1102938475',
    kycDocuments: ['CR12_Certificate.pdf', 'Business_Permit.pdf', 'Director_ID.pdf'],
    kycStatus: 'PENDING',
    consentAccepted: true,
    createdAt: '2026-12-03T14:20:00+03:00',
  },
  {
    id: 'MRC-1003',
    businessName: 'Huduma e-Services Portal',
    merchantType: 'GOVERNMENT',
    registrationNumber: 'GOV-HUD-2021',
    kraPin: 'P051000111Z',
    contactEmail: 'payments@huduma.go.ke',
    contactPhone: '+254733445566',
    settlementAccount: 'CBK-0100887766',
    kycDocuments: ['Ministry_Authorization.pdf', 'PSP_Compliance_Signoff.pdf'],
    kycStatus: 'APPROVED',
    consentAccepted: true,
    createdAt: '2026-12-01T10:00:00+03:00',
  },
];

const transactions: Transaction[] = [
  {
    id: 'TXN-9001',
    reference: 'AP-20261204-001',
    merchantId: 'MRC-1001',
    merchantName: 'Nairobi Water & Sewerage Co.',
    channel: 'MPESA_STK',
    amountKes: 2450,
    customerPhoneOrCard: '+254704344030',
    status: 'COMPLETED',
    providerRef: 'SL49K8M2P1',
    idempotencyKey: 'idem-9001',
    createdAt: '2026-12-04T09:10:00+03:00',
    updatedAt: '2026-12-04T09:10:12+03:00',
  },
  {
    id: 'TXN-9002',
    reference: 'AP-20261204-002',
    merchantId: 'MRC-1003',
    merchantName: 'Huduma e-Services Portal',
    channel: 'VISA',
    amountKes: 5500,
    customerPhoneOrCard: '4111 **** **** 1111',
    status: 'COMPLETED',
    providerRef: 'VISA-8839201',
    idempotencyKey: 'idem-9002',
    createdAt: '2026-12-04T10:25:00+03:00',
    updatedAt: '2026-12-04T10:25:05+03:00',
  },
  {
    id: 'TXN-9003',
    reference: 'AP-20261204-003',
    merchantId: 'MRC-1001',
    merchantName: 'Nairobi Water & Sewerage Co.',
    channel: 'MPESA_C2B',
    amountKes: 1200,
    customerPhoneOrCard: '+254712345678',
    status: 'FAILED',
    providerRef: 'ws_CO_04122026_003',
    idempotencyKey: 'idem-9003',
    createdAt: '2026-12-04T11:05:00+03:00',
    updatedAt: '2026-12-04T11:05:30+03:00',
  },
];

const settlements: Settlement[] = [
  {
    id: 'STL-5001',
    merchantId: 'MRC-1001',
    merchantName: 'Nairobi Water & Sewerage Co.',
    grossKes: 2450,
    feeKes: 36.75,
    netKes: 2413.25,
    transactionCount: 1,
    status: 'SETTLED',
    settledAt: '2026-12-04T12:00:00+03:00',
  },
  {
    id: 'STL-5002',
    merchantId: 'MRC-1003',
    merchantName: 'Huduma e-Services Portal',
    grossKes: 5500,
    feeKes: 110,
    netKes: 5390,
    transactionCount: 1,
    status: 'PENDING_RECONCILIATION',
    settledAt: '2026-12-04T12:00:00+03:00',
  },
];

const auditLogs: AuditLog[] = [
  {
    id: 'AUD-1',
    actor: 'Compliance Officer',
    action: 'KYC_APPROVED',
    entity: 'MRC-1001',
    details: 'Verified Gazette Notice, KRA PIN, and CBK settlement account.',
    timestamp: '2026-11-28T11:00:00+03:00',
  },
  {
    id: 'AUD-2',
    actor: 'Daraja Webhook',
    action: 'PAYMENT_CONFIRMED',
    entity: 'TXN-9001',
    details: 'M-Pesa STK Push callback received (Receipt: SL49K8M2P1).',
    timestamp: '2026-12-04T09:10:12+03:00',
  },
];

function addAudit(actor: string, action: string, entity: string, details: string) {
  auditLogs.unshift({
    id: `AUD-${auditLogs.length + 1}`,
    actor,
    action,
    entity,
    details,
    timestamp: new Date().toISOString(),
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'africapay-demo-api', timestamp: new Date().toISOString() });
});

app.get('/api/merchants', (_req, res) => {
  res.json(merchants);
});

app.post('/api/merchants', (req, res) => {
  const {
    businessName,
    merchantType,
    registrationNumber,
    kraPin,
    contactEmail,
    contactPhone,
    settlementAccount,
    kycDocuments,
    consentAccepted,
  } = req.body;

  if (!businessName || !registrationNumber || !kraPin || !consentAccepted) {
    return res.status(400).json({
      error: 'Business name, registration number, KRA PIN, and Kenya DPA consent are required.',
    });
  }

  const newMerchant: Merchant = {
    id: `MRC-${1001 + merchants.length}`,
    businessName,
    merchantType: merchantType === 'GOVERNMENT' ? 'GOVERNMENT' : 'PRIVATE',
    registrationNumber,
    kraPin,
    contactEmail: contactEmail || 'merchant@example.co.ke',
    contactPhone: contactPhone || '+254700000000',
    settlementAccount: settlementAccount || 'KCB-000112233',
    kycDocuments: Array.isArray(kycDocuments) && kycDocuments.length > 0
      ? kycDocuments
      : ['Business_Registration.pdf', 'KRA_PIN.pdf'],
    kycStatus: 'PENDING',
    consentAccepted: Boolean(consentAccepted),
    createdAt: new Date().toISOString(),
  };

  merchants.unshift(newMerchant);
  addAudit('Merchant Portal', 'MERCHANT_REGISTERED', newMerchant.id, `Onboarded ${businessName} (${newMerchant.merchantType})`);
  res.status(201).json(newMerchant);
});

app.patch('/api/merchants/:id/kyc', (req, res) => {
  const { id } = req.params;
  const { kycStatus, notes } = req.body as { kycStatus: KycStatus; notes?: string };
  const merchant = merchants.find((m) => m.id === id);

  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found' });
  }
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(kycStatus)) {
    return res.status(400).json({ error: 'Invalid KYC status' });
  }

  merchant.kycStatus = kycStatus;
  addAudit('Compliance Officer', `KYC_${kycStatus}`, merchant.id, notes || `Updated KYC status to ${kycStatus}`);
  res.json(merchant);
});

app.get('/api/transactions', (_req, res) => {
  res.json(transactions);
});

app.post('/api/payments/initiate', (req, res) => {
  const { merchantId, channel, amountKes, customerPhoneOrCard, idempotencyKey } = req.body as {
    merchantId: string;
    channel: PaymentChannel;
    amountKes: number;
    customerPhoneOrCard: string;
    idempotencyKey?: string;
  };

  const merchant = merchants.find((m) => m.id === merchantId);
  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found' });
  }
  if (merchant.kycStatus !== 'APPROVED') {
    return res.status(403).json({ error: 'Merchant KYC must be APPROVED before accepting payments.' });
  }
  if (!amountKes || amountKes <= 0) {
    return res.status(400).json({ error: 'Amount in KES must be greater than 0.' });
  }

  const key = idempotencyKey || `idem-${Date.now()}`;
  const existing = transactions.find((t) => t.idempotencyKey === key);
  if (existing) {
    return res.json({ message: 'Duplicate request ignored (idempotent)', transaction: existing });
  }

  const now = new Date().toISOString();
  const txn: Transaction = {
    id: `TXN-${9001 + transactions.length}`,
    reference: `AP-${Date.now().toString().slice(-6)}`,
    merchantId: merchant.id,
    merchantName: merchant.businessName,
    channel: channel || 'MPESA_STK',
    amountKes: Number(amountKes),
    customerPhoneOrCard: customerPhoneOrCard || '+254704344030',
    status: 'PENDING',
    providerRef: `ws_CO_${Date.now().toString().slice(-8)}`,
    idempotencyKey: key,
    createdAt: now,
    updatedAt: now,
  };

  transactions.unshift(txn);
  addAudit('Payments API', 'PAYMENT_INITIATED', txn.id, `${txn.channel} KES ${txn.amountKes} for ${merchant.businessName}`);
  res.status(201).json({ transaction: txn });
});

app.post('/api/payments/webhook', (req, res) => {
  const { transactionId, status } = req.body as {
    transactionId: string;
    status: TransactionStatus;
  };

  const txn = transactions.find((t) => t.id === transactionId);
  if (!txn) {
    return res.status(404).json({ error: 'Transaction not found' });
  }

  // Idempotency safeguard: do not re-process already finalized transactions unless reversing a completed one
  if (txn.status === status) {
    return res.json({ message: 'Callback already processed (idempotent)', transaction: txn });
  }
  if (txn.status === 'FAILED' || txn.status === 'REVERSED') {
    return res.status(409).json({ error: `Cannot transition from ${txn.status} to ${status}` });
  }

  txn.status = status;
  txn.updatedAt = new Date().toISOString();
  if (status === 'COMPLETED') {
    txn.providerRef = txn.channel.startsWith('MPESA')
      ? `MP${Math.random().toString(36).substring(2, 8).toUpperCase()}`
      : `CARD-${Math.floor(100000 + Math.random() * 900000)}`;

    const fee = Number((txn.amountKes * 0.015).toFixed(2));
    settlements.unshift({
      id: `STL-${5001 + settlements.length}`,
      merchantId: txn.merchantId,
      merchantName: txn.merchantName,
      grossKes: txn.amountKes,
      feeKes: fee,
      netKes: Number((txn.amountKes - fee).toFixed(2)),
      transactionCount: 1,
      status: 'PENDING_RECONCILIATION',
      settledAt: new Date().toISOString(),
    });
  }

  addAudit('Payment Webhook', `PAYMENT_${status}`, txn.id, `Callback processed (${txn.providerRef})`);
  res.json({ transaction: txn });
});

app.get('/api/settlements', (_req, res) => {
  res.json(settlements);
});

app.get('/api/audit-logs', (_req, res) => {
  res.json(auditLogs);
});

// Serve built frontend in production
const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, '../dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`AfricaPay Demo API running on http://localhost:${PORT}`);
});
