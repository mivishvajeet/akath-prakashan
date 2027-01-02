import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'node:crypto';
import {
  canAuthorModifyBook,
  sanitizeRedirectPath,
  validateCoverUpload,
} from '../src/auth/rbac';
import { toPublicUserProfile } from '../src/server/authStore';
import {
  computeWebhookSignature,
  verifyPaymentWebhookSignatureWithDetails,
} from '../src/server/cmsStore';
import {
  createCashfreeUpiSession,
  verifyCashfreeOrderStatusRemote,
  verifyCashfreeWebhookSignature,
  hasProcessedCashfreeWebhookEvent,
  markCashfreeWebhookEventProcessed,
  computeCashfreeWebhookSignature,
} from '../src/server/cashfreeService';
import { buildOrderPayload } from '../src/firebase/client';
import {
  launchCashfreeCheckout,
  resolveCashfreeSdkMode,
} from '../src/utils/cashfreeSdk';
import { verifyFirebaseGoogleIdentity } from '../src/server/cloudPersistence';
import { shouldUseStaticApiAdapter } from '../src/utils/githubPagesAdapter';
import { authFetch, setAuthSessionTokens } from '../src/utils/authSession';
import type { BookRecord, PublicUserProfile } from '../src/types/publishing';

describe('Security Regression Suite', () => {
  const authorUser: PublicUserProfile = {
    id: 'usr-author-1',
    name: 'Test Author',
    email: 'author@example.com',
    role: 'author',
    accountStatus: 'active',
    emailVerified: true,
    linkedAuthorId: 'author-1',
    wishlistBookIds: [],
    personalReadingList: [],
    notificationPreferences: {
      newReleases: true,
      orderUpdates: true,
      vachankattaDigest: true,
      publishingAlerts: false,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const makeBook = (status: BookRecord['publicationStatus']): BookRecord => ({
    id: 'book-test-1',
    slug: 'book-test-1',
    title: 'Test Book',
    transliteratedTitle: 'Test Book',
    authorId: 'author-1',
    contributorIds: [],
    category: 'कादंबरी',
    categorySlug: 'novel',
    topics: ['कादंबरी'],
    language: 'मराठी',
    publisher: 'अकथ प्रकाशन',
    edition: '1st',
    publicationDate: '2026-01-01',
    pageCount: 120,
    format: 'Paperback',
    price: 250,
    currency: 'INR',
    stock: 10,
    availability: 'in_stock',
    shippingNote: 'In stock',
    description: 'Regression test book description.',
    editorialContext: 'Test context',
    rightsNote: '© Test',
    isFeatured: false,
    isNewRelease: false,
    isEditorSelection: false,
    relatedArticleIds: [],
    relatedBookIds: [],
    readingListIds: [],
    verificationStatus: 'publisher_verified',
    provenanceLabel: 'Test',
    coverStyle: {
      backgroundHex: '#243B8A',
      accentHex: '#FFD966',
      textHex: '#FFFDF7',
      borderPattern: 'classic_frame',
      emblemText: 'Test',
    },
    ownerUserId: 'usr-author-1',
    publicationStatus: status,
  });

  beforeEach(() => {
    setAuthSessionTokens(null, null);
    vi.restoreAllMocks();
  });

  it('restricts author edits strictly to draft and revision_requested books', () => {
    expect(canAuthorModifyBook(authorUser, makeBook('draft')).allowed).toBe(true);
    expect(canAuthorModifyBook(authorUser, makeBook('revision_requested')).allowed).toBe(true);
    expect(canAuthorModifyBook(authorUser, makeBook('submitted_for_review')).allowed).toBe(false);
    expect(canAuthorModifyBook(authorUser, makeBook('approved')).allowed).toBe(false);
    expect(canAuthorModifyBook(authorUser, makeBook('published')).allowed).toBe(false);
    expect(canAuthorModifyBook(authorUser, makeBook('archived')).allowed).toBe(false);
  });

  it('blocks control characters, tabs, schemes, and protocol-relative redirect paths', () => {
    expect(sanitizeRedirectPath('/account')).toBe('/account');
    expect(sanitizeRedirectPath('/\t/evil.example')).toBe('/account');
    expect(sanitizeRedirectPath('/\r\nLocation: https://evil.example')).toBe('/account');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/account');
    expect(sanitizeRedirectPath('/\\evil.example')).toBe('/account');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/account');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/account');
  });

  it('rejects SVG and double-extension cover uploads while allowing raster images', () => {
    expect(
      validateCoverUpload({
        fileName: 'cover.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 2048,
      }).isValid
    ).toBe(false);
    expect(
      validateCoverUpload({
        fileName: 'cover.svg.png',
        mimeType: 'image/png',
        sizeBytes: 2048,
      }).isValid
    ).toBe(false);
    expect(
      validateCoverUpload({
        fileName: 'cover.html.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
      }).isValid
    ).toBe(false);
    expect(
      validateCoverUpload({
        fileName: 'valid-cover.webp',
        mimeType: 'image/webp',
        sizeBytes: 102400,
      }).isValid
    ).toBe(true);
  });

  it('defensively normalizes sparse Firestore user documents in toPublicUserProfile', () => {
    const profile = toPublicUserProfile({
      id: 'usr-sparse-1',
      name: 'Sparse User',
      email: 'sparse@example.com',
      passwordHash: 'secret-hash-must-not-leak',
      savedCart: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as never);
    expect(profile.role).toBe('reader');
    expect(profile.accountStatus).toBe('active');
    expect(profile.wishlistBookIds).toEqual([]);
    expect(profile.personalReadingList).toEqual([]);
    expect(profile.staffPermissions).toBeUndefined();
    expect('passwordHash' in profile).toBe(false);
  });

  it('blocks webhook replay even when caller mutates x-webhook-event-id header', () => {
    const secret = 'test-webhook-secret-1234567890';
    const ts = String(Date.now());
    const payload = JSON.stringify({
      orderId: `ord-replay-${crypto.randomBytes(4).toString('hex')}`,
      outcome: 'success',
      amount: 320,
    });
    const sig = computeWebhookSignature(payload, secret, ts);

    const first = verifyPaymentWebhookSignatureWithDetails(payload, sig, secret, {
      timestampHeader: ts,
      eventId: 'evt-first-id',
      enforceReplayProtection: true,
    });
    expect(first.valid).toBe(true);

    const replayedWithDifferentEventId = verifyPaymentWebhookSignatureWithDetails(
      payload,
      sig,
      secret,
      {
        timestampHeader: ts,
        eventId: 'evt-spoofed-new-id',
        enforceReplayProtection: true,
      }
    );
    expect(replayedWithDifferentEventId.valid).toBe(false);
    expect(replayedWithDifferentEventId.reason).toBe('replayed_event');
  });

  it('rejects unsigned/forged Firebase JWTs even outside production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'test';
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(
        JSON.stringify({
          aud: 'coral-cursor-8fx4d',
          iss: 'https://securetoken.google.com/coral-cursor-8fx4d',
          sub: 'attacker-uid',
          email: 'admin@example.com',
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString('base64url');
      const forgedJwt = `${header}.${payload}.`;
      expect(await verifyFirebaseGoogleIdentity({ idToken: forgedJwt })).toBeNull();
    } finally {
      if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
      else delete process.env.NODE_ENV;
    }
  });

  it('fails closed in production when Cashfree credentials are absent', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevId = process.env.CASHFREE_CLIENT_ID;
    const prevSecret = process.env.CASHFREE_CLIENT_SECRET;
    const prevSim = process.env.ALLOW_SANDBOX_PAYMENT_SIMULATION;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.CASHFREE_CLIENT_ID;
      delete process.env.CASHFREE_CLIENT_SECRET;
      delete process.env.ALLOW_SANDBOX_PAYMENT_SIMULATION;
      await expect(
        createCashfreeUpiSession({
          orderId: 'ord-prod-check',
          orderNumber: 'AK-PROD-1',
          amount: 299,
          customerId: 'cust-1',
          customerName: 'Reader',
          customerEmail: 'reader@example.com',
          customerPhone: '9876543210',
          channel: 'qrcode',
        })
      ).rejects.toThrow(/not configured in production/i);
    } finally {
      if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
      else delete process.env.NODE_ENV;
      if (prevId !== undefined) process.env.CASHFREE_CLIENT_ID = prevId;
      if (prevSecret !== undefined) process.env.CASHFREE_CLIENT_SECRET = prevSecret;
      if (prevSim !== undefined) process.env.ALLOW_SANDBOX_PAYMENT_SIMULATION = prevSim;
    }
  });

  it('does not attach session or CSRF headers to cross-origin URLs in authFetch', async () => {
    setAuthSessionTokens('secret-session-tok', 'secret-csrf-tok');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));

    await authFetch('https://third-party.example/webhook', { method: 'POST' });
    const crossOriginHeaders = new Headers(fetchSpy.mock.calls[0][1]?.headers);
    expect(crossOriginHeaders.has('Authorization')).toBe(false);
    expect(crossOriginHeaders.has('X-CSRF-Token')).toBe(false);
    expect(fetchSpy.mock.calls[0][1]?.credentials).toBe('omit');

    await authFetch('/api/account/profile', { method: 'GET' });
    const sameOriginHeaders = new Headers(fetchSpy.mock.calls[1][1]?.headers);
    expect(sameOriginHeaders.get('Authorization')).toBe('Bearer secret-session-tok');
    expect(sameOriginHeaders.get('X-CSRF-Token')).toBe('secret-csrf-tok');
    expect(fetchSpy.mock.calls[1][1]?.credentials).toBe('include');
  });

  it('does not activate the static mock adapter on arthsankalp.com wildcard hosts', () => {
    expect(shouldUseStaticApiAdapter('preview.arthsankalp.com')).toBe(false);
    expect(shouldUseStaticApiAdapter('akathpublication.arthsankalp.com')).toBe(false);
    expect(shouldUseStaticApiAdapter('mivishvajeet.github.io')).toBe(true);
  });

  it('requires explicit INR currency and valid positive amount in Cashfree remote verification', async () => {
    const prevId = process.env.CASHFREE_CLIENT_ID;
    const prevSecret = process.env.CASHFREE_CLIENT_SECRET;
    try {
      process.env.CASHFREE_CLIENT_ID = 'cf-test-id';
      process.env.CASHFREE_CLIENT_SECRET = 'cf-test-secret';
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              cf_payment_id: 'pay-missing-curr',
              payment_status: 'SUCCESS',
              payment_amount: 350,
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );
      const resNoCurrency = await verifyCashfreeOrderStatusRemote('cf-ord-1');
      expect(resNoCurrency.verified).toBe(false);
      expect(resNoCurrency.currency).toBe('');

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              cf_payment_id: 'pay-ok',
              payment_status: 'SUCCESS',
              payment_amount: 350,
              payment_currency: 'INR',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );
      const resValid = await verifyCashfreeOrderStatusRemote('cf-ord-2');
      expect(resValid.verified).toBe(true);
      expect(resValid.paidAmount).toBe(350);
      expect(resValid.currency).toBe('INR');
    } finally {
      if (prevId !== undefined) process.env.CASHFREE_CLIENT_ID = prevId;
      else delete process.env.CASHFREE_CLIENT_ID;
      if (prevSecret !== undefined) process.env.CASHFREE_CLIENT_SECRET = prevSecret;
      else delete process.env.CASHFREE_CLIENT_SECRET;
    }
  });

  it('rejects replayed and expired Cashfree webhook signatures', () => {
    const secret = 'cf-whsec-test-only-123456';
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'cf_test_replay_1' } },
    });
    const freshTs = String(Date.now());
    const validSig = computeCashfreeWebhookSignature(freshTs, rawBody, secret);

    const first = verifyCashfreeWebhookSignature({
      signature: validSig,
      timestamp: freshTs,
      rawBody,
      secret,
    });
    expect(first.ok).toBe(true);

    const replay = verifyCashfreeWebhookSignature({
      signature: validSig,
      timestamp: freshTs,
      rawBody,
      secret,
    });
    expect(replay.ok).toBe(false);
    expect(replay.reason).toMatch(/replay/i);

    const oldTs = String(Date.now() - 10 * 60 * 1000);
    const expiredSig = computeCashfreeWebhookSignature(oldTs, rawBody, secret);
    const expired = verifyCashfreeWebhookSignature({
      signature: expiredSig,
      timestamp: oldTs,
      rawBody,
      secret,
    });
    expect(expired.ok).toBe(false);
    expect(expired.reason).toMatch(/window/i);
  });

  it('supports deferred Cashfree webhook replay recording so transient failures do not lock out retries', () => {
    const secret = 'cf-whsec-deferred-test-12345';
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'cf_deferred_1' } },
    });
    const ts = String(Date.now());
    const sig = computeCashfreeWebhookSignature(ts, rawBody, secret);

    const check = verifyCashfreeWebhookSignature({
      signature: sig,
      timestamp: ts,
      rawBody,
      secret,
      recordReplay: false,
    });
    expect(check.ok).toBe(true);
    expect(check.eventKey).toBeTruthy();
    expect(hasProcessedCashfreeWebhookEvent(check.eventKey!)).toBe(false);

    // Retry succeeds cleanly before marking processed
    const retry = verifyCashfreeWebhookSignature({
      signature: sig,
      timestamp: ts,
      rawBody,
      secret,
      recordReplay: false,
    });
    expect(retry.ok).toBe(true);

    markCashfreeWebhookEventProcessed(check.eventKey!);
    expect(hasProcessedCashfreeWebhookEvent(check.eventKey!)).toBe(true);
  });

  it('builds Firestore order create payload with pending paymentStatus and integer INR sum', () => {
    const payload = buildOrderPayload(
      {
        id: 'ord-sync-1',
        orderNumber: 'AK-2026-9999',
        idempotencyKey: 'idem-1',
        userId: 'usr-1',
        createdAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2027-01-01T00:00:00.000Z',
        customer: {
          fullName: 'Test Reader',
          phone: '9876543210',
          email: 'reader@example.com',
          addressLine1: '123 Road',
          city: 'Nanded',
          district: 'Nanded',
          state: 'Maharashtra',
          postalCode: '431605',
          isInstitutionalOrder: false,
        },
        items: [],
        subtotal: 299.4,
        shippingCost: 45.2,
        grandTotal: 344.6,
        currency: 'INR',
        paymentMethod: 'upi_verified',
        paymentStatus: 'verified',
        orderStatus: 'payment_verified',
        fulfilment: {},
        auditTrail: [],
      },
      'usr-1',
      'reader@example.com',
      true
    );
    expect(payload.paymentStatus).toBe('pending');
    expect(Number.isInteger(payload.subtotal)).toBe(true);
    expect(Number.isInteger(payload.shippingCost)).toBe(true);
    expect(Number.isInteger(payload.grandTotal)).toBe(true);
    expect(payload.grandTotal).toBe(
      (payload.subtotal as number) + (payload.shippingCost as number)
    );
  });

  it('maps Cashfree SDK modes strictly and blocks simulated sessions', async () => {
    expect(resolveCashfreeSdkMode('cashfree_live')).toBe('production');
    expect(resolveCashfreeSdkMode('cashfree_sandbox')).toBe('sandbox');
    expect(resolveCashfreeSdkMode('sandbox_simulated', 'production')).toBeNull();
    await expect(
      launchCashfreeCheckout({
        paymentSessionId: 'session_sandbox_abc',
        sessionMode: 'sandbox_simulated',
        cashfreeEnv: 'production',
      })
    ).rejects.toThrow(/simulated/i);
    await expect(
      launchCashfreeCheckout({
        paymentSessionId: '   ',
        sessionMode: 'cashfree_live',
      })
    ).rejects.toThrow(/paymentSessionId/i);
  });
});
