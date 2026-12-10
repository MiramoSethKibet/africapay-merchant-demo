import React, { useEffect, useState } from 'react';
import type {
  AuditLog,
  KycFileMeta,
  KycStatus,
  Merchant,
  MerchantType,
  PaymentChannel,
  Settlement,
  Transaction,
  TransactionStatus,
  UserRole,
} from '../server/types';
import { copy, type Lang } from './i18n';

type Tab = 'onboarding' | 'approvals' | 'checkout' | 'ledger' | 'audit';
type OnboardingStep = 1 | 2 | 3;
type KycFilter = 'ALL' | KycStatus;
type RailFilter = 'ALL' | 'MPESA' | 'CARD';

const PRESET_KYC_DOCS = [
  'CR12_Certificate.pdf',
  'KRA_PIN_Cert.pdf',
  'Director_ID.pdf',
  'Gazette_Notice.pdf',
];

const PAYMENT_RAILS: { id: PaymentChannel; title: string; subtitle: string; badge: string }[] = [
  { id: 'MPESA_STK', title: 'M-Pesa STK Push', subtitle: 'Safaricom Daraja Prompt', badge: 'MPESA' },
  { id: 'MPESA_C2B', title: 'M-Pesa Paybill', subtitle: 'C2B Till / Account', badge: 'MPESA' },
  { id: 'VISA', title: 'Visa Card', subtitle: '3DS2 Card Gateway', badge: 'CARD' },
  { id: 'MASTERCARD', title: 'Mastercard', subtitle: '3DS2 Card Gateway', badge: 'CARD' },
];

interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  merchantId?: string;
}

interface DemoAccount {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  merchantId?: string;
}

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [loginEmail, setLoginEmail] = useState('admin@africapay.co.ke');
  const [loginPassword, setLoginPassword] = useState('Admin@2026');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [tab, setTab] = useState<Tab>('onboarding');
  const [hideBalances, setHideBalances] = useState(false);

  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);

  // Onboarding wizard state
  const [step, setStep] = useState<OnboardingStep>(1);
  const [businessName, setBusinessName] = useState('');
  const [merchantType, setMerchantType] = useState<MerchantType>('PRIVATE');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [kraPin, setKraPin] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [settlementAccount, setSettlementAccount] = useState('');
  const [onboardPaybill, setOnboardPaybill] = useState('');
  const [onboardPassword, setOnboardPassword] = useState('Merchant@2026');
  const [preferredRails, setPreferredRails] = useState<PaymentChannel[]>([
    'MPESA_STK',
    'MPESA_C2B',
    'VISA',
    'MASTERCARD',
  ]);
  const [kycDocs, setKycDocs] = useState<string[]>(['CR12_Certificate.pdf', 'KRA_PIN_Cert.pdf']);
  const [uploadedKycFiles, setUploadedKycFiles] = useState<
    { fileName: string; mimeType: string; sizeBytes: number; dataBase64: string }[]
  >([]);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<KycFileMeta | null>(null);
  const [customDoc, setCustomDoc] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(true);

  // Active merchant account derived strictly from logged-in user
  const role: UserRole = currentUser?.role || 'MERCHANT';
  const activeMerchantAccountId = currentUser?.merchantId || '';

  // Filters
  const [kycFilter, setKycFilter] = useState<KycFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [railFilter, setRailFilter] = useState<RailFilter>('ALL');

  // Checkout state
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [channel, setChannel] = useState<PaymentChannel>('MPESA_STK');
  const [amountKes, setAmountKes] = useState('1500');
  const [customerPhoneOrCard, setCustomerPhoneOrCard] = useState('+254704344030');
  const [accountReference, setAccountReference] = useState('INV-2026-001');
  const [billingEmail, setBillingEmail] = useState('customer@example.co.ke');
  const [cardNumber, setCardNumber] = useState('4111 1111 1111 1111');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvv, setCardCvv] = useState('424');
  const [cardholderName, setCardholderName] = useState('SETH KIBET ASUGA');
  const [otpCode, setOtpCode] = useState('123456');
  const [activeTxn, setActiveTxn] = useState<Transaction | null>(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [darajaStage, setDarajaStage] = useState<string | null>(null);
  const [darajaStatus, setDarajaStatus] = useState<{ configured: boolean; shortcode: string }>({
    configured: false,
    shortcode: '174379',
  });
  const [useDarajaSandbox, setUseDarajaSandbox] = useState(true);
  const [kraStatus, setKraStatus] = useState<{ configured: boolean; baseUrl: string }>({
    configured: false,
    baseUrl: 'https://sbx.kra.go.ke',
  });
  const [kraTestMode, setKraTestMode] = useState<'BY_ID' | 'BY_PIN'>('BY_ID');
  const [kraTaxpayerType, setKraTaxpayerType] = useState<'COMP' | 'KE'>('COMP');
  const [kraQueryValue, setKraQueryValue] = useState('0000200S4304');
  const [kraVerifyResult, setKraVerifyResult] = useState<Record<string, unknown> | null>(null);
  const [kraLoading, setKraLoading] = useState(false);

  const t = copy[lang];

  async function refreshAll() {
    try {
      const [mRes, tRes, sRes, aRes, dRes, kRes, uRes] = await Promise.all([
        fetch('/api/merchants'),
        fetch('/api/transactions'),
        fetch('/api/settlements'),
        fetch('/api/audit-logs'),
        fetch('/api/daraja/status'),
        fetch('/api/kra/status'),
        fetch('/api/auth/demo-accounts'),
      ]);
      const [mData, tData, sData, aData, dData, kData, uData] = await Promise.all([
        mRes.json(),
        tRes.json(),
        sRes.json(),
        aRes.json(),
        dRes.json(),
        kRes.json(),
        uRes.json(),
      ]);
      setMerchants(mData);
      setTransactions(tData);
      setSettlements(sData);
      setAuditLogs(aData);
      setDarajaStatus({ configured: Boolean(dData?.configured), shortcode: dData?.shortcode || '174379' });
      setKraStatus({ configured: Boolean(kData?.configured), baseUrl: kData?.baseUrl || 'https://sbx.kra.go.ke' });
      setDemoAccounts(Array.isArray(uData) ? uData : []);
      if (activeTxn) {
        const updated = tData.find((tx: Transaction) => tx.id === activeTxn.id);
        if (updated) setActiveTxn(updated);
      }
      const firstApproved = mData.find((m: Merchant) => m.kycStatus === 'APPROVED');
      if (firstApproved && !selectedMerchantId) {
        setSelectedMerchantId(firstApproved.id);
      }
    } catch {
      setBanner({ text: 'Could not reach API server. Run npm run dev.', isError: true });
    }
  }

  useEffect(() => {
    refreshAll();
  }, []);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  function fillSampleMerchant() {
    setBusinessName('Mombasa Port Logistics Ltd');
    setMerchantType('PRIVATE');
    setRegistrationNumber('PVT-948210');
    setKraPin('P051884422K');
    setContactEmail('accounts@mombasalogistics.co.ke');
    setContactPhone('+254711998877');
    setSettlementAccount('KCB-1182930445');
    setKycDocs(['CR12_Certificate.pdf', 'KRA_PIN_Cert.pdf', 'Director_ID.pdf']);
    setConsentAccepted(true);
    setBanner({ text: 'Sample merchant details populated. Review steps or submit.' });
  }

  function addKycDoc(docName: string) {
    const trimmed = docName.trim();
    if (!trimmed || kycDocs.includes(trimmed)) return;
    setKycDocs([...kycDocs, trimmed]);
    setCustomDoc('');
  }

  function removeKycDoc(docName: string) {
    setKycDocs(kycDocs.filter((d) => d !== docName));
    setUploadedKycFiles(uploadedKycFiles.filter((f) => f.fileName !== docName));
  }

  function handleKycFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      if (file.size > 2 * 1024 * 1024) {
        setBanner({ text: `${file.name} exceeds 2 MB limit for SQLite upload.`, isError: true });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) return;
        setKycDocs((prev) => (prev.includes(file.name) ? prev : [...prev, file.name]));
        setUploadedKycFiles((prev) => [
          ...prev.filter((f) => f.fileName !== file.name),
          {
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
            dataBase64: result,
          },
        ]);
        setBanner({ text: `Attached ${file.name} (${Math.ceil(file.size / 1024)} KB) for SQLite storage.` });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: loginEmail, password: loginPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Login failed', isError: true });
      return;
    }
    setCurrentUser(data.user);
    setTab(data.user.role === 'COMPLIANCE_ADMIN' ? 'approvals' : 'onboarding');
    if (data.user.merchantId) {
      setSelectedMerchantId(data.user.merchantId);
    }
    setBanner({ text: `Signed in as ${data.user.name} (${data.user.role}).` });
    await refreshAll();
  }

  function handleLogout() {
    setCurrentUser(null);
    setAuthView('login');
    setActiveTxn(null);
    setBanner(null);
  }

  function validateStep1(): string | null {
    if (businessName.trim().length < 2) return 'Please enter a valid Business / Institution Name.';
    if (registrationNumber.trim().length < 3) return 'Please enter a valid Registration / Gazette Number.';
    if (!/^[AP]\d{9}[A-Z]$/i.test(kraPin.trim())) {
      return 'Enter a valid 11-character KRA PIN (e.g. P051234567X or A010578800T).';
    }
    return null;
  }

  function validateStep2(): string | null {
    if (!/^\S+@\S+\.\S+$/.test(contactEmail.trim())) return 'Please enter a valid Contact / Login Email address.';
    if (contactPhone.replace(/\D/g, '').length < 9) return 'Please enter a valid Contact Phone number (e.g. +2547...).';
    if (settlementAccount.trim().length < 4) return 'Please enter a valid Settlement Bank / CBK Account.';
    if (onboardPassword.trim().length < 6) return 'Portal Login Password must be at least 6 characters.';
    if (preferredRails.length === 0) return 'Select at least one Requested Payment Rail.';
    return null;
  }

  function goToOnboardingStep(target: OnboardingStep) {
    if (target <= step) {
      setStep(target);
      return;
    }
    const err1 = validateStep1();
    if (err1) {
      setStep(1);
      setBanner({ text: err1, isError: true });
      return;
    }
    if (target === 3) {
      const err2 = validateStep2();
      if (err2) {
        setStep(2);
        setBanner({ text: err2, isError: true });
        return;
      }
    }
    setBanner(null);
    setStep(target);
  }

  function handleRegisterMerchant(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const err1 = validateStep1();
    if (err1) {
      setStep(1);
      setBanner({ text: err1, isError: true });
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setStep(2);
      setBanner({ text: err2, isError: true });
      return;
    }
    if (kycDocs.length === 0) {
      setStep(3);
      setBanner({ text: 'Please attach or add at least one KYC document.', isError: true });
      return;
    }
    if (!consentAccepted) {
      setBanner({ text: 'Please accept the Kenya Data Protection Act consent before submitting.', isError: true });
      return;
    }
    setConfirmSubmitOpen(true);
  }

  async function submitConfirmedMerchant() {
    setConfirmSubmitOpen(false);
    setBanner(null);
    const res = await fetch('/api/merchants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName,
        merchantType,
        registrationNumber,
        kraPin,
        contactEmail,
        contactPhone,
        settlementAccount,
        paybillNumber: onboardPaybill || undefined,
        password: onboardPassword,
        supportedRails: preferredRails,
        kycDocuments: kycDocs,
        kycFiles: uploadedKycFiles,
        consentAccepted,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Registration failed', isError: true });
      return;
    }
    setBanner({
      text: `Account created for ${data.businessName} (${data.id}). Login: ${data.credentials?.email} / ${data.credentials?.password}. Status: PENDING.`,
    });
    if (!currentUser && data.user) {
      setCurrentUser(data.user);
      setTab('onboarding');
      setSelectedMerchantId(data.id);
    }
    setBusinessName('');
    setRegistrationNumber('');
    setKraPin('');
    setContactEmail('');
    setContactPhone('');
    setSettlementAccount('');
    setOnboardPaybill('');
    setUploadedKycFiles([]);
    setStep(1);
    await refreshAll();
  }

  async function handleKycDecision(id: string, kycStatus: KycStatus) {
    const res = await fetch(`/api/merchants/${id}/kyc`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kycStatus }),
    });
    if (res.ok) {
      setBanner({ text: `KYC verification updated to ${kycStatus} for ${id}.` });
      await refreshAll();
    }
  }

  async function handleMerchantApproval(id: string, merchantStatus: KycStatus) {
    const res = await fetch(`/api/merchants/${id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchantStatus }),
    });
    if (res.ok) {
      setBanner({ text: `Merchant Account approval updated to ${merchantStatus} for ${id}.` });
      await refreshAll();
    }
  }

  async function handleVerifyKra(payload: {
    merchantId?: string;
    mode: 'BY_PIN' | 'BY_ID';
    kraPin?: string;
    taxpayerType?: 'COMP' | 'KE';
    taxpayerId?: string;
  }) {
    setKraLoading(true);
    setBanner(null);
    try {
      const res = await fetch('/api/kra/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setKraVerifyResult(data);
      if (!res.ok) {
        setBanner({ text: data.error || 'KRA verification failed', isError: true });
      } else {
        setBanner({ text: `KRA GavaConnect check completed (HTTP ${data.httpStatus}).` });
      }
      await refreshAll();
    } catch {
      setBanner({ text: 'Failed to reach KRA verification endpoint.', isError: true });
    } finally {
      setKraLoading(false);
    }
  }

  function handleChannelSelect(next: PaymentChannel) {
    setChannel(next);
    if (next === 'VISA') {
      setCardNumber('4111 1111 1111 1111');
    } else if (next === 'MASTERCARD') {
      setCardNumber('5500 0000 0000 0004');
    }
  }

  function formatCardInput(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 16);
    return digits.replace(/(.{4})/g, '$1 ').trim();
  }

  function formatExpiryInput(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return digits;
  }

  const cardDigits = cardNumber.replace(/\D/g, '');
  const detectedCardBrand = cardDigits.startsWith('4')
    ? 'VISA'
    : /^(5[1-5]|2[2-7])/.test(cardDigits)
    ? 'MASTERCARD'
    : 'UNKNOWN';
  const isCardChannel = channel === 'VISA' || channel === 'MASTERCARD';
  const isCardBrandMatch =
    cardDigits.length === 16 &&
    ((channel === 'VISA' && detectedCardBrand === 'VISA') ||
      (channel === 'MASTERCARD' && detectedCardBrand === 'MASTERCARD'));
  const isExpiryValid = /^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry);
  const isCvvValid = /^\d{3,4}$/.test(cardCvv);

  async function handleInitiatePayment(e: React.FormEvent) {
    e.preventDefault();
    if (paymentLoading) return;
    setBanner(null);

    if (isCardChannel) {
      if (!isCardBrandMatch) {
        setBanner({
          text: `Enter a valid 16-digit ${channel} number (Visa starts with 4; Mastercard starts with 5 or 2).`,
          isError: true,
        });
        return;
      }
      if (!isExpiryValid || !isCvvValid) {
        setBanner({ text: 'Enter a valid Expiry (MM/YY) and 3-digit CVV.', isError: true });
        return;
      }
    }

    const isLiveDaraja = channel === 'MPESA_STK' && useDarajaSandbox && darajaStatus.configured;
    setPaymentLoading(true);
    setDarajaStage(
      isLiveDaraja
        ? '1/3 Requesting OAuth Bearer token & signing STK Push payload for sandbox.safaricom.co.ke...'
        : '1/2 Validating merchant KYC & queuing payment prompt...'
    );

    try {
      const res = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantId: selectedMerchant?.id || selectedMerchantId,
          channel,
          amountKes: Number(amountKes),
          customerPhoneOrCard: isCardChannel ? cardNumber : customerPhoneOrCard,
          accountReference,
          billingEmail: isCardChannel ? billingEmail : undefined,
          cardExpiry: isCardChannel ? cardExpiry : undefined,
          cardholderName: isCardChannel ? cardholderName : undefined,
          idempotencyKey: `idem-${Date.now()}`,
          useDarajaSandbox: isLiveDaraja,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ text: data.error || 'Payment initiation failed', isError: true });
        return;
      }
      setActiveTxn(data.transaction);
      setOtpCode('123456');
      setBanner({
        text: data.darajaMessage
          ? `Daraja Sandbox STK Push accepted (${data.transaction.providerRef}): "${data.darajaMessage}". Awaiting async callback (Sandbox does not trigger physical SIM popups—use Simulate Success below to complete the demo).`
          : isCardChannel
          ? `3DS2 challenge initiated for ${data.transaction.id}. Enter OTP 123456 in the preview card.`
          : `Payment ${data.transaction.id} initiated (PENDING). Trigger a webhook below.`,
      });
      await refreshAll();
    } catch {
      setBanner({ text: 'Network error while contacting payment gateway.', isError: true });
    } finally {
      setPaymentLoading(false);
      setDarajaStage(null);
    }
  }

  async function handleAuthorize3dsOtp() {
    if (!activeTxn) return;
    if (otpCode.trim() !== '123456') {
      setBanner({ text: 'Invalid 3DS2 OTP code. Use test OTP 123456 (or click Simulate Failed).', isError: true });
      return;
    }
    await handleWebhook(activeTxn.id, 'COMPLETED');
  }

  async function handleWebhook(transactionId: string, status: TransactionStatus) {
    const res = await fetch('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionId, status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Webhook failed', isError: true });
      return;
    }
    setActiveTxn(data.transaction);
    setBanner({ text: `Webhook processed: ${transactionId} is now ${data.transaction.status}.` });
    await refreshAll();
  }

  async function handleRefundTransaction(transactionId: string) {
    setBanner(null);
    const res = await fetch(`/api/transactions/${transactionId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Merchant-initiated customer refund' }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Refund failed', isError: true });
      return;
    }
    if (activeTxn?.id === transactionId) setActiveTxn(data.transaction);
    setBanner({ text: `Transaction ${transactionId} refunded and settlement adjusted.` });
    await refreshAll();
  }

  function exportSettlementsCsv() {
    const headers = ['Batch ID', 'Merchant', 'Gross KES', 'Fee KES', 'Net KES', 'Status', 'Settled At'];
    const rows = settlements.map((s) => [
      s.id,
      `"${s.merchantName.replace(/"/g, '""')}"`,
      s.grossKes,
      s.feeKes,
      s.netKes,
      s.status,
      s.settledAt,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `africapay-settlements-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeMerchantAccount =
    merchants.find((m) => m.id === activeMerchantAccountId) || merchants[0];
  const isMerchantView = role === 'MERCHANT';

  const scopedTransactions = isMerchantView && activeMerchantAccount
    ? transactions.filter((tx) => tx.merchantId === activeMerchantAccount.id)
    : transactions;
  const scopedSettlements = isMerchantView && activeMerchantAccount
    ? settlements.filter((s) => s.merchantId === activeMerchantAccount.id)
    : settlements;
  const scopedAuditLogs = isMerchantView && activeMerchantAccount
    ? auditLogs.filter(
        (a) =>
          a.entity === activeMerchantAccount.id ||
          scopedTransactions.some((tx) => tx.id === a.entity)
      )
    : auditLogs;

  const completedTxns = scopedTransactions.filter((tx) => tx.status === 'COMPLETED');
  const completedVolume = completedTxns.reduce((sum, tx) => sum + tx.amountKes, 0);
  const mpesaVolume = completedTxns
    .filter((tx) => tx.channel.startsWith('MPESA'))
    .reduce((sum, tx) => sum + tx.amountKes, 0);
  const mpesaShare = completedVolume > 0 ? Math.round((mpesaVolume / completedVolume) * 100) : 0;

  const pendingKycCount = merchants.filter((m) => m.kycStatus === 'PENDING').length;
  const pendingMerchantCount = merchants.filter((m) => m.merchantStatus === 'PENDING').length;
  const approvedMerchants = merchants.filter(
    (m) => m.kycStatus === 'APPROVED' && m.merchantStatus === 'APPROVED'
  );
  const selectedMerchant = isMerchantView
    ? activeMerchantAccount
    : approvedMerchants.find((m) => m.id === selectedMerchantId) || approvedMerchants[0];

  const filteredMerchants = merchants.filter((m) => {
    const matchesStatus =
      kycFilter === 'ALL' || m.kycStatus === kycFilter || m.merchantStatus === kycFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.businessName.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.kraPin.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredTransactions = scopedTransactions.filter((tx) => {
    if (railFilter === 'MPESA') return tx.channel.startsWith('MPESA');
    if (railFilter === 'CARD') return tx.channel === 'VISA' || tx.channel === 'MASTERCARD';
    return true;
  });

  const badgeClass = (status: string) => {
    if (status.includes('APPROVED') || status.includes('COMPLETED') || status.includes('SETTLED')) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status.includes('PENDING')) {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (status.includes('REJECTED') || status.includes('FAILED') || status.includes('REVERSED') || status.includes('REFUNDED')) {
      return 'bg-red-50 text-red-700 border-red-200';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const StatusBadge = ({ status }: { status: string }) => (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeClass(status)}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );

  const RailBadge = ({ ch }: { ch: PaymentChannel }) => {
    const isMpesa = ch.startsWith('MPESA');
    return (
      <span
        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
          isMpesa ? 'bg-mpesa-500/15 text-mpesa-600' : 'bg-navy-900/10 text-navy-900'
        }`}
      >
        {ch.replace('_', ' ')}
      </span>
    );
  };

  const navItems: { key: Tab; label: string; icon: string }[] = isMerchantView
    ? [
        { key: 'onboarding', label: t.tabOnboarding, icon: '01' },
        { key: 'checkout', label: t.tabCheckout, icon: '02' },
        { key: 'ledger', label: t.tabLedger, icon: '03' },
        { key: 'audit', label: t.tabAudit, icon: '04' },
      ]
    : [
        { key: 'onboarding', label: 'Merchant Onboarding', icon: '01' },
        { key: 'approvals', label: 'Approval Queue', icon: '02' },
        { key: 'checkout', label: t.tabCheckout, icon: '03' },
        { key: 'ledger', label: t.tabLedger, icon: '04' },
        { key: 'audit', label: t.tabAudit, icon: '05' },
      ];

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-900/15';

  const toastPopup = banner ? (
    <div
      role="alert"
      aria-live="polite"
      className={`fixed right-5 top-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-md items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xl transition-all ${
        banner.isError ? 'border-l-4 border-l-red-600' : 'border-l-4 border-l-mpesa-500'
      }`}
    >
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
          banner.isError ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
        }`}
      >
        {banner.isError ? '!' : '✓'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold uppercase tracking-wider text-navy-950">
          {banner.isError ? 'Action Required' : 'AfricaPay Notification'}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-700">{banner.text}</p>
      </div>
      <button
        type="button"
        onClick={() => setBanner(null)}
        aria-label="Close notification"
        className="rounded-md p-1 text-xs font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        ✕
      </button>
    </div>
  ) : null;

  const confirmModal = confirmSubmitOpen ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm Application Submission"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="mb-4 border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-navy-950">Confirm Merchant Onboarding Data</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Please review your details before final submission. Your account will remain PENDING until approved.
          </p>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="font-semibold text-slate-500">Business:</span>{' '}
              <strong className="text-navy-950">{businessName}</strong>
            </div>
            <div>
              <span className="font-semibold text-slate-500">Category:</span> {merchantType}
            </div>
            <div>
              <span className="font-semibold text-slate-500">Reg No:</span> {registrationNumber}
            </div>
            <div>
              <span className="font-semibold text-slate-500">KRA PIN:</span> {kraPin}
            </div>
            <div>
              <span className="font-semibold text-slate-500">Login Email:</span> {contactEmail || 'Auto-generated'}
            </div>
            <div>
              <span className="font-semibold text-slate-500">Phone:</span> {contactPhone || '+254700000000'}
            </div>
            <div>
              <span className="font-semibold text-slate-500">Settlement:</span> {settlementAccount || 'KCB-000112233'}
            </div>
            <div>
              <span className="font-semibold text-slate-500">Paybill:</span> {onboardPaybill || 'Auto-assigned'}
            </div>
          </div>
          <div className="border-t border-slate-200 pt-2">
            <span className="font-semibold text-slate-500">Payment Rails:</span>{' '}
            {preferredRails.join(', ')}
          </div>
          <div>
            <span className="font-semibold text-slate-500">KYC Docs ({kycDocs.length}):</span>{' '}
            {kycDocs.join(', ')}
            {uploadedKycFiles.length > 0 && (
              <span className="ml-1.5 font-semibold text-mpesa-600">
                ({uploadedKycFiles.length} file(s) ready for SQLite BLOB storage)
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(false)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Edit Details
          </button>
          <button
            type="button"
            onClick={submitConfirmedMerchant}
            className="rounded-lg bg-mpesa-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-mpesa-600"
          >
            Confirm & Submit Application
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const filePreviewModal = previewFile ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="KYC Document Preview"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-navy-950">{previewFile.fileName}</h3>
            <p className="text-[11px] text-slate-500">
              {previewFile.mimeType} · {Math.ceil(previewFile.sizeBytes / 1024)} KB · Stored in SQLite
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/kyc-files/${previewFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100"
            >
              Open in New Tab
            </a>
            <button
              type="button"
              onClick={() => setPreviewFile(null)}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
            >
              Close
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {previewFile.mimeType.startsWith('image/') ? (
            <img
              src={`/api/kyc-files/${previewFile.id}`}
              alt={previewFile.fileName}
              className="mx-auto max-h-[70vh] rounded-lg shadow"
            />
          ) : (
            <iframe
              src={`/api/kyc-files/${previewFile.id}`}
              title={previewFile.fileName}
              className="h-[70vh] w-full rounded-lg border border-slate-200 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  ) : null;

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-100 px-4 py-10">
        {toastPopup}
        {confirmModal}
        <div className="mx-auto max-w-5xl">
          <div className="mb-8 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-mpesa-500 to-navy-900 text-sm font-extrabold text-white shadow-md">
                AP
              </div>
              <div>
                <h1 className="text-xl font-bold text-navy-950">AfricaPay Solutions</h1>
                <p className="text-xs text-slate-500">Digital Payments, Merchant Onboarding & Compliance Portal</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthView('login')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  authView === 'login'
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthView('register')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  authView === 'register'
                    ? 'bg-mpesa-500 text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sign Up
              </button>
              <span className="hidden rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold uppercase text-amber-800 sm:inline-block">
                Sandbox Demo
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Login or Public Merchant Registration */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
              <div className="mb-5 flex gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setAuthView('login')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    authView === 'login' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthView('register')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    authView === 'register' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Sign Up (New Merchant)
                </button>
              </div>

              {authView === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-navy-950">Portal Sign In</h2>
                    <p className="text-xs text-slate-500">
                      Your dashboard and permissions are mapped strictly to your account role.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="login-email" className="mb-1 block text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      className={inputClass}
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="login-pass" className="mb-1 block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <input
                      id="login-pass"
                      type="password"
                      required
                      className={inputClass}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-navy-900 py-2.5 text-sm font-bold text-white hover:bg-navy-950"
                  >
                    Sign In to Portal
                  </button>
                  <p className="text-center text-xs text-slate-500">
                    New merchant?{' '}
                    <button
                      type="button"
                      onClick={() => setAuthView('register')}
                      className="font-bold text-mpesa-600 hover:underline"
                    >
                      Sign Up here →
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleRegisterMerchant} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-navy-950">Onboard & Create Credentials</h2>
                      <p className="text-xs text-slate-500">
                        Submit business, payment, and KYC details. Status starts as PENDING.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={fillSampleMerchant}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                    >
                      Fill Sample
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMerchantType('PRIVATE')}
                      className={`rounded-lg border p-2 text-left text-xs font-bold ${
                        merchantType === 'PRIVATE' ? 'border-navy-900 bg-sky-50 text-navy-950' : 'border-slate-200'
                      }`}
                    >
                      Private Sector
                    </button>
                    <button
                      type="button"
                      onClick={() => setMerchantType('GOVERNMENT')}
                      className={`rounded-lg border p-2 text-left text-xs font-bold ${
                        merchantType === 'GOVERNMENT' ? 'border-navy-900 bg-sky-50 text-navy-950' : 'border-slate-200'
                      }`}
                    >
                      Government
                    </button>
                  </div>
                  <input
                    required
                    className={inputClass}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Business / Institution Name"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      className={inputClass}
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      placeholder="Reg / Gazette No."
                    />
                    <input
                      required
                      className={inputClass}
                      value={kraPin}
                      onChange={(e) => setKraPin(e.target.value)}
                      placeholder="KRA PIN"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <input
                      required
                      type="email"
                      className={inputClass}
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="Login Email"
                    />
                    <input
                      required
                      className={inputClass}
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="Phone (+2547...)"
                    />
                    <input
                      required
                      type="text"
                      className={inputClass}
                      value={onboardPassword}
                      onChange={(e) => setOnboardPassword(e.target.value)}
                      placeholder="Create Password"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      className={inputClass}
                      value={settlementAccount}
                      onChange={(e) => setSettlementAccount(e.target.value)}
                      placeholder="Settlement Account"
                    />
                    <input
                      className={inputClass}
                      value={onboardPaybill}
                      onChange={(e) => setOnboardPaybill(e.target.value)}
                      placeholder="Preferred Paybill (optional)"
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs">
                    <span className="truncate text-slate-600">
                      KYC Docs: {kycDocs.length} ({uploadedKycFiles.length} uploaded)
                    </span>
                    <label
                      htmlFor="signup-kyc-file"
                      className="cursor-pointer rounded bg-white px-2.5 py-1 font-semibold text-navy-900 shadow-sm hover:bg-sky-50"
                    >
                      Attach Files...
                    </label>
                    <input
                      id="signup-kyc-file"
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={handleKycFileSelect}
                      className="sr-only"
                    />
                  </div>
                  <label className="flex items-start gap-2 rounded-lg bg-sky-50 p-2.5 text-[11px] text-sky-950">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                    />
                    <span>{t.consentLabel}</span>
                  </label>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-mpesa-500 py-2.5 text-sm font-bold text-white hover:bg-mpesa-600"
                  >
                    Sign Up & Submit KYC
                  </button>
                  <p className="text-center text-xs text-slate-500">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => setAuthView('login')}
                      className="font-bold text-navy-900 hover:underline"
                    >
                      Sign In →
                    </button>
                  </p>
                </form>
              )}
            </section>

            {/* Right: Plaintext Demo Credentials */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
              <h2 className="text-base font-bold text-navy-950">Demo Credentials (Plaintext)</h2>
              <p className="mt-0.5 mb-4 text-xs text-slate-500">
                Click <strong>Use</strong> on any account below to pre-fill the login form and test role-mapped access.
              </p>
              <div className="space-y-2.5">
                {demoAccounts.map((acc) => (
                  <div
                    key={acc.email}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-navy-950">{acc.name}</strong>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            acc.role === 'COMPLIANCE_ADMIN'
                              ? 'bg-navy-900 text-white'
                              : 'bg-mpesa-500/15 text-mpesa-600'
                          }`}
                        >
                          {acc.role}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-600">
                        Email: <strong className="text-slate-900">{acc.email}</strong> · Password:{' '}
                        <strong className="text-slate-900">{acc.password}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView('login');
                        setLoginEmail(acc.email);
                        setLoginPassword(acc.password);
                      }}
                      className="rounded-lg border border-navy-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-sky-50"
                    >
                      Use
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20 lg:flex lg:pb-0">
      {/* Desktop Corporate Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between bg-navy-950 text-white lg:flex">
        <div>
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-mpesa-500 to-sky-500 text-sm font-extrabold tracking-wider text-white shadow-md">
              AP
            </div>
            <div>
              <div className="text-base font-bold tracking-tight">AfricaPay</div>
              <div className="text-[11px] text-slate-400">Farsight Africa Group</div>
            </div>
          </div>

          <nav className="space-y-1 px-3 py-5" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${
                  tab === item.key
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold ${
                    tab === item.key ? 'bg-mpesa-500 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Network Rail Status Card (Kenyan Gateway Pattern) */}
        <div className="m-4 rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Gateway Rail Status
          </div>
          <div className="space-y-1.5 text-slate-200">
            <div className="flex items-center justify-between">
              <span>Safaricom Daraja</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Operational
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Visa / Mastercard</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Operational
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full rounded-lg border border-red-400/30 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25"
          >
            Logout ({currentUser.email})
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-mpesa-500 to-navy-900 text-xs font-extrabold text-white lg:hidden">
                AP
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold text-navy-950 sm:text-lg">
                    {navItems.find((n) => n.key === tab)?.label}
                  </h1>
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                    Sandbox
                  </span>
                </div>
                <p className="hidden text-xs text-slate-500 sm:block">{t.subtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                <span className="font-semibold text-navy-950">{currentUser.name}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    role === 'COMPLIANCE_ADMIN'
                      ? 'bg-navy-900 text-white'
                      : 'bg-mpesa-500/15 text-mpesa-600'
                  }`}
                >
                  {role === 'COMPLIANCE_ADMIN' ? 'ADMIN' : 'MERCHANT'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setHideBalances(!hideBalances)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                title="Toggle balance privacy"
              >
                {hideBalances ? 'Show KES' : 'Hide KES'}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                Logout
              </button>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                    lang === 'en' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('sw')}
                  className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                    lang === 'sw' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  SW
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          {toastPopup}
          {confirmModal}
          {filePreviewModal}

          {/* Verdict Row (Role-Scoped KPI Cards) */}
          {isMerchantView ? (
            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Merchant metrics">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-mpesa-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  My Completed Volume (KES)
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">
                  {hideBalances ? 'KES ••••••' : `KES ${completedVolume.toLocaleString()}`}
                </div>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-mpesa-600">{mpesaShare}% M-Pesa</span>
                  <span>·</span>
                  <span>{100 - mpesaShare}% Card</span>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-navy-900" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Merchant Account Status
                </div>
                <div className="mt-2">
                  <StatusBadge status={activeMerchantAccount?.merchantStatus || 'PENDING'} />
                </div>
                <div className="mt-2 text-[11px] text-slate-500">
                  {activeMerchantAccount?.businessName || 'My Business'}
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  KYC Verification Status
                </div>
                <div className="mt-2">
                  <StatusBadge status={activeMerchantAccount?.kycStatus || 'PENDING'} />
                </div>
                <div className="mt-2 text-[11px] text-slate-500">
                  {activeMerchantAccount?.kycDocuments.length || 0} document(s) submitted
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  My Settlement Batches
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">
                  {scopedSettlements.length}
                </div>
                <div className="mt-2 text-[11px] font-mono text-slate-500">
                  {activeMerchantAccount?.settlementAccount || '—'}
                </div>
              </div>
            </section>
          ) : (
            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Admin metrics">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-mpesa-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Platform Volume (KES)
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">
                  {hideBalances ? 'KES ••••••' : `KES ${completedVolume.toLocaleString()}`}
                </div>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-mpesa-600">{mpesaShare}% M-Pesa</span>
                  <span>·</span>
                  <span>{100 - mpesaShare}% Card</span>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-navy-900" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Pending Merchant Approvals
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">
                  {pendingMerchantCount}
                </div>
                <div className="mt-2 text-[11px] text-slate-500">Account & rail activation queue</div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t.statPendingKyc}
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">{pendingKycCount}</div>
                <div className="mt-2 text-[11px] text-slate-500">Compliance document review</div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" />
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Active Merchants (Fully Approved)
                </div>
                <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">
                  {approvedMerchants.length} / {merchants.length}
                </div>
                <div className="mt-2 text-[11px] text-slate-500">Both KYC & Account approved</div>
              </div>
            </section>
          )}

          {/* TAB 1: ONBOARDING & KYC */}
          {tab === 'onboarding' && (
            <div className={isMerchantView ? 'grid grid-cols-1 items-start gap-6 lg:grid-cols-12' : 'mx-auto max-w-3xl'}>
              <section
                className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 ${
                  isMerchantView ? 'lg:col-span-5' : ''
                }`}
              >
                <div className="mb-6 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-navy-950 sm:text-lg">{t.registerTitle}</h2>
                    <p className="mt-1 text-xs text-slate-500">{t.registerSubtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={fillSampleMerchant}
                    className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 transition hover:bg-slate-100"
                  >
                    {t.fillSample}
                  </button>
                </div>

                {/* Exquisite 3-Step Connected Progress Stepper */}
                <div className="mb-7 flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3.5">
                  {(
                    [
                      [1, t.step1, 'Entity & Tax'],
                      [2, t.step2, 'Bank & Rails'],
                      [3, t.step3, 'Docs & DPA'],
                    ] as [OnboardingStep, string, string][]
                  ).map(([sNum, sLabel, sSub], idx) => {
                    const isActive = step === sNum;
                    const isDone = step > sNum;
                    return (
                      <React.Fragment key={sNum}>
                        <button
                          type="button"
                          onClick={() => goToOnboardingStep(sNum)}
                          className="group flex items-center gap-2.5 text-left focus:outline-none"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                              isDone
                                ? 'bg-mpesa-500 text-white shadow-sm'
                                : isActive
                                ? 'bg-navy-900 text-white ring-4 ring-navy-900/15 shadow-sm'
                                : 'border border-slate-300 bg-white text-slate-500 group-hover:border-navy-900/40'
                            }`}
                          >
                            {isDone ? '✓' : sNum}
                          </span>
                          <span className="hidden sm:block">
                            <span
                              className={`block text-xs font-bold leading-tight ${
                                isActive ? 'text-navy-950' : isDone ? 'text-mpesa-600' : 'text-slate-500'
                              }`}
                            >
                              {sLabel}
                            </span>
                            <span className="block text-[10px] text-slate-400">{sSub}</span>
                          </span>
                          <span
                            className={`text-xs font-bold sm:hidden ${
                              isActive ? 'text-navy-950' : isDone ? 'text-mpesa-600' : 'text-slate-500'
                            }`}
                          >
                            {sLabel}
                          </span>
                        </button>
                        {idx < 2 && (
                          <div
                            className={`h-0.5 flex-1 rounded-full transition ${
                              step > sNum ? 'bg-mpesa-500' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                <form onSubmit={handleRegisterMerchant} className="space-y-5">
                  {step === 1 && (
                    <div className="space-y-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">{t.merchantType}</label>
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setMerchantType('PRIVATE')}
                            className={`rounded-xl border p-3 text-left transition ${
                              merchantType === 'PRIVATE'
                                ? 'border-navy-900 bg-sky-50/70 ring-2 ring-navy-900/15'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-xs font-bold text-navy-950">Private Sector</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">SMEs, Retail & Enterprises</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMerchantType('GOVERNMENT')}
                            className={`rounded-xl border p-3 text-left transition ${
                              merchantType === 'GOVERNMENT'
                                ? 'border-navy-900 bg-sky-50/70 ring-2 ring-navy-900/15'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-xs font-bold text-navy-950">Government</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">Ministries, Counties & Parastatals</div>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="bname" className="mb-1 block text-xs font-semibold text-slate-700">
                          {t.businessName}
                        </label>
                        <input
                          id="bname"
                          required
                          className={inputClass}
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="e.g. Rift Valley Traders Ltd"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="regno" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.regNumber}
                          </label>
                          <input
                            id="regno"
                            required
                            className={inputClass}
                            value={registrationNumber}
                            onChange={(e) => setRegistrationNumber(e.target.value)}
                            placeholder="PVT-902311"
                          />
                        </div>
                        <div>
                          <label htmlFor="kra" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.kraPin}
                          </label>
                          <input
                            id="kra"
                            required
                            className={inputClass}
                            value={kraPin}
                            onChange={(e) => setKraPin(e.target.value)}
                            placeholder="P051234567X"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={() => goToOnboardingStep(2)}
                          className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-950"
                        >
                          Next: {t.step2} →
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-3.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="email" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.email}
                          </label>
                          <input
                            id="email"
                            type="email"
                            className={inputClass}
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="finance@company.co.ke"
                          />
                        </div>
                        <div>
                          <label htmlFor="phone" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.phone}
                          </label>
                          <input
                            id="phone"
                            className={inputClass}
                            value={contactPhone}
                            onChange={(e) => setContactPhone(e.target.value)}
                            placeholder="+2547..."
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="acc" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.settlementAcc}
                          </label>
                          <input
                            id="acc"
                            className={inputClass}
                            value={settlementAccount}
                            onChange={(e) => setSettlementAccount(e.target.value)}
                            placeholder="e.g. KCB-110928374"
                          />
                        </div>
                        <div>
                          <label htmlFor="onboard-pb" className="mb-1 block text-xs font-semibold text-slate-700">
                            Preferred Paybill / Till No.
                          </label>
                          <input
                            id="onboard-pb"
                            className={inputClass}
                            value={onboardPaybill}
                            onChange={(e) => setOnboardPaybill(e.target.value)}
                            placeholder="e.g. 522522 (optional)"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="onboard-pw" className="mb-1 block text-xs font-semibold text-slate-700">
                          Portal Login Password (for Merchant Login)
                        </label>
                        <input
                          id="onboard-pw"
                          type="text"
                          required
                          className={inputClass}
                          value={onboardPassword}
                          onChange={(e) => setOnboardPassword(e.target.value)}
                          placeholder="Merchant@2026"
                        />
                      </div>

                      <div>
                        <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Requested Payment Rails
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {PAYMENT_RAILS.map((rail) => {
                            const checked = preferredRails.includes(rail.id);
                            return (
                              <label
                                key={rail.id}
                                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setPreferredRails(
                                      checked
                                        ? preferredRails.filter((r) => r !== rail.id)
                                        : [...preferredRails, rail.id]
                                    )
                                  }
                                />
                                <span>{rail.title}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          ← Back
                        </button>
                        <button
                          type="button"
                          onClick={() => goToOnboardingStep(3)}
                          className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-950"
                        >
                          Next: {t.step3} →
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="space-y-3.5">
                      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <label htmlFor="kyc-file" className="block text-xs font-semibold text-slate-700">
                            {t.kycDoc}
                          </label>
                          <label
                            htmlFor="kyc-file"
                            className="cursor-pointer rounded-lg border border-navy-900/20 bg-white px-2.5 py-1 text-xs font-semibold text-navy-900 shadow-sm hover:bg-sky-50"
                          >
                            Browse Files...
                          </label>
                          <input
                            id="kyc-file"
                            type="file"
                            multiple
                            accept=".pdf,.png,.jpg,.jpeg"
                            onChange={handleKycFileSelect}
                            className="sr-only"
                          />
                        </div>
                        <div className="flex gap-2">
                          <input
                            id="kyc"
                            className={inputClass}
                            value={customDoc}
                            onChange={(e) => setCustomDoc(e.target.value)}
                            placeholder="Or type filename e.g. Business_Permit_2026.pdf"
                          />
                          <button
                            type="button"
                            onClick={() => addKycDoc(customDoc)}
                            className="shrink-0 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900"
                          >
                            Add
                          </button>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {PRESET_KYC_DOCS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => addKycDoc(preset)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-navy-900 hover:text-navy-900"
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {kycDocs.map((doc) => (
                            <span
                              key={doc}
                              className="inline-flex items-center gap-1.5 rounded-md bg-navy-900/10 px-2.5 py-1 text-xs font-semibold text-navy-900"
                            >
                              {doc}
                              <button
                                type="button"
                                onClick={() => removeKycDoc(doc)}
                                className="text-navy-900/60 hover:text-red-700"
                                aria-label={`Remove ${doc}`}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>

                      <label className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
                        <input
                          type="checkbox"
                          className="mt-0.5 rounded border-sky-400"
                          checked={consentAccepted}
                          onChange={(e) => setConsentAccepted(e.target.checked)}
                        />
                        <span>{t.consentLabel}</span>
                      </label>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          ← Back
                        </button>
                        <button
                          type="submit"
                          className="rounded-lg bg-mpesa-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-mpesa-600"
                        >
                          {t.submitOnboarding}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </section>

              {isMerchantView && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-navy-950">My Account & Approval Status</h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        You can submit all business, payment, and KYC details on the left and track your two approvals here.
                      </p>
                    </div>
                    {activeMerchantAccount && (
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-navy-900">
                        {activeMerchantAccount.id}
                      </span>
                    )}
                  </div>

                  {activeMerchantAccount ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            1. Merchant Account Approval
                          </div>
                          <div className="mt-2">
                            <StatusBadge status={activeMerchantAccount.merchantStatus} />
                          </div>
                          <p className="mt-2 text-xs text-slate-600">
                            {activeMerchantAccount.merchantStatus === 'APPROVED'
                              ? 'Your merchant account & payment rails are active.'
                              : activeMerchantAccount.merchantStatus === 'REJECTED'
                              ? 'Merchant account application was rejected. Contact support.'
                              : 'Operations team is reviewing your business & settlement setup.'}
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            2. KYC Verification Status
                          </div>
                          <div className="mt-2">
                            <StatusBadge status={activeMerchantAccount.kycStatus} />
                          </div>
                          <p className="mt-2 text-xs text-slate-600">
                            {activeMerchantAccount.kycStatus === 'APPROVED'
                              ? 'All KYC & statutory documents verified.'
                              : activeMerchantAccount.kycStatus === 'REJECTED'
                              ? 'KYC documents were rejected. Please re-upload valid documents.'
                              : 'Compliance officer is verifying your uploaded KYC documents.'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 text-xs">
                        <div className="mb-2 font-bold text-navy-950">Submitted Profile & Payment Setup</div>
                        <div className="grid grid-cols-1 gap-2 text-slate-700 sm:grid-cols-2">
                          <div>
                            <strong>Business:</strong> {activeMerchantAccount.businessName} (
                            {activeMerchantAccount.merchantType})
                          </div>
                          <div>
                            <strong>Reg / KRA PIN:</strong> {activeMerchantAccount.registrationNumber} ·{' '}
                            {activeMerchantAccount.kraPin}
                          </div>
                          <div>
                            <strong>Settlement Account:</strong> {activeMerchantAccount.settlementAccount}
                          </div>
                          <div>
                            <strong>Assigned Paybill:</strong> {activeMerchantAccount.paybillNumber || 'Pending'}
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {activeMerchantAccount.kycDocuments.map((doc) => (
                            <span key={doc} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                              {doc}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">Submit the onboarding form on the left to view your status.</p>
                  )}
                </section>
              )}
            </div>
          )}

          {/* TAB 1B (ADMIN ONLY): APPROVAL QUEUE */}
          {tab === 'approvals' && !isMerchantView && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-navy-950">Merchant & KYC Dual-Approval Queue</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Approve or reject KYC documents and Merchant Accounts independently. Newly onboarded accounts remain PENDING until approved.
                  </p>
                </div>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, ID, KRA PIN..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-navy-900 focus:outline-none sm:w-52"
                />
              </div>

              <div className="mb-4 flex flex-wrap gap-1.5">
                {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as KycFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setKycFilter(f)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      kycFilter === f
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2.5">Merchant</th>
                      <th className="px-3.5 py-2.5">KYC Docs</th>
                      <th className="px-3.5 py-2.5">KYC Verification</th>
                      <th className="px-3.5 py-2.5">Merchant Approval</th>
                      <th className="px-3.5 py-2.5">Checkout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredMerchants.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-slate-900">{m.businessName}</div>
                          <div className="text-xs text-slate-500">
                            {m.id} · {m.merchantType} · {m.kraPin}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex max-w-[210px] flex-wrap gap-1">
                            {m.kycDocuments.map((doc) => {
                              const stored = m.kycFiles?.find((f) => f.fileName === doc);
                              return stored ? (
                                <button
                                  key={doc}
                                  type="button"
                                  onClick={() => setPreviewFile(stored)}
                                  className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-navy-900 hover:bg-sky-100"
                                  title="Preview uploaded KYC file from SQLite"
                                >
                                  <span>{doc}</span>
                                  <span className="text-[10px] text-sky-700">View</span>
                                </button>
                              ) : (
                                <span
                                  key={doc}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                                >
                                  {doc}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="mb-1.5">
                            <StatusBadge status={m.kycStatus} />
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => handleKycDecision(m.id, 'APPROVED')}
                              className="rounded bg-mpesa-500 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-mpesa-600"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleKycDecision(m.id, 'REJECTED')}
                              className="rounded bg-red-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-800"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={kraLoading}
                              onClick={() =>
                                handleVerifyKra({ merchantId: m.id, mode: 'BY_PIN', kraPin: m.kraPin })
                              }
                              className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-navy-900 hover:bg-sky-100 disabled:opacity-50"
                            >
                              Verify KRA
                            </button>
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="mb-1.5">
                            <StatusBadge status={m.merchantStatus} />
                          </div>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => handleMerchantApproval(m.id, 'APPROVED')}
                              className="rounded bg-navy-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-navy-950"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMerchantApproval(m.id, 'REJECTED')}
                              className="rounded bg-red-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-800"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          {m.kycStatus === 'APPROVED' && m.merchantStatus === 'APPROVED' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMerchantId(m.id);
                                setTab('checkout');
                              }}
                              className="rounded-md border border-navy-900/20 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-sky-100"
                            >
                              Pay →
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Locked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* KRA GavaConnect PIN Checker Panel */}
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-navy-950">KRA GavaConnect PIN Checker (Sandbox)</h3>
                    <p className="text-[11px] text-slate-500">
                      {kraStatus.configured
                        ? `Connected to ${kraStatus.baseUrl} — test Company Docs (COMP) or Personal ID (KE).`
                        : 'Set KRA_CONSUMER_KEY & KRA_CONSUMER_SECRET on Render to enable live KRA sandbox checks.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setKraTestMode('BY_ID');
                        setKraTaxpayerType('COMP');
                        setKraQueryValue('0000200S4304');
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Sample Company (COMP)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setKraTestMode('BY_ID');
                        setKraTaxpayerType('KE');
                        setKraQueryValue('41789723');
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Sample Personal ID (KE)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setKraTestMode('BY_PIN');
                        setKraQueryValue('P318295670X');
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Sample PIN
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">Lookup Mode</label>
                    <select
                      value={kraTestMode}
                      onChange={(e) => setKraTestMode(e.target.value as 'BY_ID' | 'BY_PIN')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="BY_ID">By ID / Company Reg</option>
                      <option value="BY_PIN">By KRA PIN</option>
                    </select>
                  </div>
                  {kraTestMode === 'BY_ID' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">Taxpayer Type</label>
                      <select
                        value={kraTaxpayerType}
                        onChange={(e) => setKraTaxpayerType(e.target.value as 'COMP' | 'KE')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="COMP">Company (COMP)</option>
                        <option value="KE">Personal Kenyan ID (KE)</option>
                      </select>
                    </div>
                  )}
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {kraTestMode === 'BY_PIN' ? 'KRA PIN' : 'ID / Registration Number'}
                    </label>
                    <input
                      value={kraQueryValue}
                      onChange={(e) => setKraQueryValue(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={kraLoading}
                    onClick={() =>
                      handleVerifyKra(
                        kraTestMode === 'BY_ID'
                          ? { mode: 'BY_ID', taxpayerType: kraTaxpayerType, taxpayerId: kraQueryValue }
                          : { mode: 'BY_PIN', kraPin: kraQueryValue }
                      )
                    }
                    className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-950 disabled:opacity-50"
                  >
                    {kraLoading ? 'Checking...' : 'Check with KRA'}
                  </button>
                </div>

                {kraVerifyResult && (
                  <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                    {JSON.stringify(kraVerifyResult, null, 2)}
                  </pre>
                )}
              </div>
            </section>
          )}

          {/* TAB 2: M-PESA & CARD CHECKOUT (MERGED MOBILE + WEB) */}
          {tab === 'checkout' && (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
                <h2 className="mb-4 text-base font-bold text-navy-950">{t.checkoutTitle}</h2>
                <form onSubmit={handleInitiatePayment} className="space-y-4">
                  {!isMerchantView && (
                    <div>
                      <label htmlFor="sel-mrc" className="mb-1 block text-xs font-semibold text-slate-700">
                        {t.selectMerchant}
                      </label>
                      <select
                        id="sel-mrc"
                        className={inputClass}
                        value={selectedMerchantId}
                        onChange={(e) => setSelectedMerchantId(e.target.value)}
                      >
                        {approvedMerchants.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.businessName} ({m.merchantType})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Linked KYC & Settlement Profile Banner */}
                  {selectedMerchant && (
                    <div
                      className={`rounded-xl border p-3.5 text-xs ${
                        selectedMerchant.kycStatus === 'APPROVED' && selectedMerchant.merchantStatus === 'APPROVED'
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : 'border-amber-200 bg-amber-50/80'
                      }`}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-navy-950">
                          {isMerchantView ? 'My Account:' : 'Linked Profile:'} {selectedMerchant.businessName} (
                          {selectedMerchant.id})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={`KYC: ${selectedMerchant.kycStatus}`} />
                          <StatusBadge status={`ACC: ${selectedMerchant.merchantStatus}`} />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-700 sm:grid-cols-3">
                        <div>
                          <span className="font-semibold text-slate-500">KRA PIN:</span> {selectedMerchant.kraPin}
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Paybill No:</span>{' '}
                          <span className="font-mono font-bold text-mpesa-600">
                            {selectedMerchant.paybillNumber || '400200'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Settlement:</span>{' '}
                          <span className="font-mono font-semibold">{selectedMerchant.settlementAccount}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4 Dedicated Payment Rail Tabs */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">{t.channel}</label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist" aria-label="Payment rails">
                      {PAYMENT_RAILS.map((rail) => {
                        const selected = channel === rail.id;
                        const isMpesa = rail.badge === 'MPESA';
                        return (
                          <button
                            key={rail.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => handleChannelSelect(rail.id)}
                            className={`rounded-xl border px-3 py-2.5 text-left transition ${
                              selected
                                ? isMpesa
                                  ? 'border-mpesa-500 bg-mpesa-500 text-white shadow-sm'
                                  : 'border-navy-900 bg-navy-900 text-white shadow-sm'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="text-xs font-bold">{rail.title}</div>
                            <div className={`mt-0.5 text-[10px] ${selected ? 'text-white/85' : 'text-slate-500'}`}>
                              {rail.subtitle}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* TAB PANEL A: M-PESA STK PUSH */}
                  {channel === 'MPESA_STK' && (
                    <div className="space-y-3 rounded-xl border border-emerald-200 bg-slate-50/70 p-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="stk-phone" className="mb-1 block text-xs font-semibold text-slate-700">
                            Customer Safaricom Number
                          </label>
                          <input
                            id="stk-phone"
                            required
                            className={inputClass}
                            value={customerPhoneOrCard}
                            onChange={(e) => setCustomerPhoneOrCard(e.target.value)}
                            placeholder="+254704344030"
                          />
                        </div>
                        <div>
                          <label htmlFor="stk-amt" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.amount}
                          </label>
                          <input
                            id="stk-amt"
                            type="number"
                            min="1"
                            required
                            className={inputClass}
                            value={amountKes}
                            onChange={(e) => setAmountKes(e.target.value)}
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="stk-ref" className="mb-1 block text-xs font-semibold text-slate-700">
                          Account / Invoice Reference
                        </label>
                        <input
                          id="stk-ref"
                          required
                          className={inputClass}
                          value={accountReference}
                          onChange={(e) => setAccountReference(e.target.value)}
                          placeholder="INV-2026-001"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-slate-800">
                            Safaricom Daraja Sandbox (Shortcode {darajaStatus.shortcode})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {darajaStatus.configured
                              ? 'Live Daraja OAuth & STK Push enabled on server.'
                              : 'Env vars not set on server — using local mock simulator.'}
                          </div>
                        </div>
                        {darajaStatus.configured && (
                          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-mpesa-600">
                            <input
                              type="checkbox"
                              checked={useDarajaSandbox}
                              onChange={(e) => setUseDarajaSandbox(e.target.checked)}
                            />
                            <span>Use Live Sandbox</span>
                          </label>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB PANEL B: M-PESA PAYBILL (C2B) */}
                  {channel === 'MPESA_C2B' && (
                    <div className="space-y-3 rounded-xl border border-emerald-200 bg-slate-50/70 p-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="pb-no" className="mb-1 block text-xs font-semibold text-slate-700">
                            Linked Merchant Paybill No.
                          </label>
                          <input
                            id="pb-no"
                            readOnly
                            className={`${inputClass} bg-slate-100 font-mono font-bold text-mpesa-600`}
                            value={selectedMerchant?.paybillNumber || '400200'}
                          />
                        </div>
                        <div>
                          <label htmlFor="pb-acc" className="mb-1 block text-xs font-semibold text-slate-700">
                            Account / Bill Reference
                          </label>
                          <input
                            id="pb-acc"
                            required
                            className={inputClass}
                            value={accountReference}
                            onChange={(e) => setAccountReference(e.target.value)}
                            placeholder="INV-2026-001"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="pb-phone" className="mb-1 block text-xs font-semibold text-slate-700">
                            Customer Phone (+254...)
                          </label>
                          <input
                            id="pb-phone"
                            required
                            className={inputClass}
                            value={customerPhoneOrCard}
                            onChange={(e) => setCustomerPhoneOrCard(e.target.value)}
                          />
                        </div>
                        <div>
                          <label htmlFor="pb-amt" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.amount}
                          </label>
                          <input
                            id="pb-amt"
                            type="number"
                            min="1"
                            required
                            className={inputClass}
                            value={amountKes}
                            onChange={(e) => setAmountKes(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-white p-3 text-xs text-slate-700">
                        <div className="font-bold text-mpesa-600">Lipa na M-Pesa Paybill Instructions</div>
                        <div className="mt-1">
                          1. M-Pesa → Lipa na M-Pesa → Paybill · 2. Business No:{' '}
                          <strong className="font-mono">{selectedMerchant?.paybillNumber || '400200'}</strong> · 3. Account:{' '}
                          <strong className="font-mono">{accountReference || 'INV-2026-001'}</strong>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB PANEL C & D: VISA CARD & MASTERCARD */}
                  {isCardChannel && (
                    <div className="space-y-3 rounded-xl border border-sky-200 bg-slate-50/70 p-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="ch-name" className="mb-1 block text-xs font-semibold text-slate-700">
                            Cardholder Name
                          </label>
                          <input
                            id="ch-name"
                            required
                            className={inputClass}
                            value={cardholderName}
                            onChange={(e) => setCardholderName(e.target.value.toUpperCase())}
                          />
                        </div>
                        <div>
                          <label htmlFor="bill-email" className="mb-1 block text-xs font-semibold text-slate-700">
                            Receipt / Billing Email
                          </label>
                          <input
                            id="bill-email"
                            type="email"
                            required
                            className={inputClass}
                            value={billingEmail}
                            onChange={(e) => setBillingEmail(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label htmlFor="card-num" className="text-xs font-semibold text-slate-700">
                            {channel === 'VISA' ? 'Visa' : 'Mastercard'} Card Number
                          </label>
                          <span
                            className={`text-[11px] font-bold ${
                              isCardBrandMatch ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isCardBrandMatch
                              ? `✓ Valid ${detectedCardBrand}`
                              : `Detected: ${detectedCardBrand} (need 16-digit ${channel})`}
                          </span>
                        </div>
                        <input
                          id="card-num"
                          required
                          inputMode="numeric"
                          className={`${inputClass} font-mono tracking-wider`}
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardInput(e.target.value))}
                          placeholder={channel === 'VISA' ? '4111 1111 1111 1111' : '5500 0000 0000 0004'}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="card-exp" className="mb-1 block text-xs font-semibold text-slate-700">
                            Expiry (MM/YY)
                          </label>
                          <input
                            id="card-exp"
                            required
                            inputMode="numeric"
                            maxLength={5}
                            className={`${inputClass} font-mono`}
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                            placeholder="12/28"
                          />
                        </div>
                        <div>
                          <label htmlFor="card-cvv" className="mb-1 block text-xs font-semibold text-slate-700">
                            CVV
                          </label>
                          <input
                            id="card-cvv"
                            required
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            className={`${inputClass} font-mono`}
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="424"
                          />
                        </div>
                        <div>
                          <label htmlFor="card-amt" className="mb-1 block text-xs font-semibold text-slate-700">
                            {t.amount}
                          </label>
                          <input
                            id="card-amt"
                            type="number"
                            min="1"
                            required
                            className={inputClass}
                            value={amountKes}
                            onChange={(e) => setAmountKes(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {darajaStage && (
                    <div
                      role="status"
                      className="flex items-start gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 shadow-sm"
                    >
                      <svg
                        className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-mpesa-600"
                        viewBox="0 0 24 24"
                        fill="none"
                      >
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                        />
                      </svg>
                      <div>
                        <div className="font-bold text-mpesa-600">Safaricom Daraja Sandbox Pipeline Active</div>
                        <div className="mt-0.5 text-[11px] leading-relaxed">{darajaStage}</div>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={paymentLoading}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      channel.startsWith('MPESA')
                        ? 'bg-mpesa-500 hover:bg-mpesa-600'
                        : 'bg-navy-900 hover:bg-navy-950'
                    }`}
                  >
                    {paymentLoading && (
                      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                        />
                      </svg>
                    )}
                    <span>
                      {paymentLoading
                        ? channel === 'MPESA_STK' && useDarajaSandbox && darajaStatus.configured
                          ? 'Prompting Safaricom Daraja Sandbox...'
                          : channel === 'MPESA_C2B'
                          ? `Confirming Payment for Account ${accountReference || 'INV-2026-001'}...`
                          : 'Processing Payment...'
                        : channel === 'MPESA_C2B'
                        ? `Confirm Payment (Account: ${accountReference || 'INV-2026-001'})`
                        : isCardChannel
                        ? `Authorize ${channel === 'VISA' ? 'Visa' : 'Mastercard'} Payment`
                        : t.initiateBtn}
                    </span>
                  </button>
                </form>
              </section>

              {/* Live Mobile STK Push / Receipt Preview */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                <h2 className="mb-4 text-base font-bold text-navy-950">{t.webhookTitle}</h2>
                {(paymentLoading || activeTxn?.channel === 'MPESA_STK') && (
                  <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[11px]">
                    <div className="mb-2 font-bold text-navy-950">
                      Daraja Sandbox Flow (Prompt → Callback)
                    </div>
                    <ol className="space-y-1.5 text-slate-700">
                      <li className="flex items-center gap-2">
                        <span className="font-bold text-mpesa-600">✓</span>
                        <span>
                          <strong>1. OAuth Token:</strong> Bearer token fetched from{' '}
                          <code className="text-[10px]">sandbox.safaricom.co.ke</code>
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="font-bold text-mpesa-600">{paymentLoading ? '⟳' : '✓'}</span>
                        <span>
                          <strong>2. STK Push Request:</strong> Signed Base64 payload sent for Shortcode{' '}
                          <code className="text-[10px]">{darajaStatus.shortcode}</code>
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="font-bold text-mpesa-600">{activeTxn ? '✓' : '…'}</span>
                        <span>
                          <strong>3. Sandbox Acceptance:</strong>{' '}
                          {activeTxn
                            ? `CheckoutRequestID: ${activeTxn.providerRef}`
                            : 'Waiting for Safaricom response...'}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span
                          className={`font-bold ${
                            activeTxn?.status === 'COMPLETED'
                              ? 'text-mpesa-600'
                              : activeTxn?.status === 'FAILED'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {activeTxn?.status === 'COMPLETED' ? '✓' : activeTxn?.status === 'FAILED' ? '✕' : '⏳'}
                        </span>
                        <span>
                          <strong>4. Async Callback:</strong>{' '}
                          {activeTxn?.status === 'PENDING'
                            ? 'Awaiting callback at /api/daraja/callback'
                            : `Finalized as ${activeTxn?.status || 'PENDING'}`}
                        </span>
                      </li>
                    </ol>
                    <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-900">
                      <strong>Sandbox Notice:</strong> Safaricom&apos;s Sandbox validates OAuth &amp; STK requests
                      and returns a real <code>CheckoutRequestID</code>, but does not send a live SIM PIN popup to
                      physical phones (Production only). Use <strong>Simulate Success</strong> below to complete the
                      callback flow.
                    </p>
                  </div>
                )}
                {activeTxn ? (
                  <div className="space-y-4">
                    <div className="mx-auto max-w-xs rounded-2xl border-4 border-slate-800 bg-slate-950 p-4 text-white shadow-xl">
                      <div className="mb-3 flex items-center justify-between text-[10px] text-slate-400">
                        <span>
                          {activeTxn.channel === 'MPESA_STK'
                            ? 'SAFARICOM M-PESA STK'
                            : activeTxn.channel === 'MPESA_C2B'
                            ? 'PAYBILL C2B RECONCILIATION'
                            : 'CARD 3DS2'}
                        </span>
                        <StatusBadge status={activeTxn.status} />
                      </div>
                      <div className="rounded-xl bg-white/10 p-3 text-xs">
                        <div className="text-slate-300">{activeTxn.merchantName}</div>
                        <div className="mt-1 text-xl font-extrabold tabular-nums">
                          KES {activeTxn.amountKes.toLocaleString()}
                        </div>
                        <div className="mt-2 text-[11px] text-slate-300">
                          {activeTxn.status === 'PENDING' && !activeTxn.channel.startsWith('MPESA') && (
                            <div className="mt-1 space-y-2 rounded-lg border border-white/15 bg-slate-900/90 p-2.5">
                              <div className="font-semibold text-sky-300">
                                {activeTxn.channel === 'VISA' ? 'Visa Secure 3DS2' : 'Mastercard ID Check'}
                              </div>
                              <div className="text-[10px] text-slate-300">
                                Card: {activeTxn.customerPhoneOrCard} · Enter bank OTP (test: <strong>123456</strong>)
                              </div>
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={otpCode}
                                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                                  className="w-24 rounded border border-slate-600 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
                                  aria-label="3DS2 OTP Code"
                                />
                                <button
                                  type="button"
                                  onClick={handleAuthorize3dsOtp}
                                  className="flex-1 rounded bg-sky-500 px-2 py-1 text-[11px] font-bold text-white hover:bg-sky-600"
                                >
                                  Verify OTP
                                </button>
                              </div>
                            </div>
                          )}
                          {activeTxn.status === 'PENDING' &&
                            activeTxn.channel === 'MPESA_STK' &&
                            `Prompt sent to ${activeTxn.customerPhoneOrCard}. Waiting for PIN...`}
                          {activeTxn.status === 'PENDING' &&
                            activeTxn.channel === 'MPESA_C2B' &&
                            `Paybill C2B queued for Account: ${activeTxn.reference} (${activeTxn.customerPhoneOrCard}).`}
                          {activeTxn.status === 'COMPLETED' &&
                            `Confirmed! Receipt: ${activeTxn.providerRef}`}
                          {activeTxn.status === 'FAILED' && 'Transaction cancelled or timed out.'}
                          {activeTxn.status === 'REVERSED' && 'Transaction reversed to customer.'}
                        </div>
                      </div>
                      <div className="mt-3 flex justify-between text-[10px] text-slate-400">
                        <span>{activeTxn.id}</span>
                        <span>{activeTxn.reference}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleWebhook(activeTxn.id, 'COMPLETED')}
                        className="rounded-lg bg-mpesa-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-mpesa-600"
                      >
                        Simulate Success
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWebhook(activeTxn.id, 'FAILED')}
                        className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        Simulate Failed
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWebhook(activeTxn.id, 'REVERSED')}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        Simulate Reversal
                      </button>
                      <button
                        type="button"
                        onClick={refreshAll}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Refresh Status
                      </button>
                    </div>

                    {activeTxn.gatewayTrace && (
                      <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-[11px] text-slate-200">
                        <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                          <span className="font-bold text-emerald-400">Gateway / Daraja API Log</span>
                          <span className="truncate max-w-[210px] font-mono text-[10px] text-slate-400">
                            {activeTxn.gatewayTrace.endpoint}
                          </span>
                        </div>
                        <div className="space-y-2.5 font-mono">
                          <div>
                            <div className="mb-1 text-[10px] font-bold uppercase text-sky-400">Request Payload</div>
                            <pre className="max-h-28 overflow-auto rounded bg-slate-900 p-2 text-[10px] leading-relaxed">
                              {JSON.stringify(activeTxn.gatewayTrace.requestPayload, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-1 text-[10px] font-bold uppercase text-emerald-400">Gateway Response</div>
                            <pre className="max-h-28 overflow-auto rounded bg-slate-900 p-2 text-[10px] leading-relaxed">
                              {JSON.stringify(activeTxn.gatewayTrace.responsePayload, null, 2)}
                            </pre>
                          </div>
                          {activeTxn.gatewayTrace.callbackPayload && (
                            <div>
                              <div className="mb-1 text-[10px] font-bold uppercase text-amber-400">
                                Callback / Webhook Payload
                              </div>
                              <pre className="max-h-28 overflow-auto rounded bg-slate-900 p-2 text-[10px] leading-relaxed">
                                {JSON.stringify(activeTxn.gatewayTrace.callbackPayload, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                    Initiate a payment on the left to preview the live M-Pesa STK Push screen and test idempotent webhook callbacks.
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: LEDGER & SETTLEMENTS */}
          {tab === 'ledger' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-navy-950">{t.txnLedgerTitle}</h2>
                  <div className="flex gap-1">
                    {(['ALL', 'MPESA', 'CARD'] as RailFilter[]).map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => setRailFilter(rf)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          railFilter === rf
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {rf}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">ID / Ref</th>
                        <th className="px-3 py-2.5">Merchant</th>
                        <th className="px-3 py-2.5">Rail</th>
                        <th className="px-3 py-2.5">KES</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="font-semibold">{tx.id}</div>
                            <div className="text-xs text-slate-500">{tx.providerRef}</div>
                          </td>
                          <td className="px-3 py-2.5">{tx.merchantName}</td>
                          <td className="px-3 py-2.5">
                            <RailBadge ch={tx.channel} />
                          </td>
                          <td className="px-3 py-2.5 font-semibold tabular-nums">
                            {hideBalances ? '•••' : tx.amountKes.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={tx.status} />
                          </td>
                          <td className="px-3 py-2.5">
                            {tx.status === 'COMPLETED' ? (
                              <button
                                type="button"
                                onClick={() => handleRefundTransaction(tx.id)}
                                className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                              >
                                Refund
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-navy-950">{t.settlementTitle}</h2>
                  <button
                    type="button"
                    onClick={exportSettlementsCsv}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                  >
                    Export CSV
                  </button>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Batch</th>
                        <th className="px-3 py-2.5">Merchant</th>
                        <th className="px-3 py-2.5">Gross</th>
                        <th className="px-3 py-2.5">Fee (1.5%)</th>
                        <th className="px-3 py-2.5">Net</th>
                        <th className="px-3 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {scopedSettlements.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">{s.id}</td>
                          <td className="px-3 py-2.5">{s.merchantName}</td>
                          <td className="px-3 py-2.5 tabular-nums">{s.grossKes.toLocaleString()}</td>
                          <td className="px-3 py-2.5 tabular-nums">{s.feeKes.toLocaleString()}</td>
                          <td className="px-3 py-2.5 font-bold tabular-nums">{s.netKes.toLocaleString()}</td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={s.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: AUDIT */}
          {tab === 'audit' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-navy-950">{t.auditTitle}</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                      <th className="px-3.5 py-2.5">Actor</th>
                      <th className="px-3.5 py-2.5">Action</th>
                      <th className="px-3.5 py-2.5">Entity</th>
                      <th className="px-3.5 py-2.5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {scopedAuditLogs.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 text-xs text-slate-500">
                          {new Date(a.timestamp).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium">{a.actor}</td>
                        <td className="px-3.5 py-2.5">
                          <StatusBadge status={a.action} />
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs">{a.entity}</td>
                        <td className="px-3.5 py-2.5 text-slate-700">{a.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Mobile Bottom App Navigation Bar */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden ${
          isMerchantView ? 'grid-cols-4' : 'grid-cols-5'
        }`}
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold transition ${
              tab === item.key ? 'text-mpesa-600' : 'text-slate-500'
            }`}
          >
            <span
              className={`mb-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                tab === item.key ? 'bg-mpesa-500/15 text-mpesa-600' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {item.icon}
            </span>
            <span className="truncate max-w-[80px]">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
