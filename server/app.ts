import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDatabase } from './db';
import type {
  KycFileMeta,
  KycStatus,
  Merchant,
  PaymentChannel,
  Transaction,
  TransactionStatus,
  UserAccount,
} from './types';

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

function isDarajaConfigured() {
  return Boolean(DARAJA_CONSUMER_KEY && DARAJA_CONSUMER_SECRET && DARAJA_PASSKEY);
}

function isKraConfigured() {
  return Boolean(KRA_CONSUMER_KEY && KRA_CONSUMER_SECRET);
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

function maskCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 12) return raw;
  return `${digits.slice(0, 4)} **** **** ${digits.slice(-4)}`;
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
  if (!data.access_token) throw new Error('Daraja OAuth response missing access_token');
  return data.access_token;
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
  if (!data.access_token) throw new Error('KRA OAuth response missing access_token');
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

export function createApp(dbPath?: string) {
  const store = initDatabase(dbPath);
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) return next();
    const start = Date.now();
    res.on('finish', () => {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)`);
    });
    next();
  });

  function createSettlementForTxn(txn: Transaction) {
    const fee = Number((txn.amountKes * 0.015).toFixed(2));
    store.insertSettlement({
      id: `STL-${5001 + store.countSettlements()}`,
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

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'africapay-demo-api', storage: 'sqlite', timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/demo-accounts', (_req, res) => {
    res.json(
      store.listUsers().map((u) => ({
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
    const user = store.findUserByEmail(email.trim());
    if (!user || user.password !== password) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    store.insertAuditLog(user.name, 'USER_LOGIN', user.merchantId || user.id, `Logged in as ${user.role}`);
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
    res.json({ configured: isKraConfigured(), baseUrl: KRA_BASE_URL });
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

      store.insertAuditLog(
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

  app.get('/api/kyc-files/:id', (req, res) => {
    const file = store.findKycFileById(req.params.id);
    if (!file) return res.status(404).json({ error: 'KYC file not found' });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName.replace(/"/g, '')}"`);
    return res.send(file.dataBlob);
  });

  app.get('/api/merchants', (_req, res) => {
    res.json(store.listMerchants());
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
      kycFiles,
      consentAccepted,
      password,
    } = req.body;

    if (!businessName || !registrationNumber || !kraPin || !consentAccepted) {
      return res.status(400).json({
        error: 'Business name, registration number, KRA PIN, and Kenya DPA consent are required.',
      });
    }

    const merchantNum = 1001 + store.countMerchants();
    const merchantId = `MRC-${merchantNum}`;
    const loginEmail = (contactEmail || `${merchantId.toLowerCase()}@merchant.co.ke`).trim().toLowerCase();
    const loginPassword = (typeof password === 'string' && password.trim()) || 'Merchant@2026';

    if (store.findUserByEmail(loginEmail)) {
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
      paybillNumber: paybillNumber || `40${merchantNum}`,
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

    store.insertMerchant(newMerchant);
    store.insertUser(newUser);

    const savedFiles: KycFileMeta[] = [];
    if (Array.isArray(kycFiles)) {
      const uploadedAt = new Date().toISOString();
      kycFiles.forEach((f: { fileName?: string; mimeType?: string; dataBase64?: string }, idx: number) => {
        if (!f?.fileName || !f?.dataBase64) return;
        const cleanBase64 = f.dataBase64.includes(',') ? f.dataBase64.split(',')[1] : f.dataBase64;
        const buffer = Buffer.from(cleanBase64, 'base64');
        const meta: KycFileMeta = {
          id: `KYC-${merchantId}-${idx + 1}`,
          merchantId,
          fileName: f.fileName,
          mimeType: f.mimeType || 'application/octet-stream',
          sizeBytes: buffer.length,
          uploadedAt,
        };
        store.insertKycFile({ ...meta, dataBlob: buffer });
        savedFiles.push(meta);
      });
    }

    store.insertAuditLog('Merchant Portal', 'MERCHANT_REGISTERED', newMerchant.id, `Onboarded ${businessName} (${newMerchant.merchantType})`);
    res.status(201).json({
      ...newMerchant,
      kycFiles: savedFiles,
      credentials: { email: newUser.email, password: newUser.password },
      user: { id: newUser.id, email: newUser.email, name: newUser.name, role: newUser.role, merchantId: newUser.merchantId },
    });
  });

  app.patch('/api/merchants/:id/kyc', (req, res) => {
    const { id } = req.params;
    const { kycStatus, notes } = req.body as { kycStatus: KycStatus; notes?: string };
    const merchant = store.findMerchantById(id);

    if (!merchant) return res.status(404).json({ error: 'Merchant not found' });
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(kycStatus)) {
      return res.status(400).json({ error: 'Invalid KYC status' });
    }

    store.updateMerchantKyc(id, kycStatus);
    store.insertAuditLog('Compliance Officer', `KYC_${kycStatus}`, id, notes || `Updated KYC status to ${kycStatus}`);
    res.json(store.findMerchantById(id));
  });

  app.patch('/api/merchants/:id/approval', (req, res) => {
    const { id } = req.params;
    const { merchantStatus, notes } = req.body as { merchantStatus: KycStatus; notes?: string };
    const merchant = store.findMerchantById(id);

    if (!merchant) return res.status(404).json({ error: 'Merchant not found' });
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(merchantStatus)) {
      return res.status(400).json({ error: 'Invalid merchant approval status' });
    }

    store.updateMerchantApproval(id, merchantStatus);
    store.insertAuditLog('Operations Admin', `MERCHANT_${merchantStatus}`, id, notes || `Updated Merchant Account approval to ${merchantStatus}`);
    res.json(store.findMerchantById(id));
  });

  app.get('/api/transactions', (_req, res) => {
    res.json(store.listTransactions());
  });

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

    const merchant = store.findMerchantById(merchantId);
    if (!merchant) return res.status(404).json({ error: 'Merchant not found' });
    if (merchant.kycStatus !== 'APPROVED' || merchant.merchantStatus !== 'APPROVED') {
      return res.status(403).json({
        error: `Both KYC (${merchant.kycStatus}) and Merchant Account (${merchant.merchantStatus}) must be APPROVED before processing payments.`,
      });
    }
    if (!amountKes || amountKes <= 0) {
      return res.status(400).json({ error: 'Amount in KES must be greater than 0.' });
    }

    const key = idempotencyKey || `idem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const existing = store.findTransactionByIdempotencyKey(key);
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
      id: `TXN-${9001 + store.countTransactions()}`,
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

    store.insertTransaction(txn);
    store.insertAuditLog(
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
    console.log(`[Daraja Callback] CheckoutRequestID=${checkoutId} ResultCode=${resultCode} ResultDesc="${resultDesc}"`);
    const txn = store.findTransactionByProviderRef(checkoutId);

    if (!txn) {
      store.insertAuditLog('Daraja Callback', 'UNMATCHED_CALLBACK', checkoutId, resultDesc);
      return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    if (txn.status !== 'PENDING') {
      return res.json({ ResultCode: 0, ResultDesc: 'Already processed (idempotent)' });
    }

    txn.updatedAt = new Date().toISOString();
    if (txn.gatewayTrace) txn.gatewayTrace.callbackPayload = req.body;

    if (resultCode === 0) {
      const items: Array<{ Name: string; Value?: string | number }> = stkCallback.CallbackMetadata?.Item || [];
      const receipt = items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value;
      txn.status = 'COMPLETED';
      if (receipt) txn.providerRef = String(receipt);
      createSettlementForTxn(txn);
      store.insertAuditLog('Daraja Callback', 'PAYMENT_COMPLETED', txn.id, `M-Pesa Receipt: ${txn.providerRef}`);
    } else {
      txn.status = 'FAILED';
      store.insertAuditLog('Daraja Callback', 'PAYMENT_FAILED', txn.id, resultDesc || `ResultCode ${resultCode}`);
    }

    store.updateTransaction(txn);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  });

  app.post('/api/payments/webhook', (req, res) => {
    const { transactionId, status } = req.body as {
      transactionId: string;
      status: TransactionStatus;
    };

    const txn = store.findTransactionById(transactionId);
    if (!txn) return res.status(404).json({ error: 'Transaction not found' });

    if (txn.status === status) {
      return res.json({ message: 'Callback already processed (idempotent)', transaction: txn });
    }
    if (txn.status === 'FAILED' || txn.status === 'REVERSED' || txn.status === 'REFUNDED') {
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

    store.updateTransaction(txn);
    store.insertAuditLog('Payment Webhook', `PAYMENT_${status}`, txn.id, `Callback processed (${txn.providerRef})`);
    res.json({ transaction: txn });
  });

  app.post('/api/transactions/:id/refund', (req, res) => {
    const { id } = req.params;
    const { reason } = (req.body || {}) as { reason?: string };
    const txn = store.findTransactionById(id);

    if (!txn) return res.status(404).json({ error: 'Transaction not found' });
    if (txn.status !== 'COMPLETED') {
      return res.status(409).json({ error: `Only COMPLETED transactions can be refunded (current: ${txn.status}).` });
    }

    txn.status = 'REFUNDED';
    txn.updatedAt = new Date().toISOString();
    if (txn.gatewayTrace) {
      txn.gatewayTrace.callbackPayload = {
        source: 'MERCHANT_REFUND',
        transactionId: txn.id,
        status: 'REFUNDED',
        reason: reason || 'Customer refund requested',
        updatedAt: txn.updatedAt,
      };
    }

    store.updateTransaction(txn);
    store.insertSettlement({
      id: `STL-RFD-${5001 + store.countSettlements()}`,
      merchantId: txn.merchantId,
      merchantName: txn.merchantName,
      grossKes: -txn.amountKes,
      feeKes: 0,
      netKes: -txn.amountKes,
      transactionCount: 1,
      status: 'SETTLED',
      settledAt: txn.updatedAt,
    });
    store.insertAuditLog(
      'Refunds API',
      'PAYMENT_REFUNDED',
      txn.id,
      `Refunded KES ${txn.amountKes} (${reason || 'Customer refund requested'})`
    );

    res.json({ transaction: txn });
  });

  app.get('/api/settlements', (_req, res) => {
    res.json(store.listSettlements());
  });

  app.get('/api/audit-logs', (_req, res) => {
    res.json(store.listAuditLogs());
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

  return app;
}
