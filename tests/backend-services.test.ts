import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  phoneOtpRequestSchema,
  phoneOtpVerifySchema,
  cashfreePaymentCreateSchema,
  inventoryAdjustZodSchema,
  manuscriptAttachmentMetaSchema,
} from '../src/server/schemas';
import {
  computeCashfreeWebhookSignature,
  verifyCashfreeWebhookSignature,
  createCashfreeUpiSession,
} from '../src/server/cashfreeService';
import {
  reserveStockForOrder,
  commitReservedStockForOrder,
  releaseStockReservationForOrder,
  getAvailableStock,
  recordManualInventoryAdjustment,
  getLowStockBooks,
  inventoryTransactionsLedger,
} from '../src/server/inventoryService';
import {
  dispatchBilingualNotifications,
  retryNotificationById,
  notificationsOutboxStore,
} from '../src/server/notificationService';
import { INITIAL_BOOKS } from '../src/data/seedData';

describe('Zod Validation Schemas (Indian Phone, OTP, Cashfree UPI, Manuscripts)', () => {
  it('accepts valid +91 and 10-digit Indian mobile numbers and rejects invalid ones', () => {
    const ok1 = phoneOtpRequestSchema.safeParse({ phone: '+91 98765-43210' });
    expect(ok1.success).toBe(true);
    if (ok1.success) expect(ok1.data.phone).toBe('9876543210');

    const bad1 = phoneOtpRequestSchema.safeParse({ phone: '1234567890' });
    expect(bad1.success).toBe(false);

    const bad2 = phoneOtpRequestSchema.safeParse({ phone: '98765' });
    expect(bad2.success).toBe(false);
  });

  it('enforces exact 6-digit numeric OTP format', () => {
    expect(
      phoneOtpVerifySchema.safeParse({ phone: '9876543210', otp: '482910' }).success
    ).toBe(true);
    expect(
      phoneOtpVerifySchema.safeParse({ phone: '9876543210', otp: '12ab56' }).success
    ).toBe(false);
    expect(
      phoneOtpVerifySchema.safeParse({ phone: '9876543210', otp: '12345' }).success
    ).toBe(false);
  });

  it('restricts Cashfree payment requests strictly to UPI channels', () => {
    expect(
      cashfreePaymentCreateSchema.safeParse({
        orderId: 'ord-1001',
        channel: 'qrcode',
      }).success
    ).toBe(true);
    expect(
      cashfreePaymentCreateSchema.safeParse({
        orderId: 'ord-1001',
        channel: 'intent',
      }).success
    ).toBe(true);
    expect(
      cashfreePaymentCreateSchema.safeParse({
        orderId: 'ord-1001',
        channel: 'credit_card',
      }).success
    ).toBe(false);
  });

  it('rejects disallowed MIME types and oversized (>15MB) manuscript uploads', () => {
    expect(
      manuscriptAttachmentMetaSchema.safeParse({
        attachmentPath: 'manuscripts/u1/AKMS-100/draft.pdf',
        attachmentFileName: 'draft.pdf',
        attachmentMimeType: 'application/pdf',
        attachmentSizeBytes: 2 * 1024 * 1024,
      }).success
    ).toBe(true);

    expect(
      manuscriptAttachmentMetaSchema.safeParse({
        attachmentPath: 'manuscripts/u1/AKMS-100/malware.exe',
        attachmentFileName: 'malware.exe',
        attachmentMimeType: 'application/x-msdownload',
        attachmentSizeBytes: 1024,
      }).success
    ).toBe(false);

    expect(
      manuscriptAttachmentMetaSchema.safeParse({
        attachmentPath: 'manuscripts/u1/AKMS-100/huge.pdf',
        attachmentFileName: 'huge.pdf',
        attachmentMimeType: 'application/pdf',
        attachmentSizeBytes: 20 * 1024 * 1024,
      }).success
    ).toBe(false);
  });

  it('rejects zero-delta inventory adjustments', () => {
    expect(
      inventoryAdjustZodSchema.safeParse({
        bookId: 'book-1',
        delta: 0,
        reason: 'noop',
      }).success
    ).toBe(false);
  });
});

describe('Cashfree UPI-Only Service & Raw-Body HMAC-SHA256 Verification', () => {
  const testSecret = 'cf_test_webhook_secret_akath_2026';

  it('verifies valid Base64 HMAC-SHA256 signature and blocks tampered bodies & replays', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: 'cf_AK2026_1', order_amount: 640, order_currency: 'INR' },
        payment: { cf_payment_id: '99887766', payment_status: 'SUCCESS', payment_amount: 640 },
      },
    });
    const timestamp = String(Date.now());
    const validSig = computeCashfreeWebhookSignature(timestamp, rawBody, testSecret);

    // 1. Valid signature passes
    const first = verifyCashfreeWebhookSignature({
      signature: validSig,
      timestamp,
      rawBody,
      secret: testSecret,
    });
    expect(first.ok).toBe(true);

    // 2. Exact replay is rejected
    const replay = verifyCashfreeWebhookSignature({
      signature: validSig,
      timestamp,
      rawBody,
      secret: testSecret,
    });
    expect(replay.ok).toBe(false);
    expect(replay.reason).toContain('replay');

    // 3. Tampered payload with original signature is rejected
    const tampered = verifyCashfreeWebhookSignature({
      signature: validSig,
      timestamp,
      rawBody: rawBody.replace('640', '1'),
      secret: testSecret,
    });
    expect(tampered.ok).toBe(false);

    // 4. Stale timestamp (> 5 min old) is rejected
    const staleTs = String(Date.now() - 10 * 60 * 1000);
    const staleSig = computeCashfreeWebhookSignature(staleTs, rawBody, testSecret);
    const staleRes = verifyCashfreeWebhookSignature({
      signature: staleSig,
      timestamp: staleTs,
      rawBody,
      secret: testSecret,
    });
    expect(staleRes.ok).toBe(false);
  });

  it('creates UPI-only Cashfree sessions for Desktop QR and Mobile Intent', async () => {
    const qr = await createCashfreeUpiSession({
      orderId: 'ord-test-qr',
      orderNumber: 'AK-2026-9001',
      amount: 320,
      customerId: 'usr-test-1',
      customerName: 'Aniruddha Kulkarni',
      customerEmail: 'reader@example.com',
      customerPhone: '9876543210',
      channel: 'qrcode',
    });
    expect(qr.gateway).toBe('cashfree_upi');
    expect(qr.upiChannel).toBe('qrcode');
    expect(qr.qrCodePayload).toBeTruthy();

    const intent = await createCashfreeUpiSession({
      orderId: 'ord-test-intent',
      orderNumber: 'AK-2026-9002',
      amount: 320,
      customerId: 'usr-test-1',
      customerName: 'Aniruddha Kulkarni',
      customerEmail: 'reader@example.com',
      customerPhone: '9876543210',
      channel: 'intent',
    });
    expect(intent.gateway).toBe('cashfree_upi');
    expect(intent.upiChannel).toBe('intent');
    expect(intent.upiIntentLinks?.default).toBeTruthy();
  });
});

describe('Atomic Inventory Reservation, Idempotent Deduction & Low-Stock Detection', () => {
  it('reserves, prevents overselling, commits once under duplicate retries, and releases on failure', () => {
    const testBooks = structuredClone(INITIAL_BOOKS).slice(0, 2);
    testBooks[0].stock = 5;
    testBooks[1].stock = 12;

    // 1. Oversell prevented
    const oversell = reserveStockForOrder(
      'ord-inv-oversell',
      [{ bookId: testBooks[0].id, quantity: 6 }],
      testBooks
    );
    expect(oversell.ok).toBe(false);

    // 2. Valid reservation reduces available stock without deducting actual stock yet
    const res1 = reserveStockForOrder(
      'ord-inv-commit',
      [{ bookId: testBooks[0].id, quantity: 3 }],
      testBooks
    );
    expect(res1.ok).toBe(true);
    expect(testBooks[0].stock).toBe(5);
    expect(getAvailableStock(testBooks[0])).toBe(2);

    // 3. First commit deducts stock atomically; duplicate webhook retry is a no-op
    const c1 = commitReservedStockForOrder(
      'ord-inv-commit',
      [{ bookId: testBooks[0].id, quantity: 3 }],
      testBooks
    );
    expect(c1.committed).toBe(true);
    expect(c1.alreadyCommitted).toBe(false);
    expect(testBooks[0].stock).toBe(2);
    expect(c1.lowStockBookIds).toContain(testBooks[0].id);

    const c2 = commitReservedStockForOrder(
      'ord-inv-commit',
      [{ bookId: testBooks[0].id, quantity: 3 }],
      testBooks
    );
    expect(c2.committed).toBe(false);
    expect(c2.alreadyCommitted).toBe(true);
    expect(testBooks[0].stock).toBe(2); // Unchanged on retry!

    // 4. Release restores available stock
    const res2 = reserveStockForOrder(
      'ord-inv-release',
      [{ bookId: testBooks[1].id, quantity: 4 }],
      testBooks
    );
    expect(res2.ok).toBe(true);
    expect(getAvailableStock(testBooks[1])).toBe(8);

    const released = releaseStockReservationForOrder('ord-inv-release', testBooks);
    expect(released).toBe(true);
    expect(getAvailableStock(testBooks[1])).toBe(12);

    // 5. Manual adjustment + low-stock list
    const tx = recordManualInventoryAdjustment(
      testBooks[1],
      -5,
      'Damaged warehouse copies removed',
      'admin-1'
    );
    expect(tx.resultingStock).toBe(7);
    const low = getLowStockBooks(testBooks, 10);
    expect(low.map((b) => b.bookId)).toContain(testBooks[0].id);
    expect(low.map((b) => b.bookId)).toContain(testBooks[1].id);
    expect(inventoryTransactionsLedger.length).toBeGreaterThan(0);
  });
});

describe('Bilingual Email & WhatsApp Notification Engine', () => {
  it('masks PII, creates bilingual Email + WhatsApp alerts with 1-click fallback, and supports retry', async () => {
    const records = await dispatchBilingualNotifications({
      eventType: 'payment_success',
      userId: 'usr-notif-1',
      email: 'vishudhawle@example.com',
      phone: '9823011223',
      templateData: {
        name: 'विशु ढवळे',
        orderNumber: 'AK-2026-8888',
        grandTotal: 640,
      },
    });

    expect(records.length).toBe(2);
    const emailRec = records.find((r) => r.channel === 'email');
    const waRec = records.find((r) => r.channel === 'whatsapp');

    expect(emailRec?.recipientMasked).toBe('vi***@example.com');
    expect(emailRec?.subject).toContain('अकथ प्रकाशन');
    expect(waRec?.recipientMasked).toBe('98******23');
    expect(waRec?.whatsappFallbackUrl).toContain('https://api.whatsapp.com/send/?phone=919823011223');

    const retried = await retryNotificationById(emailRec!.id);
    expect(retried?.retryCount).toBe(1);
    expect(notificationsOutboxStore.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Firestore Security Rules Hardening Audit (security_spec.md Dirty-Dozen Checks)', () => {
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8'
  );

  it('enforces default-deny and contains zero permissive wildcards', () => {
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).not.toMatch(/allow\s+read,\s*write:\s*if\s+true/);
  });

  it('secures all 15 top-level collections and orders/{orderId}/payments subcollection', () => {
    const requiredMatches = [
      'match /admins/{adminId}',
      'match /users/{userId}',
      'match /addresses/{addressId}',
      'match /cart_sessions/{userId}',
      'match /orders/{orderId}',
      'match /payments/{paymentId}',
      'match /manuscripts/{manuscriptId}',
      'match /author_applications/{applicationId}',
      'match /reviews/{reviewId}',
      'match /books/{bookId}',
      'match /articles/{articleId}',
      'match /site_config/{configId}',
      'match /notifications/{notificationId}',
      'match /inquiries/{inquiryId}',
      'match /newsletter/{subscriberId}',
      'match /inventory_transactions/{transactionId}',
      'match /server_snapshots/{bucketId}',
    ];
    for (const pattern of requiredMatches) {
      expect(rulesText).toContain(pattern);
    }
  });

  it('requires email_verified == true on bootstrapped admin check and blocks client payment/ledger writes', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('match /inventory_transactions/{transactionId}');
    expect(rulesText).toContain('allow update: if false;');
    expect(rulesText).toContain('allow delete: if false;');
  });
});
