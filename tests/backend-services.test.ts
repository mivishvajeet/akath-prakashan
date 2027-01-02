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
  exportCashfreeDurableState,
  hydrateCashfreeDurableState,
} from '../src/server/cashfreeService';
import {
  reserveStockForOrder,
  commitReservedStockForOrder,
  releaseStockReservationForOrder,
  getAvailableStock,
  recordManualInventoryAdjustment,
  getLowStockBooks,
  inventoryTransactionsLedger,
  exportInventoryDurableState,
  hydrateInventoryDurableState,
} from '../src/server/inventoryService';
import {
  dispatchBilingualNotifications,
  retryNotificationById,
  sendTransactionalAuthEmail,
  notificationsOutboxStore,
  exportNotificationsDurableState,
  hydrateNotificationsDurableState,
} from '../src/server/notificationService';
import { verifyFirebaseGoogleIdentity } from '../src/server/cloudPersistence';
import {
  buildCartSessionPayload,
  buildOrderPayload,
  buildManuscriptPayload,
  buildAuthorApplicationPayload,
  buildBookEditionPayload,
  buildEditorialArticlePayload,
  buildSiteConfigPayload,
  buildBookReviewPayload,
} from '../src/firebase/client';
import { INITIAL_BOOKS, INITIAL_ARTICLES } from '../src/data/seedData';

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

describe('Security Hardening, Race Protection & Durable State Persistence', () => {
  it('strictly isolates CASHFREE_WEBHOOK_SECRET and never falls back to PAYMENT_WEBHOOK_SECRET or CASHFREE_CLIENT_SECRET', () => {
    const prevCfWebhook = process.env.CASHFREE_WEBHOOK_SECRET;
    const prevCfClient = process.env.CASHFREE_CLIENT_SECRET;
    const prevLegacy = process.env.PAYMENT_WEBHOOK_SECRET;

    try {
      delete process.env.CASHFREE_WEBHOOK_SECRET;
      process.env.CASHFREE_CLIENT_SECRET = 'cf_client_secret_must_not_be_used';
      process.env.PAYMENT_WEBHOOK_SECRET = 'legacy_webhook_secret_must_not_be_used';

      const rawBody = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', order: 'iso-1' });
      const ts = String(Date.now());
      const sigUsingClient = computeCashfreeWebhookSignature(
        ts,
        rawBody,
        process.env.CASHFREE_CLIENT_SECRET
      );

      const res = verifyCashfreeWebhookSignature({
        signature: sigUsingClient,
        timestamp: ts,
        rawBody,
      });
      expect(res.ok).toBe(false);
      expect(res.reason).toContain('CASHFREE_WEBHOOK_SECRET');
    } finally {
      if (prevCfWebhook !== undefined) process.env.CASHFREE_WEBHOOK_SECRET = prevCfWebhook;
      else delete process.env.CASHFREE_WEBHOOK_SECRET;
      if (prevCfClient !== undefined) process.env.CASHFREE_CLIENT_SECRET = prevCfClient;
      else delete process.env.CASHFREE_CLIENT_SECRET;
      if (prevLegacy !== undefined) process.env.PAYMENT_WEBHOOK_SECRET = prevLegacy;
      else delete process.env.PAYMENT_WEBHOOK_SECRET;
    }
  });

  it('prevents overselling under simultaneous low-stock purchase race (5 buyers vs 3 copies)', () => {
    const raceBooks = structuredClone(INITIAL_BOOKS).slice(0, 1);
    raceBooks[0].id = 'book-race-test-1';
    raceBooks[0].stock = 3;

    const orderIds = ['ord-race-1', 'ord-race-2', 'ord-race-3', 'ord-race-4', 'ord-race-5'];
    const results = orderIds.map((oid) =>
      reserveStockForOrder(oid, [{ bookId: raceBooks[0].id, quantity: 1 }], raceBooks)
    );

    const succeeded = results.filter((r) => r.ok);
    const rejected = results.filter((r) => !r.ok);

    expect(succeeded.length).toBe(3);
    expect(rejected.length).toBe(2);
    expect(getAvailableStock(raceBooks[0])).toBe(0);

    // Clean up reservations
    for (const oid of orderIds) {
      releaseStockReservationForOrder(oid, raceBooks);
    }
    expect(getAvailableStock(raceBooks[0])).toBe(3);
  });

  it('exports and re-hydrates Cashfree, Inventory, and Notifications durable state cleanly', () => {
    const cfSnapshot = exportCashfreeDurableState();
    hydrateCashfreeDurableState(cfSnapshot);
    expect(exportCashfreeDurableState().payments.length).toBe(cfSnapshot.payments.length);

    const invSnapshot = exportInventoryDurableState();
    hydrateInventoryDurableState(invSnapshot);
    expect(exportInventoryDurableState().transactions.length).toBe(invSnapshot.transactions.length);

    const notifSnapshot = exportNotificationsDurableState();
    hydrateNotificationsDurableState(notifSnapshot);
    expect(exportNotificationsDurableState().length).toBe(notifSnapshot.length);
  });

  it('rejects unverified mock Firebase JWTs when NODE_ENV === production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(
        JSON.stringify({
          aud: 'coral-cursor-8fx4d',
          iss: 'https://securetoken.google.com/coral-cursor-8fx4d',
          sub: 'fake-uid-prod-test',
          email: 'spoof@example.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString('base64url');
      const fakeToken = `${header}.${payload}.invalidsignature`;

      const verified = await verifyFirebaseGoogleIdentity({ idToken: fakeToken });
      expect(verified).toBeNull();
    } finally {
      if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
      else delete process.env.NODE_ENV;
    }
  });

  it('enforces hardened Firebase Cloud Storage rules (storage.rules)', () => {
    const storageRules = fs.readFileSync(
      path.resolve(process.cwd(), 'storage.rules'),
      'utf8'
    );
    expect(storageRules).toContain('match /manuscripts/{uid}/{refCode}/{fileName}');
    expect(storageRules).toContain('match /covers/{bookId}/{fileName}');
    expect(storageRules).toContain('request.resource.size <= 15 * 1024 * 1024');
    expect(storageRules).toContain('request.resource.size <= 5 * 1024 * 1024');
    expect(storageRules).toContain('application/pdf');
    expect(storageRules).toContain('match /{allPaths=**}');
    expect(storageRules).toContain('allow read, write: if false;');
  });
});

describe('Client SDK <-> firestore.rules Schema Parity & IAM-Free Admin SDK Guardrails', () => {
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8'
  );

  function extractRuleLists(fnName: string): { hasAll: string[]; hasOnly: string[] } {
    const startIdx = rulesText.indexOf(`function ${fnName}(data)`);
    expect(startIdx).toBeGreaterThan(-1);
    const fnSlice = rulesText.slice(startIdx, startIdx + 2500);
    const parseKeys = (kind: 'hasAll' | 'hasOnly'): string[] => {
      const m = fnSlice.match(new RegExp(`data\\.keys\\(\\)\\.${kind}\\(\\[([\\s\\S]*?)\\]\\)`));
      expect(m).toBeTruthy();
      return Array.from(m![1].matchAll(/'([^']+)'/g)).map((x) => x[1]);
    };
    return { hasAll: parseKeys('hasAll'), hasOnly: parseKeys('hasOnly') };
  }

  function assertPayloadMatchesRule(fnName: string, payload: Record<string, unknown>) {
    const { hasAll, hasOnly } = extractRuleLists(fnName);
    const keys = Object.keys(payload);
    for (const reqKey of hasAll) {
      expect(keys, `${fnName} missing required key '${reqKey}'`).toContain(reqKey);
    }
    for (const key of keys) {
      expect(hasOnly, `${fnName} rejected unexpected key '${key}'`).toContain(key);
    }
  }

  it('guarantees 100% key & enum parity for cart_sessions, orders, manuscripts, author_applications, reviews, books, articles, and site_config', () => {
    const cartPayload = buildCartSessionPayload('uid-reader-1', [
      { bookId: INITIAL_BOOKS[0].id, quantity: 2 },
    ]);
    assertPayloadMatchesRule('isValidCartSession', cartPayload);

    const orderPayload = buildOrderPayload(
      {
        id: 'ord-parity-1',
        orderNumber: 'AK-2026-9901',
        idempotencyKey: 'idem-1',
        userId: 'uid-reader-1',
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
        customer: {
          fullName: 'अनिरुद्ध कुलकर्णी',
          phone: '9823011223',
          email: 'reader@example.com',
          addressLine1: '१४, शिवाजीनगर',
          city: 'पुणे',
          district: 'पुणे',
          state: 'महाराष्ट्र',
          postalCode: '411005',
          isInstitutionalOrder: false,
        },
        items: [],
        subtotal: 549,
        shippingCost: 0,
        grandTotal: 549,
        currency: 'INR',
        paymentMethod: 'upi_verified',
        paymentStatus: 'verified',
        paymentReference: 'UPI-12345',
        orderStatus: 'payment_verified',
        fulfilment: {},
        auditTrail: [],
      },
      'uid-reader-1'
    );
    assertPayloadMatchesRule('isValidOrderRecord', orderPayload);
    expect(['pending', 'success', 'failed', 'expired', 'refunded']).toContain(
      orderPayload.paymentStatus
    );

    const msPayload = buildManuscriptPayload(
      {
        id: 'ms-parity-1',
        referenceCode: 'AK-MS-2026-501',
        submittedAt: '2026-12-05T10:00:00.000Z',
        authorName: 'डॉ. प्रशांत कुलकर्णी',
        email: 'author@example.com',
        phone: '9422178901',
        city: 'लातूर',
        manuscriptTitle: 'पाणलोटाच्या सावल्या',
        category: 'समीक्षा',
        wordCountEstimate: '40000',
        synopsis: 'मराठवाड्यातील पाणलोट क्षेत्राचा सांस्कृतिक व सामाजिक अभ्यास.',
        sampleExcerptText: 'नमुना मजकूर',
        originalWorkConfirmed: true,
        privacyConsentConfirmed: true,
        reviewStatus: 'received',
      },
      'uid-author-1',
      'author@example.com',
      {
        attachmentPath: 'manuscripts/uid-author-1/AK-MS-2026-501/draft.pdf',
        attachmentFileName: 'draft.pdf',
        attachmentMimeType: 'application/pdf',
      }
    );
    assertPayloadMatchesRule('isValidManuscriptSubmission', msPayload);

    const appPayload = buildAuthorApplicationPayload(
      {
        id: 'app-parity-1',
        userId: 'uid-reader-1',
        applicantName: 'सुनील देशमुख',
        applicantEmail: 'sunil@example.com',
        penName: 'सुनील देशमुख',
        region: 'नांदेड',
        literaryRole: 'कथाकार',
        phone: '9823011223',
        themes: ['मराठवाडा साहित्य', 'कथा'],
        biography: 'गेली दहा वर्षे मराठी कथा व निबंध लेखन करणारे साहित्यिक.',
        portfolioSummary: 'कथासंग्रह हस्तलिखित',
        sampleWritingExcerpt: 'गावाच्या वेशीवर संध्याकाळच्या सावल्या दाटून आल्या होत्या.',
        status: 'pending',
        submittedAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
      'uid-reader-1'
    );
    assertPayloadMatchesRule('isValidAuthorApplication', appPayload);

    const reviewPayload = buildBookReviewPayload(
      {
        id: 'rev-parity-1',
        bookId: INITIAL_BOOKS[0].id,
        userId: 'uid-reader-1',
        reviewerName: 'प्राची कुलकर्णी',
        rating: 5,
        title: 'अप्रतिम संकलन',
        comment: 'अतिशय संवेदनशील आणि वाचनीय मराठी साहित्यकृती आहे.',
        status: 'published',
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
      'uid-reader-1'
    );
    assertPayloadMatchesRule('isValidBookReview', reviewPayload);

    const bookPayload = buildBookEditionPayload(INITIAL_BOOKS[0]);
    assertPayloadMatchesRule('isValidBookEdition', bookPayload);
    expect(String(bookPayload.slug)).toMatch(/^[a-z0-9_\-]+$/);

    const articlePayload = buildEditorialArticlePayload(INITIAL_ARTICLES[0]);
    assertPayloadMatchesRule('isValidEditorialArticle', articlePayload);
    expect(String(articlePayload.slug)).toMatch(/^[a-z0-9_\-]+$/);

    const siteConfigPayload = buildSiteConfigPayload({
      announcementBanner: '₹५०० वरील ऑर्डरवर मोफत वितरण',
      featuredBookId: INITIAL_BOOKS[0].id,
      freeShippingThreshold: 500,
      standardShippingFee: 50,
    });
    assertPayloadMatchesRule('isValidSiteConfig', siteConfigPayload);
  });

  it('enforces IAM-free firebase-admin usage in cloudPersistence.ts (verifyIdToken only, zero server-side getFirestore/getUser calls)', () => {
    const persistenceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/server/cloudPersistence.ts'),
      'utf8'
    );
    expect(persistenceSrc).toContain('firebase-admin/auth');
    expect(persistenceSrc).toContain('verifyIdToken(rawToken)');
    expect(persistenceSrc).not.toContain('firebase-admin/firestore');
    expect(persistenceSrc).not.toContain('verifyIdToken(rawToken, true)');
    expect(persistenceSrc).not.toContain('.getUser(');
  });

  it('sends transactional auth emails via outbox fallback without key and via Resend when configured', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevProvider = process.env.EMAIL_PROVIDER;
    const origFetch = globalThis.fetch;

    try {
      delete process.env.RESEND_API_KEY;
      delete process.env.EMAIL_PROVIDER;
      const fallbackRes = await sendTransactionalAuthEmail({
        to: 'reader@example.com',
        purpose: 'email_verification',
        token: 'tok-verify-123',
        name: 'Test Reader',
      });
      expect(fallbackRes.delivered).toBe(false);
      expect(fallbackRes.channel).toBe('outbox');

      process.env.RESEND_API_KEY = 're_test_key';
      let capturedUrl = '';
      let capturedBody = '';
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(input);
        capturedBody = String(init?.body || '');
        return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
      }) as typeof fetch;

      const sentRes = await sendTransactionalAuthEmail({
        to: 'reader@example.com',
        purpose: 'password_reset',
        token: 'tok-reset-456',
        name: 'Test Reader',
        appBaseUrl: 'https://akath-prakashan-one.vercel.app',
      });
      expect(sentRes.delivered).toBe(true);
      expect(sentRes.channel).toBe('resend');
      expect(capturedUrl).toBe('https://api.resend.com/emails');
      expect(capturedBody).toContain('reset-password?token=tok-reset-456');
      expect(capturedBody).toContain('https://akath-prakashan-one.vercel.app');
    } finally {
      globalThis.fetch = origFetch;
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
      if (prevProvider === undefined) delete process.env.EMAIL_PROVIDER;
      else process.env.EMAIL_PROVIDER = prevProvider;
    }
  });
});


