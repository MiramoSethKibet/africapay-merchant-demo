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
  UserAccount,
} from './types';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 4000;

// Safaricom Daraja Sandbox configuration (set via Render Environment Variables)
const DARAJA_ENV = process.env.DARAJA_ENV || 'sandbox';
const DARAJA_BASE_URL =
  DARAJA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
const DARAJA_CONSUMER_KEY = process.env.DARAJA_CONSUMER_KEY || '';
const DARAJA_CONSUMER_SECRET = process.env.DARAJA_CONSUMER_SECRET || '';
const DARAJA_PASSKEY = process.env.DARAJA_PASSKEY || '';
const DARAJA_SHORTCODE = process.env.DARAJA_SHORTCODE || '174379';
const DARAJA_CALLBACK_URL =
  process.env.DARAJA_CALLBACK_URL || 'https://africapay-merchant-demo.onrender.com/api/daraja/callback';

// KRA GavaConnect Sandbox configuration (set via Render Environment Variables)
const KRA_BASE_URL = process.env.KRA_BASE_URL || 'https://sbx.kra.go.ke';
const KRA_CONSUMER_KEY = process.env.KRA_CONSUMER_KEY || '';
const KRA_CONSUMER_SECRET = process.env.KRA_CONSUMER_SECRET || '';

function isKraConfigured() {
  return Boolean(KRA_CONSUMER_KEY && KRA_CONSUMER_SECRET);
}

async function getKraAccessToken(): Promise<string> {
  const auth = Buffer.from(`${KRA_CONSUMER_KEY}:${KRA_CONSUMER_SECRET}`).toString('base64');
  const res = await fetch(`${KRA_BASE_URL}/v1/token/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`KRA OAuth failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('KRA OAuth response missing access_token');
  }
  return data.access_token;
}

function isDarajaConfigured() {
  return Boolean(DARAJA_CONSUMER_KEY && DARAJA_CONSUMER_SECRET && DARAJA_PASSKEY);
}

function normalizeKenyanPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) return `254${digits}`;
  return digits;
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getFullYear().toString() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

async function getDarajaAccessToken(): Promise<string> {
  const auth = Buffer.from(`${DARAJA_CONSUMER_KEY}:${DARAJA_CONSUMER_SECRET}`).toString('base64');
  const res = await fetch(`${DARAJA_BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Daraja OAuth failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Daraja OAuth response missing access_token');
  }
  return data.access_token;
}

async function sendDarajaStkPush(params: {
  amount: number;
  phone: string;
  accountRef: string;
  description: string;
}) {
  const token = await getDarajaAccessToken();
  const timestamp = formatDarajaTimestamp();
  const password = Buffer.from(`${DARAJA_SHORTCODE}${DARAJA_PASSKEY}${timestamp}`).toString('base64');
  const phone254 = normalizeKenyanPhone(params.phone);

  const payload = {
    BusinessShortCode: DARAJA_SHORTCODE,
    Password: password,
    Timestamp: timestamp,
    TransactionType: 'CustomerPayBillOnline',
    Amount: Math.round(params.amount),
    PartyA: phone254,
    PartyB: DARAJA_SHORTCODE,
    PhoneNumber: phone254,
    CallBackURL: DARAJA_CALLBACK_URL,
    AccountReference: params.accountRef.slice(0, 12),
    TransactionDesc: params.description.slice(0, 13),
  };

  const res = await fetch(`${DARAJA_BASE_URL}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as {
    CheckoutRequestID?: string;
    MerchantRequestID?: string;
    ResponseCode?: string;
    ResponseDescription?: string;
    CustomerMessage?: string;
    errorMessage?: string;
  };

  if (!res.ok || data.ResponseCode !== '0') {
    throw new Error(data.errorMessage || data.ResponseDescription || `Daraja STK Push failed (${res.status})`);
  }
  return {
    requestPayload: {
      BusinessShortCode: payload.BusinessShortCode,
      Timestamp: payload.Timestamp,
      TransactionType: payload.TransactionType,
      Amount: payload.Amount,
      PartyA: payload.PartyA,
      PartyB: payload.PartyB,
      PhoneNumber: payload.PhoneNumber,
      CallBackURL: payload.CallBackURL,
      AccountReference: payload.AccountReference,
      TransactionDesc: payload.TransactionDesc,
    },
    responsePayload: data,
  };
}

const users: UserAccount[] = [
  {
    id: 'USR-ADMIN-1',
    email: 'admin@africapay.co.ke',
    password: 'Admin@2026',
    name: 'Compliance & Ops Admin',
    role: 'COMPLIANCE_ADMIN',
  },
  {
    id: 'USR-MRC-1001',
    email: 'revenue@nairobiwater.go.ke',
    password: 'Merchant@2026',
    name: 'Nairobi Water & Sewerage Co.',
    role: 'MERCHANT',
    merchantId: 'MRC-1001',
  },
  {
    id: 'USR-MRC-1002',
    email: 'finance@savannahmart.co.ke',
    password: 'Merchant@2026',
    name: 'Savannah Mart Retail Ltd',
    role: 'MERCHANT',
    merchantId: 'MRC-1002',
  },
  {
    id: 'USR-MRC-1003',
    email: 'payments@huduma.go.ke',
    password: 'Merchant@2026',
    name: 'Huduma e-Services Portal',
    role: 'MERCHANT',
    merchantId: 'MRC-1003',
  },
];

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
    paybillNumber: '444400',
    supportedRails: ['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD'],
    kycDocuments: ['Gazette_Notice.pdf', 'KRA_PIN_Cert.pdf', 'Signatory_ID.pdf'],
    kycStatus: 'APPROVED',
    merchantStatus: 'APPROVED',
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
    paybillNumber: '522522',
    supportedRails: ['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD'],
    kycDocuments: ['CR12_Certificate.pdf', 'Business_Permit.pdf', 'Director_ID.pdf'],
    kycStatus: 'PENDING',
    merchantStatus: 'PENDING',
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
    paybillNumber: '222222',
    supportedRails: ['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD'],
    kycDocuments: ['Ministry_Authorization.pdf', 'PSP_Compliance_Signoff.pdf'],
    kycStatus: 'APPROVED',
    merchantStatus: 'APPROVED',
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

app.get('/api/auth/demo-accounts', (_req, res) => {
  res.json(
    users.map((u) => ({
      email: u.email,
      password: u.password,
      name: u.name,
      role: u.role,
      merchantId: u.merchantId,
    }))
  );
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const user = users.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password
  );
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  addAudit(user.name, 'USER_LOGIN', user.merchantId || user.id, `Logged in as ${user.role}`);
  return res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      merchantId: user.merchantId,
    },
  });
});

app.get('/api/daraja/status', (_req, res) => {
  res.json({
    configured: isDarajaConfigured(),
    environment: DARAJA_ENV,
    shortcode: DARAJA_SHORTCODE,
    callbackUrl: DARAJA_CALLBACK_URL,
  });
});

app.get('/api/kra/status', (_req, res) => {
  res.json({
    configured: isKraConfigured(),
    baseUrl: KRA_BASE_URL,
  });
});

app.post('/api/kra/verify', async (req, res) => {
  const { merchantId, mode, kraPin, taxpayerType, taxpayerId } = req.body as {
    merchantId?: string;
    mode?: 'BY_PIN' | 'BY_ID';
    kraPin?: string;
    taxpayerType?: 'KE' | 'NKE' | 'NKENR' | 'COMP';
    taxpayerId?: string;
  };

  if (!isKraConfigured()) {
    return res.status(400).json({
      error: 'KRA GavaConnect env vars (KRA_CONSUMER_KEY, KRA_CONSUMER_SECRET) are not set on the server.',
    });
  }

  const endpoint =
    mode === 'BY_ID' ? `${KRA_BASE_URL}/checker/v1/pin` : `${KRA_BASE_URL}/checker/v1/pinbypin`;
  const requestPayload =
    mode === 'BY_ID'
      ? { TaxpayerType: taxpayerType || 'COMP', TaxpayerID: taxpayerId || '0000200S4304' }
      : { KRAPIN: (kraPin || 'P318295670X').trim().toUpperCase() };

  try {
    const token = await getKraAccessToken();
    const kraRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestPayload),
    });

    const text = await kraRes.text();
    let responsePayload: Record<string, unknown>;
    try {
      responsePayload = JSON.parse(text);
    } catch {
      responsePayload = { raw: text, httpStatus: kraRes.status };
    }

    addAudit(
      'KRA GavaConnect',
      'KRA_PIN_CHECKED',
      merchantId || String(requestPayload.KRAPIN || requestPayload.TaxpayerID),
      `Checked via ${endpoint} (HTTP ${kraRes.status})`
    );

    return res.status(kraRes.ok ? 200 : 502).json({
      httpStatus: kraRes.status,
      endpoint,
      requestPayload,
      responsePayload,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'KRA verification failed';
    return res.status(502).json({ error: msg });
  }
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
    paybillNumber,
    supportedRails,
    kycDocuments,
    consentAccepted,
    password,
  } = req.body;

  if (!businessName || !registrationNumber || !kraPin || !consentAccepted) {
    return res.status(400).json({
      error: 'Business name, registration number, KRA PIN, and Kenya DPA consent are required.',
    });
  }

  const merchantId = `MRC-${1001 + merchants.length}`;
  const loginEmail = (contactEmail || `${merchantId.toLowerCase()}@merchant.co.ke`).trim().toLowerCase();
  const loginPassword = (typeof password === 'string' && password.trim()) || 'Merchant@2026';

  if (users.some((u) => u.email.toLowerCase() === loginEmail)) {
    return res.status(409).json({ error: `A portal account with email ${loginEmail} already exists.` });
  }

  const newMerchant: Merchant = {
    id: merchantId,
    businessName,
    merchantType: merchantType === 'GOVERNMENT' ? 'GOVERNMENT' : 'PRIVATE',
    registrationNumber,
    kraPin,
    contactEmail: loginEmail,
    contactPhone: contactPhone || '+254700000000',
    settlementAccount: settlementAccount || 'KCB-000112233',
    paybillNumber: paybillNumber || `40${1000 + merchants.length}`,
    supportedRails:
      Array.isArray(supportedRails) && supportedRails.length > 0
        ? supportedRails
        : ['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD'],
    kycDocuments:
      Array.isArray(kycDocuments) && kycDocuments.length > 0
        ? kycDocuments
        : ['Business_Registration.pdf', 'KRA_PIN.pdf'],
    kycStatus: 'PENDING',
    merchantStatus: 'PENDING',
    consentAccepted: Boolean(consentAccepted),
    createdAt: new Date().toISOString(),
  };

  const newUser: UserAccount = {
    id: `USR-${merchantId}`,
    email: loginEmail,
    password: loginPassword,
    name: businessName,
    role: 'MERCHANT',
    merchantId,
  };

  merchants.unshift(newMerchant);
  users.push(newUser);
  addAudit('Merchant Portal', 'MERCHANT_REGISTERED', newMerchant.id, `Onboarded ${businessName} (${newMerchant.merchantType})`);
  res.status(201).json({
    ...newMerchant,
    credentials: { email: newUser.email, password: newUser.password },
    user: { id: newUser.id, email: newUser.email, name: newUser.name, role: newUser.role, merchantId: newUser.merchantId },
  });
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

app.patch('/api/merchants/:id/approval', (req, res) => {
  const { id } = req.params;
  const { merchantStatus, notes } = req.body as { merchantStatus: KycStatus; notes?: string };
  const merchant = merchants.find((m) => m.id === id);

  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found' });
  }
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(merchantStatus)) {
    return res.status(400).json({ error: 'Invalid merchant approval status' });
  }

  merchant.merchantStatus = merchantStatus;
  addAudit(
    'Operations Admin',
    `MERCHANT_${merchantStatus}`,
    merchant.id,
    notes || `Updated Merchant Account approval to ${merchantStatus}`
  );
  res.json(merchant);
});

app.get('/api/transactions', (_req, res) => {
  res.json(transactions);
});

function createSettlementForTxn(txn: Transaction) {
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

function maskCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 12) return raw;
  return `${digits.slice(0, 4)} **** **** ${digits.slice(-4)}`;
}

app.post('/api/payments/initiate', async (req, res) => {
  const {
    merchantId,
    channel,
    amountKes,
    customerPhoneOrCard,
    idempotencyKey,
    useDarajaSandbox,
    cardExpiry,
    cardholderName,
    accountReference,
    billingEmail,
  } = req.body as {
    merchantId: string;
    channel: PaymentChannel;
    amountKes: number;
    customerPhoneOrCard: string;
    idempotencyKey?: string;
    useDarajaSandbox?: boolean;
    cardExpiry?: string;
    cardholderName?: string;
    accountReference?: string;
    billingEmail?: string;
  };

  const merchant = merchants.find((m) => m.id === merchantId);
  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found' });
  }
  if (merchant.kycStatus !== 'APPROVED' || merchant.merchantStatus !== 'APPROVED') {
    return res.status(403).json({
      error: `Both KYC (${merchant.kycStatus}) and Merchant Account (${merchant.merchantStatus}) must be APPROVED before processing payments.`,
    });
  }
  if (!amountKes || amountKes <= 0) {
    return res.status(400).json({ error: 'Amount in KES must be greater than 0.' });
  }

  const key = idempotencyKey || `idem-${Date.now()}`;
  const existing = transactions.find((t) => t.idempotencyKey === key);
  if (existing) {
    return res.json({ message: 'Duplicate request ignored (idempotent)', transaction: existing });
  }

  const isCard = channel === 'VISA' || channel === 'MASTERCARD';
  const maskedCustomerRef = isCard
    ? maskCardNumber(customerPhoneOrCard || '4111111111111111')
    : customerPhoneOrCard || '+254704344030';

  const reference = accountReference?.trim() || `AP-${Date.now().toString().slice(-6)}`;
  let providerRef = isCard
    ? `3DS_${Date.now().toString().slice(-8)}`
    : `ws_CO_${Date.now().toString().slice(-8)}`;
  let darajaMessage: string | undefined;
  let gatewayTrace: Transaction['gatewayTrace'] = {
    endpoint: isCard ? 'CARD_3DS2_SANDBOX_GATEWAY' : 'LOCAL_MOCK_GATEWAY',
    requestPayload: {
      merchantId: merchant.id,
      kycStatus: merchant.kycStatus,
      settlementAccount: merchant.settlementAccount,
      ...(channel === 'MPESA_C2B' ? { paybillNumber: merchant.paybillNumber || '400200' } : {}),
      channel: channel || 'MPESA_STK',
      amountKes: Number(amountKes),
      customerRef: maskedCustomerRef,
      accountReference: reference,
      ...(isCard
        ? {
            cardExpiry: cardExpiry || '12/28',
            cardholderName: cardholderName || 'SETH ASUGA',
            billingEmail: billingEmail || merchant.contactEmail,
          }
        : {}),
      idempotencyKey: key,
    },
    responsePayload: {
      status: 'PENDING',
      reference,
      providerRef,
      ...(isCard ? { threeDSecure: '3DS2_OTP_CHALLENGE_REQUIRED' } : {}),
      message: isCard ? '3DS2 OTP verification required' : 'Simulated payment prompt queued',
    },
  };

  if (channel === 'MPESA_STK' && useDarajaSandbox && isDarajaConfigured()) {
    try {
      const darajaResult = await sendDarajaStkPush({
        amount: Number(amountKes),
        phone: customerPhoneOrCard || '+254708374149',
        accountRef: reference,
        description: merchant.businessName,
      });
      const darajaRes = darajaResult.responsePayload;
      providerRef = darajaRes.CheckoutRequestID || providerRef;
      darajaMessage = darajaRes.CustomerMessage || darajaRes.ResponseDescription;
      gatewayTrace = {
        endpoint: `${DARAJA_BASE_URL}/mpesa/stkpush/v1/processrequest`,
        requestPayload: darajaResult.requestPayload,
        responsePayload: darajaRes,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Daraja Sandbox request failed';
      return res.status(502).json({ error: msg });
    }
  }

  const now = new Date().toISOString();
  const txn: Transaction = {
    id: `TXN-${9001 + transactions.length}`,
    reference,
    merchantId: merchant.id,
    merchantName: merchant.businessName,
    channel: channel || 'MPESA_STK',
    amountKes: Number(amountKes),
    customerPhoneOrCard: maskedCustomerRef,
    status: 'PENDING',
    providerRef,
    idempotencyKey: key,
    createdAt: now,
    updatedAt: now,
    gatewayTrace,
  };

  transactions.unshift(txn);
  addAudit(
    darajaMessage ? 'Daraja Sandbox API' : 'Payments API',
    'PAYMENT_INITIATED',
    txn.id,
    `${txn.channel} KES ${txn.amountKes} for ${merchant.businessName} (${providerRef})`
  );
  res.status(201).json({ transaction: txn, darajaMessage });
});

app.post('/api/daraja/callback', (req, res) => {
  const stkCallback = req.body?.Body?.stkCallback;
  if (!stkCallback?.CheckoutRequestID) {
    return res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid STK callback payload' });
  }

  const checkoutId = String(stkCallback.CheckoutRequestID);
  const resultCode = Number(stkCallback.ResultCode);
  const resultDesc = String(stkCallback.ResultDesc || '');
  const txn = transactions.find((t) => t.providerRef === checkoutId);

  if (!txn) {
    addAudit('Daraja Callback', 'UNMATCHED_CALLBACK', checkoutId, resultDesc);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  if (txn.status !== 'PENDING') {
    return res.json({ ResultCode: 0, ResultDesc: 'Already processed (idempotent)' });
  }

  txn.updatedAt = new Date().toISOString();
  if (txn.gatewayTrace) {
    txn.gatewayTrace.callbackPayload = req.body;
  }
  if (resultCode === 0) {
    const items: Array<{ Name: string; Value?: string | number }> =
      stkCallback.CallbackMetadata?.Item || [];
    const receipt = items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value;
    txn.status = 'COMPLETED';
    if (receipt) txn.providerRef = String(receipt);
    createSettlementForTxn(txn);
    addAudit('Daraja Callback', 'PAYMENT_COMPLETED', txn.id, `M-Pesa Receipt: ${txn.providerRef}`);
  } else {
    txn.status = 'FAILED';
    addAudit('Daraja Callback', 'PAYMENT_FAILED', txn.id, resultDesc || `ResultCode ${resultCode}`);
  }

  return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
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

    createSettlementForTxn(txn);
  }
  if (txn.gatewayTrace) {
    txn.gatewayTrace.callbackPayload = {
      source: 'SIMULATED_WEBHOOK',
      transactionId: txn.id,
      status: txn.status,
      providerRef: txn.providerRef,
      updatedAt: txn.updatedAt,
    };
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
