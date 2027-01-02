// Lazy loader for the official Cashfree Web JS SDK v3.
// Loads https://sdk.cashfree.com/js/v3/cashfree.js only when a live or sandbox
// Cashfree checkout session is opened, keeping initial storefront loads fast.

export type CashfreeSdkMode = 'production' | 'sandbox';

export interface CashfreeCheckoutResult {
  error?: { message?: string; code?: string };
  paymentDetails?: unknown;
  redirect?: boolean;
}

interface CashfreeInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_modal' | '_self' | '_blank';
  }) => Promise<CashfreeCheckoutResult>;
}

declare global {
  interface Window {
    Cashfree?: (options: { mode: CashfreeSdkMode }) => CashfreeInstance;
  }
}

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let sdkLoadPromise: Promise<void> | null = null;

export function resolveCashfreeSdkMode(
  sessionMode: string,
  cashfreeEnv?: string
): CashfreeSdkMode | null {
  if (sessionMode === 'cashfree_live') return 'production';
  if (sessionMode === 'cashfree_sandbox') return 'sandbox';
  if (sessionMode !== 'sandbox_simulated' && cashfreeEnv === 'production') {
    return 'production';
  }
  return null;
}

export function loadCashfreeSdk(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Cashfree SDK requires a browser environment.'));
  }
  if (typeof window.Cashfree === 'function') {
    return Promise.resolve();
  }
  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CASHFREE_SDK_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          existing.remove();
          sdkLoadPromise = null;
          reject(new Error('Failed to load Cashfree payment SDK.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      if (typeof window.Cashfree === 'function') {
        resolve();
      } else {
        sdkLoadPromise = null;
        reject(new Error('Cashfree SDK loaded without exposing window.Cashfree.'));
      }
    };
    script.onerror = () => {
      script.remove();
      sdkLoadPromise = null;
      reject(new Error('Unable to load Cashfree payment SDK. Please check your connection.'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

/**
 * Opens Cashfree's hosted checkout modal for a server-issued paymentSessionId.
 * IMPORTANT: Never trust the returned paymentDetails to mark an order paid.
 * Callers must always reconcile payment status against the server after return.
 */
export async function launchCashfreeCheckout(params: {
  paymentSessionId: string;
  sessionMode: string;
  cashfreeEnv?: string;
}): Promise<CashfreeCheckoutResult> {
  const cleanSessionId = (params.paymentSessionId || '').trim();
  if (!cleanSessionId) {
    throw new Error('Missing Cashfree paymentSessionId.');
  }
  const sdkMode = resolveCashfreeSdkMode(params.sessionMode, params.cashfreeEnv);
  if (!sdkMode) {
    throw new Error('Cashfree JS SDK cannot be launched for a simulated session.');
  }

  await loadCashfreeSdk();
  if (typeof window.Cashfree !== 'function') {
    throw new Error('Cashfree payment SDK is unavailable.');
  }
  const cashfree = window.Cashfree({ mode: sdkMode });
  return cashfree.checkout({
    paymentSessionId: cleanSessionId,
    redirectTarget: '_modal',
  });
}
