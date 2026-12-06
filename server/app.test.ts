import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';

describe('AfricaPay Demo API (SQLite + Dual Approval + Refunds)', () => {
  it('returns health status with sqlite storage', async () => {
    const app = createApp(':memory:');
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.storage).toBe('sqlite');
  });

  it('authenticates seeded admin and rejects invalid credentials', async () => {
    const app = createApp(':memory:');
    const okRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@africapay.co.ke', password: 'Admin@2026' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.role).toBe('COMPLIANCE_ADMIN');

    const badRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@africapay.co.ke', password: 'wrong' });
    expect(badRes.status).toBe(401);
  });

  it('forces newly onboarded merchants to PENDING even if client sends APPROVED, and gates payments until both approvals', async () => {
    const app = createApp(':memory:');

    const regRes = await request(app).post('/api/merchants').send({
      businessName: 'Eldoret Dairy Co-op',
      merchantType: 'PRIVATE',
      registrationNumber: 'PVT-778899',
      kraPin: 'P051778899D',
      contactEmail: 'pay@eldoretdairy.co.ke',
      password: 'Dairy@2026',
      settlementAccount: 'KCB-77889900',
      consentAccepted: true,
      kycStatus: 'APPROVED',
      merchantStatus: 'APPROVED',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.kycStatus).toBe('PENDING');
    expect(regRes.body.merchantStatus).toBe('PENDING');
    const merchantId = regRes.body.id;

    // Newly created credentials should log in as MERCHANT
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pay@eldoretdairy.co.ke', password: 'Dairy@2026' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('MERCHANT');
    expect(loginRes.body.user.merchantId).toBe(merchantId);

    // Payment blocked while PENDING
    const blocked1 = await request(app).post('/api/payments/initiate').send({
      merchantId,
      channel: 'MPESA_STK',
      amountKes: 1000,
      customerPhoneOrCard: '+254704344030',
    });
    expect(blocked1.status).toBe(403);

    // Approve KYC only -> still blocked until Merchant Account is approved
    await request(app).patch(`/api/merchants/${merchantId}/kyc`).send({ kycStatus: 'APPROVED' });
    const blocked2 = await request(app).post('/api/payments/initiate').send({
      merchantId,
      channel: 'MPESA_STK',
      amountKes: 1000,
      customerPhoneOrCard: '+254704344030',
    });
    expect(blocked2.status).toBe(403);

    // Approve Merchant Account -> payments now succeed
    await request(app).patch(`/api/merchants/${merchantId}/approval`).send({ merchantStatus: 'APPROVED' });
    const okPay = await request(app).post('/api/payments/initiate').send({
      merchantId,
      channel: 'MPESA_STK',
      amountKes: 1000,
      customerPhoneOrCard: '+254704344030',
      idempotencyKey: 'test-idem-1',
    });
    expect(okPay.status).toBe(201);
    expect(okPay.body.transaction.status).toBe('PENDING');
  });

  it('processes idempotent webhook completion and supports single refund with settlement adjustment', async () => {
    const app = createApp(':memory:');

    const payRes = await request(app).post('/api/payments/initiate').send({
      merchantId: 'MRC-1001',
      channel: 'VISA',
      amountKes: 2000,
      customerPhoneOrCard: '4111111111111111',
      idempotencyKey: 'test-idem-visa-1',
    });
    expect(payRes.status).toBe(201);
    const txnId = payRes.body.transaction.id;
    expect(payRes.body.transaction.customerPhoneOrCard).toBe('4111 **** **** 1111');

    // Complete via webhook
    const hookRes = await request(app)
      .post('/api/payments/webhook')
      .send({ transactionId: txnId, status: 'COMPLETED' });
    expect(hookRes.status).toBe(200);
    expect(hookRes.body.transaction.status).toBe('COMPLETED');

    // Refund completed transaction
    const refundRes = await request(app)
      .post(`/api/transactions/${txnId}/refund`)
      .send({ reason: 'Order cancelled' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.transaction.status).toBe('REFUNDED');

    // Double refund must be rejected
    const doubleRefund = await request(app)
      .post(`/api/transactions/${txnId}/refund`)
      .send({ reason: 'Duplicate' });
    expect(doubleRefund.status).toBe(409);

    // Settlement ledger should include the offsetting negative refund batch
    const stlRes = await request(app).get('/api/settlements');
    expect(stlRes.status).toBe(200);
    expect(stlRes.body.some((s: { netKes: number }) => s.netKes === -2000)).toBe(true);
  });

  it('stores uploaded KYC files in SQLite BLOB and serves them for admin preview', async () => {
    const app = createApp(':memory:');
    const samplePdfBase64 = Buffer.from('%PDF-1.4 sample kyc content').toString('base64');

    const regRes = await request(app).post('/api/merchants').send({
      businessName: 'Kisumu Lake Logistics',
      merchantType: 'PRIVATE',
      registrationNumber: 'PVT-334455',
      kraPin: 'P051334455K',
      contactEmail: 'docs@kisumulake.co.ke',
      kycDocuments: ['CR12.pdf'],
      kycFiles: [
        {
          fileName: 'CR12.pdf',
          mimeType: 'application/pdf',
          dataBase64: `data:application/pdf;base64,${samplePdfBase64}`,
        },
      ],
      consentAccepted: true,
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.kycFiles).toHaveLength(1);
    const fileId = regRes.body.kycFiles[0].id;

    const listRes = await request(app).get('/api/merchants');
    const created = listRes.body.find((m: { id: string }) => m.id === regRes.body.id);
    expect(created.kycFiles).toHaveLength(1);

    const fileRes = await request(app).get(`/api/kyc-files/${fileId}`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(fileRes.body).toString()).toContain('%PDF-1.4 sample kyc content');
  });
});
