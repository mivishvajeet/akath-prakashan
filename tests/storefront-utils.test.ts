import { describe, it, expect } from 'vitest';
import { buildOrderInvoiceHtml } from '../src/utils/orderInvoice';
import { shouldUseStaticApiAdapter } from '../src/utils/githubPagesAdapter';
import type { OrderRecord } from '../src/types/publishing';

function createSampleOrder(overrides?: Partial<OrderRecord>): OrderRecord {
  return {
    id: 'ord-test-1',
    orderNumber: 'AK-2026-0042',
    idempotencyKey: 'idem-test-0042',
    createdAt: '2026-03-10T10:15:00.000Z',
    updatedAt: '2026-03-10T10:20:00.000Z',
    orderStatus: 'payment_verified',
    paymentStatus: 'verified',
    paymentMethod: 'upi_verified',
    paymentReference: 'UPI-99887766',
    fulfilment: {},
    currency: 'INR',
    subtotal: 650,
    discountAmount: 0,
    shippingCost: 0,
    grandTotal: 650,
    items: [
      {
        bookId: 'book-scholar-juice',
        slug: 'scholar-juice',
        title: 'स्कॉलर ज्यूस',
        authorName: 'जी. के. ऐनापुरे',
        format: 'Paperback',
        unitPrice: 350,
        requestedQuantity: 1,
        approvedQuantity: 1,
        availableStock: 10,
        lineTotal: 350,
      },
      {
        bookId: 'book-dhukyachi-dulai',
        slug: 'dhukyachi-dulai',
        title: 'धुक्याची दुलाई',
        authorName: 'अनुरत्न वाघमारे',
        format: 'Paperback',
        unitPrice: 300,
        requestedQuantity: 1,
        approvedQuantity: 1,
        availableStock: 8,
        lineTotal: 300,
      },
    ],
    customer: {
      fullName: 'Aarav Deshmukh',
      email: 'aarav@example.com',
      phone: '9822012345',
      addressLine1: '14, Sahitya Nagar',
      city: 'Nanded',
      district: 'Nanded',
      state: 'Maharashtra',
      postalCode: '431605',
      isInstitutionalOrder: false,
    },
    auditTrail: [],
    ...overrides,
  };
}

describe('Storefront Utilities — Printable Order Invoice', () => {
  it('renders an HSN 4901 (0% GST) bilingual printable HTML invoice with totals', () => {
    const order = createSampleOrder();
    const htmlEn = buildOrderInvoiceHtml(order, 'en');
    expect(htmlEn).toContain('AK-2026-0042');
    expect(htmlEn).toContain('4901');
    expect(htmlEn).toContain('₹650');
    expect(htmlEn).toContain('Aarav Deshmukh');
    expect(htmlEn).toContain('UPI-99887766');

    const htmlMr = buildOrderInvoiceHtml(order, 'mr');
    expect(htmlMr).toContain('अकथ प्रकाशन');
    expect(htmlMr).toContain('AK-2026-0042');
    expect(htmlMr).toContain('₹650');
  });

  it('escapes HTML/XSS payloads in customer fields and item titles', () => {
    const maliciousOrder = createSampleOrder({
      customer: {
        fullName: '<script>alert("xss")</script>Reader',
        email: 'test@example.com',
        phone: '9822012345',
        addressLine1: '<img src=x onerror=alert(1)>Lane',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        postalCode: '411001',
        isInstitutionalOrder: false,
      },
    });
    const html = buildOrderInvoiceHtml(maliciousOrder, 'en');
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;Reader');
  });
});

describe('Static API Adapter Host Detection', () => {
  it('does not intercept API calls on Vercel, custom domains, or local dev hosts', () => {
    expect(shouldUseStaticApiAdapter('akath-prakashan-one.vercel.app')).toBe(false);
    expect(shouldUseStaticApiAdapter('akath-prakashan-preview.vercel.app')).toBe(false);
    expect(shouldUseStaticApiAdapter('akathpublication.arthsankalp.com')).toBe(false);
    expect(shouldUseStaticApiAdapter('shop.example.org')).toBe(false);
    expect(shouldUseStaticApiAdapter('localhost')).toBe(false);
    expect(shouldUseStaticApiAdapter('127.0.0.1')).toBe(false);
    expect(shouldUseStaticApiAdapter('app-123.run.app')).toBe(false);
  });

  it('activates only for explicit static hosts or build flags', () => {
    expect(shouldUseStaticApiAdapter('mivishvajeet.github.io')).toBe(true);
    expect(
      shouldUseStaticApiAdapter('akath-prakashan-one.vercel.app', {
        viteGithubPages: true,
      })
    ).toBe(true);
    expect(
      shouldUseStaticApiAdapter('custom.example.com', {
        staticBundleActive: true,
      })
    ).toBe(true);
  });
});
