import crypto from 'node:crypto';
import { BookRecord } from '../types/publishing';

export type InventoryTxType = 'reserve' | 'deduct' | 'release' | 'manual_adjust';

export interface InventoryTransactionRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  type: InventoryTxType;
  delta: number;
  resultingStock: number;
  orderId?: string;
  idempotencyKey: string;
  actorUid?: string;
  reason: string;
  createdAt: string;
}

export interface StockReservation {
  orderId: string;
  items: Array<{ bookId: string; quantity: number }>;
  status: 'reserved' | 'committed' | 'released';
  expiresAt: number;
  createdAt: string;
}

export const inventoryTransactionsLedger: InventoryTransactionRecord[] = [];
const activeReservations = new Map<string, StockReservation>();
const seenIdempotencyKeys = new Set<string>();
const DEFAULT_LOW_STOCK_THRESHOLD = 10;
const RESERVATION_TTL_MS = 15 * 60 * 1000;

export function getReservedQuantityForBook(bookId: string): number {
  releaseExpiredReservationsSync();
  let total = 0;
  for (const r of activeReservations.values()) {
    if (r.status !== 'reserved') continue;
    for (const item of r.items) {
      if (item.bookId === bookId) total += item.quantity;
    }
  }
  return total;
}

export function getAvailableStock(book: BookRecord): number {
  return Math.max(0, book.stock - getReservedQuantityForBook(book.id));
}

export function releaseExpiredReservationsSync(booksStore?: BookRecord[]): number {
  const now = Date.now();
  let releasedCount = 0;
  for (const [orderId, resv] of activeReservations.entries()) {
    if (resv.status === 'reserved' && resv.expiresAt <= now) {
      resv.status = 'released';
      releasedCount += 1;
      for (const item of resv.items) {
        const book = booksStore?.find((b) => b.id === item.bookId);
        const key = `release-expired:${orderId}:${item.bookId}`;
        if (!seenIdempotencyKeys.has(key)) {
          seenIdempotencyKeys.add(key);
          inventoryTransactionsLedger.unshift({
            id: `invtx-${crypto.randomBytes(5).toString('hex')}`,
            bookId: item.bookId,
            bookTitle: book?.title || item.bookId,
            type: 'release',
            delta: item.quantity,
            resultingStock: book?.stock ?? 0,
            orderId,
            idempotencyKey: key,
            reason: `Auto-released expired UPI payment reservation for order ${orderId}`,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
  }
  return releasedCount;
}

export function reserveStockForOrder(
  orderId: string,
  items: Array<{ bookId: string; quantity: number }>,
  booksStore: BookRecord[],
  actorUid?: string
): { ok: boolean; error?: string } {
  releaseExpiredReservationsSync(booksStore);

  const existing = activeReservations.get(orderId);
  if (existing && (existing.status === 'reserved' || existing.status === 'committed')) {
    return { ok: true };
  }

  // Atomic pre-check across all line items before mutating anything
  for (const line of items) {
    const book = booksStore.find((b) => b.id === line.bookId);
    if (!book) {
      return { ok: false, error: `Book ${line.bookId} not found.` };
    }
    const available = getAvailableStock(book);
    if (available < line.quantity) {
      return {
        ok: false,
        error: `Insufficient stock for ${book.title} (available: ${available}, requested: ${line.quantity}).`,
      };
    }
  }

  const nowIso = new Date().toISOString();
  activeReservations.set(orderId, {
    orderId,
    items: items.map((i) => ({ bookId: i.bookId, quantity: i.quantity })),
    status: 'reserved',
    expiresAt: Date.now() + RESERVATION_TTL_MS,
    createdAt: nowIso,
  });

  for (const line of items) {
    const book = booksStore.find((b) => b.id === line.bookId);
    const key = `reserve:${orderId}:${line.bookId}`;
    if (!seenIdempotencyKeys.has(key)) {
      seenIdempotencyKeys.add(key);
      inventoryTransactionsLedger.unshift({
        id: `invtx-${crypto.randomBytes(5).toString('hex')}`,
        bookId: line.bookId,
        bookTitle: book?.title || line.bookId,
        type: 'reserve',
        delta: -line.quantity,
        resultingStock: book ? getAvailableStock(book) : 0,
        orderId,
        idempotencyKey: key,
        actorUid,
        reason: `Reserved ${line.quantity} copy(ies) for UPI payment window (${orderId})`,
        createdAt: nowIso,
      });
    }
  }
  return { ok: true };
}

/**
 * Atomic idempotent stock commitment on verified Cashfree UPI payment.
 * Guarantees each order's inventory is deducted at most once even under webhook retries.
 */
export function commitReservedStockForOrder(
  orderId: string,
  items: Array<{ bookId: string; quantity: number }>,
  booksStore: BookRecord[],
  actorUid?: string
): { committed: boolean; alreadyCommitted: boolean; lowStockBookIds: string[] } {
  const commitIdempotencyKey = `commit:${orderId}`;
  if (seenIdempotencyKeys.has(commitIdempotencyKey)) {
    return { committed: false, alreadyCommitted: true, lowStockBookIds: [] };
  }

  const resv = activeReservations.get(orderId);
  const nowIso = new Date().toISOString();
  const lowStockBookIds: string[] = [];

  for (const line of items) {
    const book = booksStore.find((b) => b.id === line.bookId);
    if (!book) continue;
    book.stock = Math.max(0, book.stock - line.quantity);
    if (book.stock <= DEFAULT_LOW_STOCK_THRESHOLD) {
      lowStockBookIds.push(book.id);
    }
    inventoryTransactionsLedger.unshift({
      id: `invtx-${crypto.randomBytes(5).toString('hex')}`,
      bookId: book.id,
      bookTitle: book.title,
      type: 'deduct',
      delta: -line.quantity,
      resultingStock: book.stock,
      orderId,
      idempotencyKey: `${commitIdempotencyKey}:${book.id}`,
      actorUid,
      reason: `Verified Cashfree UPI payment deduction for order ${orderId}`,
      createdAt: nowIso,
    });
  }

  if (resv) {
    resv.status = 'committed';
  }
  seenIdempotencyKeys.add(commitIdempotencyKey);

  return { committed: true, alreadyCommitted: false, lowStockBookIds };
}

export function releaseStockReservationForOrder(
  orderId: string,
  booksStore: BookRecord[],
  reason = 'Payment failed or order cancelled before dispatch'
): boolean {
  const resv = activeReservations.get(orderId);
  if (!resv || resv.status !== 'reserved') return false;
  resv.status = 'released';
  const nowIso = new Date().toISOString();
  for (const line of resv.items) {
    const book = booksStore.find((b) => b.id === line.bookId);
    const key = `release:${orderId}:${line.bookId}:${Date.now()}`;
    inventoryTransactionsLedger.unshift({
      id: `invtx-${crypto.randomBytes(5).toString('hex')}`,
      bookId: line.bookId,
      bookTitle: book?.title || line.bookId,
      type: 'release',
      delta: line.quantity,
      resultingStock: book?.stock ?? 0,
      orderId,
      idempotencyKey: key,
      reason,
      createdAt: nowIso,
    });
  }
  return true;
}

export function recordManualInventoryAdjustment(
  book: BookRecord,
  delta: number,
  reason: string,
  actorUid?: string
): InventoryTransactionRecord {
  const nextStock = Math.max(0, book.stock + delta);
  book.stock = nextStock;
  const tx: InventoryTransactionRecord = {
    id: `invtx-${crypto.randomBytes(5).toString('hex')}`,
    bookId: book.id,
    bookTitle: book.title,
    type: 'manual_adjust',
    delta,
    resultingStock: nextStock,
    idempotencyKey: `manual:${book.id}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
    actorUid,
    reason,
    createdAt: new Date().toISOString(),
  };
  inventoryTransactionsLedger.unshift(tx);
  return tx;
}

export function getLowStockBooks(
  booksStore: BookRecord[],
  threshold = DEFAULT_LOW_STOCK_THRESHOLD
) {
  releaseExpiredReservationsSync(booksStore);
  return booksStore
    .filter((b) => b.stock <= threshold)
    .map((b) => ({
      bookId: b.id,
      title: b.title,
      stock: b.stock,
      reserved: getReservedQuantityForBook(b.id),
      available: getAvailableStock(b),
      threshold,
    }));
}

export function exportInventoryDurableState(): {
  transactions: InventoryTransactionRecord[];
  reservations: StockReservation[];
  seenIdempotencyKeys: string[];
} {
  return {
    transactions: inventoryTransactionsLedger.slice(0, 2000),
    reservations: Array.from(activeReservations.values()).slice(0, 1000),
    seenIdempotencyKeys: Array.from(seenIdempotencyKeys).slice(-4000),
  };
}

export function hydrateInventoryDurableState(state?: {
  transactions?: InventoryTransactionRecord[];
  reservations?: StockReservation[];
  seenIdempotencyKeys?: string[];
}): void {
  if (!state) return;
  if (Array.isArray(state.transactions)) {
    for (const tx of state.transactions) {
      if (tx && typeof tx.id === 'string' && !inventoryTransactionsLedger.some((x) => x.id === tx.id)) {
        inventoryTransactionsLedger.push(tx);
      }
    }
  }
  if (Array.isArray(state.reservations)) {
    for (const r of state.reservations) {
      if (r && typeof r.orderId === 'string' && !activeReservations.has(r.orderId)) {
        activeReservations.set(r.orderId, r);
      }
    }
  }
  if (Array.isArray(state.seenIdempotencyKeys)) {
    for (const key of state.seenIdempotencyKeys) {
      if (typeof key === 'string') seenIdempotencyKeys.add(key);
    }
  }
}
