import crypto from 'node:crypto';

export type CashfreePaymentStatus =
  | 'pending'
  | 'success'
  | 'failed'
  | 'expired'
  | 'refunded';

export type CashfreeUpiChannel = 'intent' | 'qrcode' | 'collect';

export interface CashfreeOrderPaymentRecord {
  id: string;
  orderId: string;
  cfOrderId: string;
  cfPaymentId?: string;
  paymentSessionId: string;
  gateway: 'cashfree_upi';
  mode: 'cashfree_live' | 'cashfree_sandbox' | 'sandbox_simulated';
  upiChannel: CashfreeUpiChannel;
  amount: number;
  currency: 'INR';
  status: CashfreePaymentStatus;
  idempotencyKey: string;
  qrCodePayload?: string;
  upiIntentLinks?: {
    default?: string;
    gpay?: string;
    phonepe?: string;
    paytm?: string;
    bhim?: string;
  };
  expiresAt: string;
  verifiedAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export const cashfreePaymentsStore: CashfreeOrderPaymentRecord[] = [];
const processedCashfreeEvents = new Map<string, number>();

export function getCashfreeConfig() {
  const env = (process.env.CASHFREE_ENV || 'sandbox').toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';
  const clientId = (process.env.CASHFREE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CASHFREE_CLIENT_SECRET || '').trim();
  // Strictly require dedicated CASHFREE_WEBHOOK_SECRET — never silently substitute another secret
  const webhookSecret = (process.env.CASHFREE_WEBHOOK_SECRET || '').trim();
  const apiVersion = (process.env.CASHFREE_API_VERSION || '2026-01-01').trim();
  const baseUrl =
    env === 'production'
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg';
  const returnUrl = (
    process.env.CASHFREE_RETURN_URL ||
    `${process.env.APP_BASE_URL || 'http://localhost:3000'}/track-order`
  ).trim();

  return {
    env,
    clientId,
    clientSecret,
    webhookSecret,
    apiVersion,
    baseUrl,
    returnUrl,
    isLiveApiConfigured: Boolean(clientId && clientSecret),
  };
}

/**
 * Official Cashfree Webhook HMAC-SHA256 verification:
 * expectedSignature = Base64(HMAC-SHA256(timestamp + rawBody, secret))
 */
export function computeCashfreeWebhookSignature(
  timestamp: string,
  rawBody: string,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}${rawBody}`, 'utf8')
    .digest('base64');
}

export function hasProcessedCashfreeWebhookEvent(eventKey: string): boolean {
  return processedCashfreeEvents.has(eventKey);
}

export function markCashfreeWebhookEventProcessed(eventKey: string): void {
  processedCashfreeEvents.set(eventKey, Date.now());
  if (processedCashfreeEvents.size > 1000) {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [k, t] of processedCashfreeEvents.entries()) {
      if (t < cutoff) processedCashfreeEvents.delete(k);
    }
  }
}

export function verifyCashfreeWebhookSignature(params: {
  signature?: string;
  timestamp?: string;
  rawBody: string;
  secret?: string;
  maxAgeMs?: number;
  recordReplay?: boolean;
}): { ok: boolean; reason?: string; eventKey?: string } {
  const cfg = getCashfreeConfig();
  const secret = (params.secret || cfg.webhookSecret || '').trim();
  if (!secret) {
    return { ok: false, reason: 'CASHFREE_WEBHOOK_SECRET is not configured on server.' };
  }
  if (!params.signature || !params.timestamp) {
    return { ok: false, reason: 'Missing x-webhook-signature or x-webhook-timestamp header.' };
  }

  const tsNum = Number(params.timestamp);
  const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
  const maxAgeMs = params.maxAgeMs ?? 5 * 60 * 1000;
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > maxAgeMs) {
    return { ok: false, reason: 'Cashfree webhook timestamp outside allowed 5-minute window.' };
  }

  const expected = computeCashfreeWebhookSignature(
    params.timestamp,
    params.rawBody,
    secret
  );
  const providedBuf = Buffer.from(params.signature.trim(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'Cashfree webhook HMAC signature mismatch.' };
  }

  const eventKey = crypto
    .createHash('sha256')
    .update(`${params.timestamp}:${params.rawBody}`)
    .digest('hex');
  if (processedCashfreeEvents.has(eventKey)) {
    return { ok: false, reason: 'Duplicate Cashfree webhook event replay detected.', eventKey };
  }
  if (params.recordReplay !== false) {
    markCashfreeWebhookEventProcessed(eventKey);
  }
  return { ok: true, eventKey };
}

export async function createCashfreeUpiSession(input: {
  orderId: string;
  orderNumber: string;
  amount: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  channel: CashfreeUpiChannel;
  upiId?: string;
}): Promise<CashfreeOrderPaymentRecord> {
  const cfg = getCashfreeConfig();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const cfOrderId = `cf_${input.orderNumber.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now().toString(36)}`;
  const idempotencyKey = `cf-pay-${input.orderId}-${Date.now()}`;
  const paymentId = `pay-${crypto.randomBytes(6).toString('hex')}`;

  if (cfg.isLiveApiConfigured) {
    const createRes = await fetch(`${cfg.baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': cfg.clientId,
        'x-client-secret': cfg.clientSecret,
        'x-api-version': cfg.apiVersion,
        'x-idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({
        order_id: cfOrderId,
        order_amount: Number(input.amount.toFixed(2)),
        order_currency: 'INR',
        customer_details: {
          customer_id: input.customerId.slice(0, 48),
          customer_name: input.customerName.slice(0, 100),
          customer_email: input.customerEmail.slice(0, 100),
          customer_phone: input.customerPhone.replace(/\D/g, '').slice(-10),
        },
        order_meta: {
          return_url: `${cfg.returnUrl}?order=${encodeURIComponent(input.orderNumber)}`,
          payment_methods: 'upi',
        },
        order_expiry_time: expiresAt,
      }),
    });

    const createData = (await createRes.json()) as Record<string, unknown>;
    if (!createRes.ok || !createData.payment_session_id) {
      throw new Error(
        String(createData.message || `Cashfree order creation failed (HTTP ${createRes.status})`)
      );
    }

    const paymentSessionId = String(createData.payment_session_id);
    let qrCodePayload: string | undefined;
    let upiIntentLinks: CashfreeOrderPaymentRecord['upiIntentLinks'];

    // Call Cashfree Order Pay API strictly with UPI channel (link = Intent, qrcode = Dynamic QR, collect = VPA)
    const cfChannel =
      input.channel === 'intent'
        ? 'link'
        : input.channel === 'qrcode'
        ? 'qrcode'
        : 'collect';
    try {
      const payRes = await fetch(`${cfg.baseUrl}/orders/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-version': cfg.apiVersion,
        },
        body: JSON.stringify({
          payment_session_id: paymentSessionId,
          payment_method: {
            upi: {
              channel: cfChannel,
              ...(input.channel === 'collect' && input.upiId ? { upi_id: input.upiId } : {}),
            },
          },
        }),
      });
      if (payRes.ok) {
        const payData = (await payRes.json()) as {
          data?: {
            payload?: Record<string, string>;
          };
        };
        const payload = payData?.data?.payload;
        if (payload) {
          if (input.channel === 'qrcode') {
            qrCodePayload = payload.qrcode || payload.default;
          } else if (input.channel === 'intent') {
            upiIntentLinks = {
              default: payload.default,
              gpay: payload.gpay,
              phonepe: payload.phonepe,
              paytm: payload.paytm,
              bhim: payload.bhim,
            };
          }
        }
      }
    } catch {
      // Fallback to Cashfree Web JS SDK checkout with payment_session_id
    }

    const record: CashfreeOrderPaymentRecord = {
      id: paymentId,
      orderId: input.orderId,
      cfOrderId,
      paymentSessionId,
      gateway: 'cashfree_upi',
      mode: cfg.env === 'production' ? 'cashfree_live' : 'cashfree_sandbox',
      upiChannel: input.channel,
      amount: Number(input.amount.toFixed(2)),
      currency: 'INR',
      status: 'pending',
      idempotencyKey,
      qrCodePayload,
      upiIntentLinks,
      expiresAt,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    cashfreePaymentsStore.unshift(record);
    return record;
  }

  // Fail closed in production when Cashfree credentials are absent
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_SANDBOX_PAYMENT_SIMULATION !== 'true'
  ) {
    throw new Error(
      'Payment gateway credentials (CASHFREE_CLIENT_ID / CASHFREE_CLIENT_SECRET) are not configured in production.'
    );
  }

  // Sandbox preview fallback (non-production only) when Cashfree credentials are not set in env
  const sessionToken = `session_sandbox_${crypto.randomBytes(16).toString('hex')}`;
  const sandboxRef = `CF_SANDBOX_${input.orderNumber}`;
  const record: CashfreeOrderPaymentRecord = {
    id: paymentId,
    orderId: input.orderId,
    cfOrderId,
    paymentSessionId: sessionToken,
    gateway: 'cashfree_upi',
    mode: 'sandbox_simulated',
    upiChannel: input.channel,
    amount: Number(input.amount.toFixed(2)),
    currency: 'INR',
    status: 'pending',
    idempotencyKey,
    qrCodePayload:
      input.channel === 'qrcode'
        ? `cashfree-sandbox-qr://pay?order=${encodeURIComponent(sandboxRef)}&am=${input.amount.toFixed(2)}&cu=INR`
        : undefined,
    upiIntentLinks:
      input.channel === 'intent'
        ? {
            default: `cashfree-sandbox-intent://upi?session=${encodeURIComponent(sessionToken)}`,
          }
        : undefined,
    expiresAt,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  cashfreePaymentsStore.unshift(record);
  return record;
}

export async function verifyCashfreeOrderStatusRemote(
  cfOrderId: string
): Promise<{
  verified: boolean;
  status: CashfreePaymentStatus;
  cfPaymentId?: string;
  paidAmount?: number;
  currency?: string;
}> {
  const cfg = getCashfreeConfig();
  if (!cfg.isLiveApiConfigured) {
    const local = cashfreePaymentsStore.find((p) => p.cfOrderId === cfOrderId);
    if (!local) return { verified: false, status: 'pending' };
    return {
      verified: local.status === 'success',
      status: local.status,
      cfPaymentId: local.cfPaymentId,
      paidAmount: local.amount,
      currency: local.currency,
    };
  }

  const res = await fetch(
    `${cfg.baseUrl}/orders/${encodeURIComponent(cfOrderId)}/payments`,
    {
      method: 'GET',
      headers: {
        'x-client-id': cfg.clientId,
        'x-client-secret': cfg.clientSecret,
        'x-api-version': cfg.apiVersion,
      },
    }
  );
  if (!res.ok) {
    return { verified: false, status: 'pending' };
  }
  const payments = (await res.json()) as Array<{
    cf_payment_id?: string | number;
    payment_status?: string;
    payment_amount?: number;
    payment_currency?: string;
  }>;
  if (!Array.isArray(payments) || payments.length === 0) {
    return { verified: false, status: 'pending' };
  }
  const paid = payments.find(
    (p) => String(p.payment_status || '').toUpperCase() === 'SUCCESS'
  );
  if (paid) {
    const rawAmt = Number(paid.payment_amount);
    const rawCurrency =
      typeof paid.payment_currency === 'string'
        ? paid.payment_currency.trim().toUpperCase()
        : '';
    return {
      verified: Number.isFinite(rawAmt) && rawAmt > 0 && rawCurrency === 'INR',
      status: 'success',
      cfPaymentId: paid.cf_payment_id ? String(paid.cf_payment_id) : undefined,
      paidAmount: Number.isFinite(rawAmt) ? rawAmt : 0,
      currency: rawCurrency,
    };
  }
  const failed = payments.find((p) =>
    ['FAILED', 'USER_DROPPED', 'VOID'].includes(
      String(p.payment_status || '').toUpperCase()
    )
  );
  if (failed) {
    return {
      verified: false,
      status: 'failed',
      cfPaymentId: failed.cf_payment_id ? String(failed.cf_payment_id) : undefined,
    };
  }
  return { verified: false, status: 'pending' };
}

export function getLatestPaymentForOrder(
  orderId: string
): CashfreeOrderPaymentRecord | undefined {
  return cashfreePaymentsStore.find((p) => p.orderId === orderId);
}

export function exportCashfreeDurableState(): {
  payments: CashfreeOrderPaymentRecord[];
  processedEvents: Array<[string, number]>;
} {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const freshEvents: Array<[string, number]> = [];
  for (const [k, ts] of processedCashfreeEvents.entries()) {
    if (ts >= cutoff) freshEvents.push([k, ts]);
  }
  return {
    payments: cashfreePaymentsStore.slice(0, 1000),
    processedEvents: freshEvents.slice(-2000),
  };
}

export function hydrateCashfreeDurableState(state?: {
  payments?: CashfreeOrderPaymentRecord[];
  processedEvents?: Array<[string, number]>;
}): void {
  if (!state) return;
  if (Array.isArray(state.payments)) {
    for (const p of state.payments) {
      if (!p || typeof p.id !== 'string') continue;
      const existingIdx = cashfreePaymentsStore.findIndex((x) => x.id === p.id);
      if (existingIdx !== -1) {
        cashfreePaymentsStore[existingIdx] = {
          ...cashfreePaymentsStore[existingIdx],
          ...p,
        };
      } else {
        cashfreePaymentsStore.push(p);
      }
    }
  }
  if (Array.isArray(state.processedEvents)) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const entry of state.processedEvents) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number' && entry[1] >= cutoff) {
        processedCashfreeEvents.set(entry[0], entry[1]);
      }
    }
  }
}
