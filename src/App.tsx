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

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [role, setRole] = useState<UserRole>('COMPLIANCE_ADMIN');
  const [tab, setTab] = useState<Tab>('onboarding');

  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);

  // Onboarding form state
  const [businessName, setBusinessName] = useState('');
  const [merchantType, setMerchantType] = useState<MerchantType>('PRIVATE');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [kraPin, setKraPin] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [settlementAccount, setSettlementAccount] = useState('');
  const [kycDocName, setKycDocName] = useState('CR12_and_KRA_PIN.pdf');
  const [consentAccepted, setConsentAccepted] = useState(true);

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
        kycDocuments: [kycDocName],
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

  const statusBadge = (status: string) => {
    if (status === 'APPROVED' || status === 'COMPLETED' || status === 'SETTLED') return 'badge badge-green';
    if (status === 'PENDING' || status === 'PENDING_RECONCILIATION') return 'badge badge-amber';
    if (status === 'REJECTED' || status === 'FAILED' || status === 'REVERSED') return 'badge badge-red';
    return 'badge badge-slate';
  };

  return (
    <div>
      <header className="topbar">
        <div className="brand">
          <h1>AfricaPay Solutions</h1>
          <span>{t.subtitle}</span>
        </div>
        <div className="controls">
          <button
            type="button"
            className={`pill-btn ${role === 'MERCHANT' ? 'active' : ''}`}
            onClick={() => setRole('MERCHANT')}
          >
            {t.roleMerchant}
          </button>
          <button
            type="button"
            className={`pill-btn ${role === 'COMPLIANCE_ADMIN' ? 'active' : ''}`}
            onClick={() => setRole('COMPLIANCE_ADMIN')}
          >
            {t.roleAdmin}
          </button>
          <button
            type="button"
            className={`pill-btn ${lang === 'en' ? 'active' : ''}`}
            onClick={() => setLang('en')}
          >
            EN
          </button>
          <button
            type="button"
            className={`pill-btn ${lang === 'sw' ? 'active' : ''}`}
            onClick={() => setLang('sw')}
          >
            SW
          </button>
        </div>
      </header>

      <main className="container">
        {banner && (
          <div className={`alert ${banner.isError ? 'error' : ''}`} role="status">
            {banner.text}
          </div>
        )}

        <section className="stats-grid" aria-label="Platform metrics">
          <div className="stat-card">
            <div className="stat-label">{t.statMerchants}</div>
            <div className="stat-value">{merchants.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{t.statVolume}</div>
            <div className="stat-value">{completedVolume.toLocaleString()}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{t.statPendingKyc}</div>
            <div className="stat-value">{pendingKycCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">{t.statSettlements}</div>
            <div className="stat-value">{settlements.length}</div>
          </div>
        </section>

        <nav className="tabs" aria-label="Workspace sections">
          <button
            type="button"
            className={`tab-btn ${tab === 'onboarding' ? 'active' : ''}`}
            onClick={() => setTab('onboarding')}
          >
            {t.tabOnboarding}
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'checkout' ? 'active' : ''}`}
            onClick={() => setTab('checkout')}
          >
            {t.tabCheckout}
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => setTab('ledger')}
          >
            {t.tabLedger}
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'audit' ? 'active' : ''}`}
            onClick={() => setTab('audit')}
          >
            {t.tabAudit}
          </button>
        </nav>

        {tab === 'onboarding' && (
          <div className="grid-2">
            <section className="card">
              <h2>{t.registerTitle}</h2>
              <form onSubmit={handleRegisterMerchant}>
                <div className="field">
                  <label htmlFor="bname">{t.businessName}</label>
                  <input
                    id="bname"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Rift Valley Traders Ltd"
                  />
                </div>
                <div className="field">
                  <label htmlFor="mtype">{t.merchantType}</label>
                  <select
                    id="mtype"
                    value={merchantType}
                    onChange={(e) => setMerchantType(e.target.value as MerchantType)}
                  >
                    <option value="PRIVATE">Private Sector</option>
                    <option value="GOVERNMENT">Government / Public Entity</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="regno">{t.regNumber}</label>
                  <input
                    id="regno"
                    required
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="e.g. PVT-902311 or GOV-104"
                  />
                </div>
                <div className="field">
                  <label htmlFor="kra">{t.kraPin}</label>
                  <input
                    id="kra"
                    required
                    value={kraPin}
                    onChange={(e) => setKraPin(e.target.value)}
                    placeholder="e.g. P051234567X"
                  />
                </div>
                <div className="field">
                  <label htmlFor="email">{t.email}</label>
                  <input
                    id="email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="finance@company.co.ke"
                  />
                </div>
                <div className="field">
                  <label htmlFor="phone">{t.phone}</label>
                  <input
                    id="phone"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+2547..."
                  />
                </div>
                <div className="field">
                  <label htmlFor="acc">{t.settlementAcc}</label>
                  <input
                    id="acc"
                    value={settlementAccount}
                    onChange={(e) => setSettlementAccount(e.target.value)}
                    placeholder="e.g. KCB-110928374"
                  />
                </div>
                <div className="field">
                  <label htmlFor="kyc">{t.kycDoc}</label>
                  <input
                    id="kyc"
                    value={kycDocName}
                    onChange={(e) => setKycDocName(e.target.value)}
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                  />
                  <span>{t.consentLabel}</span>
                </label>
                <button type="submit" className="btn">
                  {t.submitOnboarding}
                </button>
              </form>
            </section>

            <section className="card">
              <h2>{t.merchantListTitle}</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Merchant</th>
                      <th>Type</th>
                      <th>KYC Docs</th>
                      <th>Status</th>
                      {role === 'COMPLIANCE_ADMIN' && <th>Review</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {merchants.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.businessName}</strong>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                            {m.id} · {m.kraPin}
                          </div>
                        </td>
                        <td>{m.merchantType}</td>
                        <td>{m.kycDocuments.join(', ')}</td>
                        <td>
                          <span className={statusBadge(m.kycStatus)}>{m.kycStatus}</span>
                        </td>
                        {role === 'COMPLIANCE_ADMIN' && (
                          <td>
                            <div className="action-row">
                              <button
                                type="button"
                                className="btn btn-sm btn-green"
                                onClick={() => handleKycDecision(m.id, 'APPROVED')}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-red"
                                onClick={() => handleKycDecision(m.id, 'REJECTED')}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'checkout' && (
          <div className="grid-2">
            <section className="card">
              <h2>{t.checkoutTitle}</h2>
              <form onSubmit={handleInitiatePayment}>
                <div className="field">
                  <label htmlFor="sel-mrc">{t.selectMerchant}</label>
                  <select
                    id="sel-mrc"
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
                <div className="field">
                  <label htmlFor="chan">{t.channel}</label>
                  <select
                    id="chan"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as PaymentChannel)}
                  >
                    <option value="MPESA_STK">M-Pesa Daraja STK Push</option>
                    <option value="MPESA_C2B">M-Pesa C2B Paybill</option>
                    <option value="VISA">Visa Card</option>
                    <option value="MASTERCARD">Mastercard</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="amt">{t.amount}</label>
                  <input
                    id="amt"
                    type="number"
                    min="1"
                    required
                    value={amountKes}
                    onChange={(e) => setAmountKes(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cust">{t.customerRef}</label>
                  <input
                    id="cust"
                    required
                    value={customerPhoneOrCard}
                    onChange={(e) => setCustomerPhoneOrCard(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn">
                  {t.initiateBtn}
                </button>
              </form>
            </section>

            <section className="card">
              <h2>{t.webhookTitle}</h2>
              {activeTxn ? (
                <div>
                  <p>
                    <strong>Transaction:</strong> {activeTxn.id} ({activeTxn.reference})
                  </p>
                  <p>
                    <strong>Merchant:</strong> {activeTxn.merchantName}
                  </p>
                  <p>
                    <strong>Channel & Amount:</strong> {activeTxn.channel} — KES{' '}
                    {activeTxn.amountKes.toLocaleString()}
                  </p>
                  <p>
                    <strong>Status:</strong>{' '}
                    <span className={statusBadge(activeTxn.status)}>{activeTxn.status}</span>
                  </p>
                  <p>
                    <strong>Provider Ref:</strong> {activeTxn.providerRef}
                  </p>
                  <div className="action-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-green"
                      onClick={() => handleWebhook(activeTxn.id, 'COMPLETED')}
                    >
                      Simulate Success Callback
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-red"
                      onClick={() => handleWebhook(activeTxn.id, 'FAILED')}
                    >
                      Simulate Failed
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-amber"
                      onClick={() => handleWebhook(activeTxn.id, 'REVERSED')}
                    >
                      Simulate Reversal
                    </button>
                  </div>
                </div>
              ) : (
                <p style={{ color: '#64748b' }}>
                  Initiate a payment on the left to test Daraja / Card webhook callbacks and idempotency.
                </p>
              )}
            </section>
          </div>
        )}

        {tab === 'ledger' && (
          <div className="grid-2">
            <section className="card">
              <h2>{t.txnLedgerTitle}</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID / Ref</th>
                      <th>Merchant</th>
                      <th>Channel</th>
                      <th>KES</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td>
                          <strong>{tx.id}</strong>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{tx.providerRef}</div>
                        </td>
                        <td>{tx.merchantName}</td>
                        <td>{tx.channel}</td>
                        <td>{tx.amountKes.toLocaleString()}</td>
                        <td>
                          <span className={statusBadge(tx.status)}>{tx.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <h2>{t.settlementTitle}</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Merchant</th>
                      <th>Gross</th>
                      <th>Fee (1.5%)</th>
                      <th>Net</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {settlements.map((s) => (
                      <tr key={s.id}>
                        <td>{s.id}</td>
                        <td>{s.merchantName}</td>
                        <td>{s.grossKes.toLocaleString()}</td>
                        <td>{s.feeKes.toLocaleString()}</td>
                        <td>
                          <strong>{s.netKes.toLocaleString()}</strong>
                        </td>
                        <td>
                          <span className={statusBadge(s.status)}>{s.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {tab === 'audit' && (
          <section className="card">
            <h2>{t.auditTitle}</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td>{new Date(a.timestamp).toLocaleString()}</td>
                      <td>{a.actor}</td>
                      <td>
                        <span className="badge badge-slate">{a.action}</span>
                      </td>
                      <td>{a.entity}</td>
                      <td>{a.details}</td>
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
