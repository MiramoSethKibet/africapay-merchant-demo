import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  AuditLog,
  GatewayTrace,
  KycFileMeta,
  KycStatus,
  Merchant,
  PaymentChannel,
  Settlement,
  Transaction,
  TransactionStatus,
  UserAccount,
} from './types';

export function initDatabase(dbPath?: string) {
  const targetPath = dbPath || process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data/africapay.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      merchantId TEXT
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id TEXT PRIMARY KEY,
      businessName TEXT NOT NULL,
      merchantType TEXT NOT NULL,
      registrationNumber TEXT NOT NULL,
      kraPin TEXT NOT NULL,
      contactEmail TEXT NOT NULL,
      contactPhone TEXT NOT NULL,
      settlementAccount TEXT NOT NULL,
      paybillNumber TEXT,
      supportedRails TEXT NOT NULL,
      kycDocuments TEXT NOT NULL,
      kycStatus TEXT NOT NULL DEFAULT 'PENDING',
      merchantStatus TEXT NOT NULL DEFAULT 'PENDING',
      consentAccepted INTEGER NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL,
      merchantId TEXT NOT NULL,
      merchantName TEXT NOT NULL,
      channel TEXT NOT NULL,
      amountKes REAL NOT NULL,
      customerPhoneOrCard TEXT NOT NULL,
      status TEXT NOT NULL,
      providerRef TEXT NOT NULL,
      idempotencyKey TEXT UNIQUE NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      gatewayTrace TEXT
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      merchantId TEXT NOT NULL,
      merchantName TEXT NOT NULL,
      grossKes REAL NOT NULL,
      feeKes REAL NOT NULL,
      netKes REAL NOT NULL,
      transactionCount INTEGER NOT NULL,
      status TEXT NOT NULL,
      settledAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      details TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kyc_files (
      id TEXT PRIMARY KEY,
      merchantId TEXT NOT NULL,
      fileName TEXT NOT NULL,
      mimeType TEXT NOT NULL,
      sizeBytes INTEGER NOT NULL,
      dataBlob BLOB NOT NULL,
      uploadedAt TEXT NOT NULL
    );
  `);

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount === 0) {
    seedDatabase(db);
  }

  return createDbStore(db);
}

function seedDatabase(db: Database.Database) {
  const insertUser = db.prepare(
    'INSERT INTO users (id, email, password, name, role, merchantId) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertUser.run('USR-ADMIN-1', 'admin@africapay.co.ke', 'Admin@2026', 'Compliance & Ops Admin', 'COMPLIANCE_ADMIN', null);
  insertUser.run('USR-MRC-1001', 'revenue@nairobiwater.go.ke', 'Merchant@2026', 'Nairobi Water & Sewerage Co.', 'MERCHANT', 'MRC-1001');
  insertUser.run('USR-MRC-1002', 'finance@savannahmart.co.ke', 'Merchant@2026', 'Savannah Mart Retail Ltd', 'MERCHANT', 'MRC-1002');
  insertUser.run('USR-MRC-1003', 'payments@huduma.go.ke', 'Merchant@2026', 'Huduma e-Services Portal', 'MERCHANT', 'MRC-1003');

  const insertMerchant = db.prepare(`
    INSERT INTO merchants (
      id, businessName, merchantType, registrationNumber, kraPin, contactEmail, contactPhone,
      settlementAccount, paybillNumber, supportedRails, kycDocuments, kycStatus, merchantStatus,
      consentAccepted, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertMerchant.run(
    'MRC-1001',
    'Nairobi Water & Sewerage Co.',
    'GOVERNMENT',
    'GOV-NWC-2019',
    'P051234567A',
    'revenue@nairobiwater.go.ke',
    '+254711223344',
    'CBK-0100293847',
    '444400',
    JSON.stringify(['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD']),
    JSON.stringify(['Gazette_Notice.pdf', 'KRA_PIN_Cert.pdf', 'Signatory_ID.pdf']),
    'APPROVED',
    'APPROVED',
    1,
    '2026-11-28T09:15:00+03:00'
  );
  insertMerchant.run(
    'MRC-1002',
    'Savannah Mart Retail Ltd',
    'PRIVATE',
    'PVT-884920',
    'P051998877B',
    'finance@savannahmart.co.ke',
    '+254722334455',
    'KCB-1102938475',
    '522522',
    JSON.stringify(['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD']),
    JSON.stringify(['CR12_Certificate.pdf', 'Business_Permit.pdf', 'Director_ID.pdf']),
    'PENDING',
    'PENDING',
    1,
    '2026-12-03T14:20:00+03:00'
  );
  insertMerchant.run(
    'MRC-1003',
    'Huduma e-Services Portal',
    'GOVERNMENT',
    'GOV-HUD-2021',
    'P051000111Z',
    'payments@huduma.go.ke',
    '+254733445566',
    'CBK-0100887766',
    '222222',
    JSON.stringify(['MPESA_STK', 'MPESA_C2B', 'VISA', 'MASTERCARD']),
    JSON.stringify(['Ministry_Authorization.pdf', 'PSP_Compliance_Signoff.pdf']),
    'APPROVED',
    'APPROVED',
    1,
    '2026-12-01T10:00:00+03:00'
  );

  const insertTxn = db.prepare(`
    INSERT INTO transactions (
      id, reference, merchantId, merchantName, channel, amountKes, customerPhoneOrCard,
      status, providerRef, idempotencyKey, createdAt, updatedAt, gatewayTrace
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTxn.run(
    'TXN-9001', 'AP-20261204-001', 'MRC-1001', 'Nairobi Water & Sewerage Co.', 'MPESA_STK',
    2450, '+254704344030', 'COMPLETED', 'SL49K8M2P1', 'idem-9001',
    '2026-12-04T09:10:00+03:00', '2026-12-04T09:10:12+03:00', null
  );
  insertTxn.run(
    'TXN-9002', 'AP-20261204-002', 'MRC-1003', 'Huduma e-Services Portal', 'VISA',
    5500, '4111 **** **** 1111', 'COMPLETED', 'VISA-8839201', 'idem-9002',
    '2026-12-04T10:25:00+03:00', '2026-12-04T10:25:05+03:00', null
  );
  insertTxn.run(
    'TXN-9003', 'AP-20261204-003', 'MRC-1001', 'Nairobi Water & Sewerage Co.', 'MPESA_C2B',
    1200, '+254712345678', 'FAILED', 'ws_CO_04122026_003', 'idem-9003',
    '2026-12-04T11:05:00+03:00', '2026-12-04T11:05:30+03:00', null
  );

  const insertSettlement = db.prepare(`
    INSERT INTO settlements (id, merchantId, merchantName, grossKes, feeKes, netKes, transactionCount, status, settledAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSettlement.run('STL-5001', 'MRC-1001', 'Nairobi Water & Sewerage Co.', 2450, 36.75, 2413.25, 1, 'SETTLED', '2026-12-04T12:00:00+03:00');
  insertSettlement.run('STL-5002', 'MRC-1003', 'Huduma e-Services Portal', 5500, 110, 5390, 1, 'PENDING_RECONCILIATION', '2026-12-04T12:00:00+03:00');

  const insertAudit = db.prepare('INSERT INTO audit_logs (id, actor, action, entity, details, timestamp) VALUES (?, ?, ?, ?, ?, ?)');
  insertAudit.run('AUD-1', 'Compliance Officer', 'KYC_APPROVED', 'MRC-1001', 'Verified Gazette Notice, KRA PIN, and CBK settlement account.', '2026-11-28T11:00:00+03:00');
  insertAudit.run('AUD-2', 'Daraja Webhook', 'PAYMENT_CONFIRMED', 'TXN-9001', 'M-Pesa STK Push callback received (Receipt: SL49K8M2P1).', '2026-12-04T09:10:12+03:00');
}

function mapMerchantRow(row: Record<string, unknown>): Merchant {
  return {
    id: String(row.id),
    businessName: String(row.businessName),
    merchantType: row.merchantType as Merchant['merchantType'],
    registrationNumber: String(row.registrationNumber),
    kraPin: String(row.kraPin),
    contactEmail: String(row.contactEmail),
    contactPhone: String(row.contactPhone),
    settlementAccount: String(row.settlementAccount),
    paybillNumber: row.paybillNumber ? String(row.paybillNumber) : undefined,
    supportedRails: JSON.parse(String(row.supportedRails)) as PaymentChannel[],
    kycDocuments: JSON.parse(String(row.kycDocuments)) as string[],
    kycStatus: row.kycStatus as KycStatus,
    merchantStatus: row.merchantStatus as KycStatus,
    consentAccepted: Boolean(row.consentAccepted),
    createdAt: String(row.createdAt),
  };
}

function mapTxnRow(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    reference: String(row.reference),
    merchantId: String(row.merchantId),
    merchantName: String(row.merchantName),
    channel: row.channel as PaymentChannel,
    amountKes: Number(row.amountKes),
    customerPhoneOrCard: String(row.customerPhoneOrCard),
    status: row.status as TransactionStatus,
    providerRef: String(row.providerRef),
    idempotencyKey: String(row.idempotencyKey),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    gatewayTrace: row.gatewayTrace ? (JSON.parse(String(row.gatewayTrace)) as GatewayTrace) : undefined,
  };
}

export function createDbStore(db: Database.Database) {
  return {
    listUsers(): UserAccount[] {
      return db.prepare('SELECT * FROM users').all() as UserAccount[];
    },
    findUserByEmail(email: string): UserAccount | undefined {
      return db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email) as UserAccount | undefined;
    },
    insertUser(u: UserAccount) {
      db.prepare('INSERT INTO users (id, email, password, name, role, merchantId) VALUES (?, ?, ?, ?, ?, ?)').run(
        u.id, u.email, u.password, u.name, u.role, u.merchantId || null
      );
    },
    listMerchants(): Merchant[] {
      const rows = db.prepare('SELECT * FROM merchants ORDER BY createdAt DESC').all() as Record<string, unknown>[];
      return rows.map((row) => {
        const m = mapMerchantRow(row);
        m.kycFiles = db
          .prepare('SELECT id, merchantId, fileName, mimeType, sizeBytes, uploadedAt FROM kyc_files WHERE merchantId = ?')
          .all(m.id) as KycFileMeta[];
        return m;
      });
    },
    countMerchants(): number {
      return (db.prepare('SELECT COUNT(*) as c FROM merchants').get() as { c: number }).c;
    },
    findMerchantById(id: string): Merchant | undefined {
      const row = db.prepare('SELECT * FROM merchants WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      return row ? mapMerchantRow(row) : undefined;
    },
    insertMerchant(m: Merchant) {
      db.prepare(`
        INSERT INTO merchants (
          id, businessName, merchantType, registrationNumber, kraPin, contactEmail, contactPhone,
          settlementAccount, paybillNumber, supportedRails, kycDocuments, kycStatus, merchantStatus,
          consentAccepted, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        m.id, m.businessName, m.merchantType, m.registrationNumber, m.kraPin, m.contactEmail, m.contactPhone,
        m.settlementAccount, m.paybillNumber || null, JSON.stringify(m.supportedRails || []),
        JSON.stringify(m.kycDocuments), m.kycStatus, m.merchantStatus, m.consentAccepted ? 1 : 0, m.createdAt
      );
    },
    updateMerchantKyc(id: string, kycStatus: KycStatus) {
      db.prepare('UPDATE merchants SET kycStatus = ? WHERE id = ?').run(kycStatus, id);
    },
    updateMerchantApproval(id: string, merchantStatus: KycStatus) {
      db.prepare('UPDATE merchants SET merchantStatus = ? WHERE id = ?').run(merchantStatus, id);
    },
    listTransactions(): Transaction[] {
      const rows = db.prepare('SELECT * FROM transactions ORDER BY createdAt DESC').all() as Record<string, unknown>[];
      return rows.map(mapTxnRow);
    },
    countTransactions(): number {
      return (db.prepare('SELECT COUNT(*) as c FROM transactions').get() as { c: number }).c;
    },
    findTransactionById(id: string): Transaction | undefined {
      const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      return row ? mapTxnRow(row) : undefined;
    },
    findTransactionByProviderRef(providerRef: string): Transaction | undefined {
      const row = db.prepare('SELECT * FROM transactions WHERE providerRef = ?').get(providerRef) as Record<string, unknown> | undefined;
      return row ? mapTxnRow(row) : undefined;
    },
    findTransactionByIdempotencyKey(key: string): Transaction | undefined {
      const row = db.prepare('SELECT * FROM transactions WHERE idempotencyKey = ?').get(key) as Record<string, unknown> | undefined;
      return row ? mapTxnRow(row) : undefined;
    },
    insertTransaction(t: Transaction) {
      db.prepare(`
        INSERT INTO transactions (
          id, reference, merchantId, merchantName, channel, amountKes, customerPhoneOrCard,
          status, providerRef, idempotencyKey, createdAt, updatedAt, gatewayTrace
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        t.id, t.reference, t.merchantId, t.merchantName, t.channel, t.amountKes, t.customerPhoneOrCard,
        t.status, t.providerRef, t.idempotencyKey, t.createdAt, t.updatedAt,
        t.gatewayTrace ? JSON.stringify(t.gatewayTrace) : null
      );
    },
    updateTransaction(t: Transaction) {
      db.prepare(`
        UPDATE transactions SET status = ?, providerRef = ?, updatedAt = ?, gatewayTrace = ? WHERE id = ?
      `).run(
        t.status, t.providerRef, t.updatedAt,
        t.gatewayTrace ? JSON.stringify(t.gatewayTrace) : null, t.id
      );
    },
    listSettlements(): Settlement[] {
      return db.prepare('SELECT * FROM settlements ORDER BY rowid DESC').all() as Settlement[];
    },
    countSettlements(): number {
      return (db.prepare('SELECT COUNT(*) as c FROM settlements').get() as { c: number }).c;
    },
    insertSettlement(s: Settlement) {
      db.prepare(`
        INSERT INTO settlements (id, merchantId, merchantName, grossKes, feeKes, netKes, transactionCount, status, settledAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(s.id, s.merchantId, s.merchantName, s.grossKes, s.feeKes, s.netKes, s.transactionCount, s.status, s.settledAt);
    },
    listAuditLogs(): AuditLog[] {
      return db.prepare('SELECT id, actor, action, entity, details, timestamp FROM audit_logs ORDER BY seq DESC').all() as AuditLog[];
    },
    insertAuditLog(actor: string, action: string, entity: string, details: string) {
      const count = (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c;
      db.prepare('INSERT INTO audit_logs (id, actor, action, entity, details, timestamp) VALUES (?, ?, ?, ?, ?, ?)').run(
        `AUD-${count + 1}`, actor, action, entity, details, new Date().toISOString()
      );
    },
    insertKycFile(file: KycFileMeta & { dataBlob: Buffer }) {
      db.prepare(
        'INSERT INTO kyc_files (id, merchantId, fileName, mimeType, sizeBytes, dataBlob, uploadedAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(file.id, file.merchantId, file.fileName, file.mimeType, file.sizeBytes, file.dataBlob, file.uploadedAt);
    },
    findKycFileById(id: string): (KycFileMeta & { dataBlob: Buffer }) | undefined {
      return db.prepare('SELECT * FROM kyc_files WHERE id = ?').get(id) as
        | (KycFileMeta & { dataBlob: Buffer })
        | undefined;
    },
  };
}
