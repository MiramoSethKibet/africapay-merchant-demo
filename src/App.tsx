import React, { useEffect, useState } from 'react';
import type {
  AuditLog,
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

type Tab = 'onboarding' | 'checkout' | 'ledger' | 'audit';
type OnboardingStep = 1 | 2 | 3;
type KycFilter = 'ALL' | KycStatus;

const PRESET_KYC_DOCS = [
  'CR12_Certificate.pdf',
  'KRA_PIN_Cert.pdf',
  'Director_ID.pdf',
  'Gazette_Notice.pdf',
];

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [role, setRole] = useState<UserRole>('COMPLIANCE_ADMIN');
  const [tab, setTab] = useState<Tab>('onboarding');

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
  const [kycDocs, setKycDocs] = useState<string[]>(['CR12_Certificate.pdf', 'KRA_PIN_Cert.pdf']);
  const [customDoc, setCustomDoc] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(true);

  // Directory filter state
  const [kycFilter, setKycFilter] = useState<KycFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Checkout form state
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [channel, setChannel] = useState<PaymentChannel>('MPESA_STK');
  const [amountKes, setAmountKes] = useState('1500');
  const [customerPhoneOrCard, setCustomerPhoneOrCard] = useState('+254704344030');
  const [activeTxn, setActiveTxn] = useState<Transaction | null>(null);

  const t = copy[lang];

  async function refreshAll() {
    try {
      const [mRes, tRes, sRes, aRes] = await Promise.all([
        fetch('/api/merchants'),
        fetch('/api/transactions'),
        fetch('/api/settlements'),
        fetch('/api/audit-logs'),
      ]);
      const [mData, tData, sData, aData] = await Promise.all([
        mRes.json(),
        tRes.json(),
        sRes.json(),
        aRes.json(),
      ]);
      setMerchants(mData);
      setTransactions(tData);
      setSettlements(sData);
      setAuditLogs(aData);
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
  }

  function handleKycFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const newNames = Array.from(files)
      .map((f) => f.name)
      .filter((name) => !kycDocs.includes(name));
    if (newNames.length > 0) {
      setKycDocs([...kycDocs, ...newNames]);
    }
    e.target.value = '';
  }

  async function handleRegisterMerchant(e: React.FormEvent) {
    e.preventDefault();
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
        kycDocuments: kycDocs,
        consentAccepted,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Registration failed', isError: true });
      return;
    }
    setBanner({ text: `Merchant ${data.businessName} (${data.id}) registered as PENDING KYC.` });
    setBusinessName('');
    setRegistrationNumber('');
    setKraPin('');
    setContactEmail('');
    setContactPhone('');
    setSettlementAccount('');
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
      setBanner({ text: `KYC updated to ${kycStatus} for ${id}.` });
      await refreshAll();
    }
  }

  async function handleInitiatePayment(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch('/api/payments/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: selectedMerchantId,
        channel,
        amountKes: Number(amountKes),
        customerPhoneOrCard,
        idempotencyKey: `idem-${Date.now()}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ text: data.error || 'Payment initiation failed', isError: true });
      return;
    }
    setActiveTxn(data.transaction);
    setBanner({ text: `Payment ${data.transaction.id} initiated (PENDING). Trigger a webhook below.` });
    await refreshAll();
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

  const completedVolume = transactions
    .filter((tx) => tx.status === 'COMPLETED')
    .reduce((sum, tx) => sum + tx.amountKes, 0);
  const pendingKycCount = merchants.filter((m) => m.kycStatus === 'PENDING').length;
  const approvedMerchants = merchants.filter((m) => m.kycStatus === 'APPROVED');

  const filteredMerchants = merchants.filter((m) => {
    const matchesStatus = kycFilter === 'ALL' || m.kycStatus === kycFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.businessName.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.kraPin.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const badgeClass = (status: string) => {
    if (status === 'APPROVED' || status === 'COMPLETED' || status === 'SETTLED') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'PENDING' || status === 'PENDING_RECONCILIATION') {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    if (status === 'REJECTED' || status === 'FAILED' || status === 'REVERSED') {
      return 'bg-red-50 text-red-700 border-red-200';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const StatusBadge = ({ status }: { status: string }) => (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeClass(status)}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-900/15';

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 text-white shadow-lg">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-sky-500 text-sm font-extrabold tracking-wider text-white shadow-md">
              AP
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">AfricaPay Solutions</h1>
              <p className="text-xs text-slate-300">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-white/15 bg-white/10 p-1">
              <button
                type="button"
                onClick={() => setRole('MERCHANT')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  role === 'MERCHANT' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                {t.roleMerchant}
              </button>
              <button
                type="button"
                onClick={() => setRole('COMPLIANCE_ADMIN')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  role === 'COMPLIANCE_ADMIN' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                {t.roleAdmin}
              </button>
            </div>

            <div className="inline-flex rounded-lg border border-white/15 bg-white/10 p-1">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  lang === 'en' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('sw')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  lang === 'sw' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-200 hover:text-white'
                }`}
              >
                SW
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6">
        {banner && (
          <div
            role="status"
            className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium shadow-sm ${
              banner.isError
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="ml-4 text-xs font-bold opacity-60 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Platform metrics">
          {[
            { label: t.statMerchants, value: merchants.length, accent: 'from-navy-900 to-sky-500' },
            { label: t.statVolume, value: completedVolume.toLocaleString(), accent: 'from-emerald-600 to-teal-400' },
            { label: t.statPendingKyc, value: pendingKycCount, accent: 'from-amber-500 to-orange-400' },
            { label: t.statSettlements, value: settlements.length, accent: 'from-indigo-600 to-sky-400' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${stat.accent}`} />
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-navy-950">{stat.value}</div>
            </div>
          ))}
        </section>

        {/* Navigation Tabs */}
        <nav className="mb-6 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
          {(
            [
              ['onboarding', t.tabOnboarding],
              ['checkout', t.tabCheckout],
              ['ledger', t.tabLedger],
              ['audit', t.tabAudit],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                tab === key
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* TAB 1: ONBOARDING & KYC */}
        {tab === 'onboarding' && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left: 3-Step Merchant Registration Wizard */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-navy-950">{t.registerTitle}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">{t.registerSubtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={fillSampleMerchant}
                  className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                >
                  {t.fillSample}
                </button>
              </div>

              {/* 3-Step Stepper */}
              <div className="mb-5 grid grid-cols-3 gap-2">
                {(
                  [
                    [1, t.step1],
                    [2, t.step2],
                    [3, t.step3],
                  ] as [OnboardingStep, string][]
                ).map(([sNum, sLabel]) => {
                  const isActive = step === sNum;
                  const isDone = step > sNum;
                  return (
                    <button
                      key={sNum}
                      type="button"
                      onClick={() => setStep(sNum)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition ${
                        isActive
                          ? 'border-navy-900 bg-sky-50 text-navy-900'
                          : isDone
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current bg-white text-[11px] font-bold">
                        {isDone ? '✓' : sNum}
                      </span>
                      <span className="truncate">{sLabel}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleRegisterMerchant}>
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
                        onClick={() => setStep(2)}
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

                    <div>
                      <label htmlFor="acc" className="mb-1 block text-xs font-semibold text-slate-700">
                        {t.settlementAcc}
                      </label>
                      <input
                        id="acc"
                        className={inputClass}
                        value={settlementAccount}
                        onChange={(e) => setSettlementAccount(e.target.value)}
                        placeholder="e.g. KCB-110928374 or CBK-0100..."
                      />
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
                        onClick={() => setStep(3)}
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
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
                      >
                        {t.submitOnboarding}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            </section>

            {/* Right: Merchant Directory & KYC Review */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-navy-950">{t.merchantListTitle}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">{t.merchantListSubtitle}</p>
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
                      <th className="px-3.5 py-2.5">Category</th>
                      <th className="px-3.5 py-2.5">KYC Docs</th>
                      <th className="px-3.5 py-2.5">Status</th>
                      {role === 'COMPLIANCE_ADMIN' && <th className="px-3.5 py-2.5">Review</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredMerchants.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-slate-900">{m.businessName}</div>
                          <div className="text-xs text-slate-500">
                            {m.id} · {m.kraPin}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {m.merchantType}
                          </span>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex max-w-[200px] flex-wrap gap-1">
                            {m.kycDocuments.map((doc) => (
                              <span
                                key={doc}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                              >
                                {doc}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <StatusBadge status={m.kycStatus} />
                        </td>
                        {role === 'COMPLIANCE_ADMIN' && (
                          <td className="px-3.5 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleKycDecision(m.id, 'APPROVED')}
                                className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleKycDecision(m.id, 'REJECTED')}
                                className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800"
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredMerchants.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                          No merchants match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: CHECKOUT */}
        {tab === 'checkout' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-navy-950">{t.checkoutTitle}</h2>
              <form onSubmit={handleInitiatePayment} className="space-y-3.5">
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
                <div>
                  <label htmlFor="chan" className="mb-1 block text-xs font-semibold text-slate-700">
                    {t.channel}
                  </label>
                  <select
                    id="chan"
                    className={inputClass}
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as PaymentChannel)}
                  >
                    <option value="MPESA_STK">M-Pesa Daraja STK Push</option>
                    <option value="MPESA_C2B">M-Pesa C2B Paybill</option>
                    <option value="VISA">Visa Card</option>
                    <option value="MASTERCARD">Mastercard</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="amt" className="mb-1 block text-xs font-semibold text-slate-700">
                    {t.amount}
                  </label>
                  <input
                    id="amt"
                    type="number"
                    min="1"
                    required
                    className={inputClass}
                    value={amountKes}
                    onChange={(e) => setAmountKes(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="cust" className="mb-1 block text-xs font-semibold text-slate-700">
                    {t.customerRef}
                  </label>
                  <input
                    id="cust"
                    required
                    className={inputClass}
                    value={customerPhoneOrCard}
                    onChange={(e) => setCustomerPhoneOrCard(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-950"
                >
                  {t.initiateBtn}
                </button>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-navy-950">{t.webhookTitle}</h2>
              {activeTxn ? (
                <div className="space-y-2 text-sm">
                  <p>
                    <strong className="text-slate-600">Transaction:</strong> {activeTxn.id} ({activeTxn.reference})
                  </p>
                  <p>
                    <strong className="text-slate-600">Merchant:</strong> {activeTxn.merchantName}
                  </p>
                  <p>
                    <strong className="text-slate-600">Channel & Amount:</strong> {activeTxn.channel} — KES{' '}
                    {activeTxn.amountKes.toLocaleString()}
                  </p>
                  <p className="flex items-center gap-2">
                    <strong className="text-slate-600">Status:</strong> <StatusBadge status={activeTxn.status} />
                  </p>
                  <p>
                    <strong className="text-slate-600">Provider Ref:</strong> {activeTxn.providerRef}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-3">
                    <button
                      type="button"
                      onClick={() => handleWebhook(activeTxn.id, 'COMPLETED')}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Simulate Success Callback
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
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Initiate a payment on the left to test Daraja / Card webhook callbacks and idempotency.
                </p>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: TRANSACTIONS & SETTLEMENTS */}
        {tab === 'ledger' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-navy-950">{t.txnLedgerTitle}</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">ID / Ref</th>
                      <th className="px-3 py-2.5">Merchant</th>
                      <th className="px-3 py-2.5">Channel</th>
                      <th className="px-3 py-2.5">KES</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold">{tx.id}</div>
                          <div className="text-xs text-slate-500">{tx.providerRef}</div>
                        </td>
                        <td className="px-3 py-2.5">{tx.merchantName}</td>
                        <td className="px-3 py-2.5">{tx.channel}</td>
                        <td className="px-3 py-2.5 font-semibold">{tx.amountKes.toLocaleString()}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={tx.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-base font-bold text-navy-950">{t.settlementTitle}</h2>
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
                    {settlements.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2.5">{s.id}</td>
                        <td className="px-3 py-2.5">{s.merchantName}</td>
                        <td className="px-3 py-2.5">{s.grossKes.toLocaleString()}</td>
                        <td className="px-3 py-2.5">{s.feeKes.toLocaleString()}</td>
                        <td className="px-3 py-2.5 font-bold">{s.netKes.toLocaleString()}</td>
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
                  {auditLogs.map((a) => (
                    <tr key={a.id}>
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
  );
}
