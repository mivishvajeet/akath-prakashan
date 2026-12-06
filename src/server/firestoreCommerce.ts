import type { Firestore } from 'firebase-admin/firestore';
import type { BookRecord } from '../types/publishing';
import type { CashfreeOrderPaymentRecord } from './cashfreeService';
import type { InventoryTransactionRecord, StockReservation } from './inventoryService';
import type { NotificationOutboxRecord } from './notificationService';
import { assertValidDocumentId, stripUndefinedDeep } from './firestoreRepositories';

export interface WebhookEventClaimRecord {
  eventId: string;
  orderId: string;
  eventType: string;
  claimedAt: string;
  expiresAtMs: number;
}

function toSafeKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 128);
}

export class FirestorePaymentsRepository {
  constructor(private readonly db: Firestore) {}

  async savePayment(record: CashfreeOrderPaymentRecord): Promise<CashfreeOrderPaymentRecord> {
    const orderId = assertValidDocumentId(record.orderId, 'orderId');
    const paymentId = toSafeKey(record.cfOrderId || record.orderId);
    const sanitized = stripUndefinedDeep(record);

    const batch = this.db.batch();
    batch.set(this.db.collection('cashfree_payments').doc(orderId), sanitized, { merge: true });
    batch.set(
      this.db.collection('orders').doc(orderId).collection('payments').doc(paymentId),
      sanitized,
      { merge: true }
    );
    await batch.commit();
    return sanitized;
  }

  async getLatestPaymentForOrder(orderId: string): Promise<CashfreeOrderPaymentRecord | null> {
    const cleanId = assertValidDocumentId(orderId, 'orderId');
    const snap = await this.db.collection('cashfree_payments').doc(cleanId).get();
    return snap.exists ? (snap.data() as CashfreeOrderPaymentRecord) : null;
  }

  /**
   * Atomically claims a webhook event ID in Firestore so duplicate webhook
   * deliveries across concurrent server instances are strictly idempotent.
   */
  async claimWebhookEvent(params: {
    eventId: string;
    orderId: string;
    eventType: string;
    ttlMs?: number;
  }): Promise<{ alreadyProcessed: boolean; record: WebhookEventClaimRecord }> {
    const safeEventId = toSafeKey(params.eventId);
    const ref = this.db.collection('cashfree_webhook_events').doc(safeEventId);
    const nowMs = Date.now();
    const record: WebhookEventClaimRecord = {
      eventId: params.eventId,
      orderId: params.orderId,
      eventType: params.eventType,
      claimedAt: new Date(nowMs).toISOString(),
      expiresAtMs: nowMs + (params.ttlMs || 24 * 60 * 60 * 1000),
    };

    let alreadyProcessed = false;
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) {
        const existing = snap.data() as WebhookEventClaimRecord;
        if (existing.expiresAtMs > nowMs) {
          alreadyProcessed = true;
          return;
        }
      }
      tx.set(ref, record);
    });

    return { alreadyProcessed, record };
  }
}

export class FirestoreInventoryRepository {
  constructor(private readonly db: Firestore) {}

  async reserveStock(input: {
    orderId: string;
    items: Array<{ bookId: string; quantity: number }>;
    actorId?: string;
    ttlMs?: number;
  }): Promise<
    | { ok: true; reservation: StockReservation; transactions: InventoryTransactionRecord[] }
    | { ok: false; reason: string; bookId?: string; available?: number; requested?: number }
  > {
    const orderId = assertValidDocumentId(input.orderId, 'orderId');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = nowMs + (input.ttlMs || 15 * 60 * 1000);

    return this.db.runTransaction(async (tx) => {
      const reservationRef = this.db.collection('inventory_reservations').doc(orderId);
      const existingResSnap = await tx.get(reservationRef);
      if (existingResSnap.exists) {
        const existing = existingResSnap.data() as StockReservation;
        if (existing.status === 'reserved' && existing.expiresAt > nowMs) {
          return { ok: true as const, reservation: existing, transactions: [] };
        }
      }

      // Read all requested books and active reservations inside the transaction
      const bookRefs = input.items.map((item) =>
        this.db.collection('books').doc(assertValidDocumentId(item.bookId, 'bookId'))
      );
      const bookSnaps = await Promise.all(bookRefs.map((ref) => tx.get(ref)));
      const activeResSnap = await tx.get(
        this.db.collection('inventory_reservations').where('status', '==', 'reserved')
      );

      const activeReservedByBook = new Map<string, number>();
      for (const doc of activeResSnap.docs) {
        const res = doc.data() as StockReservation;
        if (res.orderId === orderId) continue;
        if (res.expiresAt <= nowMs) continue;
        for (const item of res.items) {
          activeReservedByBook.set(
            item.bookId,
            (activeReservedByBook.get(item.bookId) || 0) + item.quantity
          );
        }
      }

      for (let i = 0; i < input.items.length; i += 1) {
        const item = input.items[i];
        const bookSnap = bookSnaps[i];
        if (!bookSnap.exists) {
          return { ok: false as const, reason: `Book ${item.bookId} not found`, bookId: item.bookId };
        }
        const book = bookSnap.data() as BookRecord;
        const stockCount = typeof book.stock === 'number' ? book.stock : 0;
        const reserved = activeReservedByBook.get(item.bookId) || 0;
        const available = Math.max(0, stockCount - reserved);
        if (item.quantity <= 0 || available < item.quantity) {
          return {
            ok: false as const,
            reason: `Insufficient stock for "${book.title || book.id}"`,
            bookId: item.bookId,
            available,
            requested: item.quantity,
          };
        }
      }

      const reservation: StockReservation = {
        orderId,
        items: input.items.map((i) => ({ bookId: i.bookId, quantity: i.quantity })),
        status: 'reserved',
        createdAt: nowIso,
        expiresAt,
      };
      tx.set(reservationRef, reservation);

      const transactions: InventoryTransactionRecord[] = [];
      for (let i = 0; i < input.items.length; i += 1) {
        const item = input.items[i];
        const book = bookSnaps[i].data() as BookRecord;
        const stockCount = typeof book.stock === 'number' ? book.stock : 0;
        const txRecord: InventoryTransactionRecord = {
          id: `invtx-res-${orderId}-${item.bookId}-${nowMs}-${i}`,
          bookId: item.bookId,
          bookTitle: book.title || item.bookId,
          orderId,
          type: 'reserve',
          delta: -item.quantity,
          resultingStock: stockCount,
          reason: `15-minute checkout reservation for order ${orderId}`,
          idempotencyKey: `reserve:${orderId}:${item.bookId}`,
          actorUid: input.actorId,
          createdAt: nowIso,
        };
        transactions.push(txRecord);
        tx.set(this.db.collection('inventory_transactions').doc(txRecord.id), stripUndefinedDeep(txRecord));
      }

      return { ok: true as const, reservation, transactions };
    });
  }

  async commitReservedStock(input: {
    orderId: string;
    items: Array<{ bookId: string; quantity: number }>;
    idempotencyKey: string;
    actorId?: string;
  }): Promise<{ ok: true; idempotentReplay: boolean; transactions: InventoryTransactionRecord[] }> {
    const orderId = assertValidDocumentId(input.orderId, 'orderId');
    const safeIdemKey = toSafeKey(input.idempotencyKey);
    const nowIso = new Date().toISOString();

    return this.db.runTransaction(async (tx) => {
      const idemRef = this.db.collection('inventory_idempotency').doc(safeIdemKey);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists) {
        return { ok: true as const, idempotentReplay: true, transactions: [] };
      }

      const reservationRef = this.db.collection('inventory_reservations').doc(orderId);
      const resSnap = await tx.get(reservationRef);
      const bookRefs = input.items.map((item) =>
        this.db.collection('books').doc(assertValidDocumentId(item.bookId, 'bookId'))
      );
      const bookSnaps = await Promise.all(bookRefs.map((ref) => tx.get(ref)));

      const transactions: InventoryTransactionRecord[] = [];
      for (let i = 0; i < input.items.length; i += 1) {
        const item = input.items[i];
        const bookSnap = bookSnaps[i];
        if (!bookSnap.exists) continue;
        const book = bookSnap.data() as BookRecord;
        const previousStock = typeof book.stock === 'number' ? book.stock : 0;
        const newStock = Math.max(0, previousStock - item.quantity);

        tx.update(bookRefs[i], {
          stock: newStock,
          availability: newStock <= 0 ? 'out_of_stock' : newStock <= 5 ? 'limited_stock' : 'in_stock',
        });

        const txRecord: InventoryTransactionRecord = {
          id: `invtx-ded-${orderId}-${item.bookId}-${Date.now()}-${i}`,
          bookId: item.bookId,
          bookTitle: book.title || item.bookId,
          orderId,
          type: 'deduct',
          delta: -item.quantity,
          resultingStock: newStock,
          reason: `Payment confirmed — stock deducted for order ${orderId}`,
          idempotencyKey: `${input.idempotencyKey}:${item.bookId}`,
          actorUid: input.actorId || 'cashfree-webhook',
          createdAt: nowIso,
        };
        transactions.push(txRecord);
        tx.set(this.db.collection('inventory_transactions').doc(txRecord.id), stripUndefinedDeep(txRecord));
      }

      if (resSnap.exists) {
        tx.update(reservationRef, { status: 'committed' });
      }
      tx.set(idemRef, {
        idempotencyKey: input.idempotencyKey,
        orderId,
        committedAt: nowIso,
      });

      return { ok: true as const, idempotentReplay: false, transactions };
    });
  }

  async releaseReservation(orderId: string, reason = 'Payment failed or cancelled'): Promise<boolean> {
    const cleanOrderId = assertValidDocumentId(orderId, 'orderId');
    const nowIso = new Date().toISOString();

    return this.db.runTransaction(async (tx) => {
      const reservationRef = this.db.collection('inventory_reservations').doc(cleanOrderId);
      const resSnap = await tx.get(reservationRef);
      if (!resSnap.exists) return false;
      const reservation = resSnap.data() as StockReservation;
      if (reservation.status !== 'reserved') return false;

      tx.update(reservationRef, { status: 'released' });
      for (let i = 0; i < reservation.items.length; i += 1) {
        const item = reservation.items[i];
        const txRecord: InventoryTransactionRecord = {
          id: `invtx-rel-${cleanOrderId}-${item.bookId}-${Date.now()}-${i}`,
          bookId: item.bookId,
          bookTitle: item.bookId,
          orderId: cleanOrderId,
          type: 'release',
          delta: item.quantity,
          resultingStock: 0,
          idempotencyKey: `release:${cleanOrderId}:${item.bookId}`,
          reason,
          createdAt: nowIso,
        };
        tx.set(this.db.collection('inventory_transactions').doc(txRecord.id), stripUndefinedDeep(txRecord));
      }
      return true;
    });
  }
}

export class FirestoreNotificationsRepository {
  constructor(private readonly db: Firestore) {}

  async saveNotification(record: NotificationOutboxRecord): Promise<NotificationOutboxRecord> {
    const cleanId = assertValidDocumentId(record.id, 'notification.id');
    const sanitized = stripUndefinedDeep({ ...record, id: cleanId });
    await this.db.collection('notifications').doc(cleanId).set(sanitized, { merge: true });
    return sanitized;
  }

  async getById(id: string): Promise<NotificationOutboxRecord | null> {
    const cleanId = assertValidDocumentId(id, 'notification.id');
    const snap = await this.db.collection('notifications').doc(cleanId).get();
    return snap.exists ? (snap.data() as NotificationOutboxRecord) : null;
  }

  async listRecent(limit = 100): Promise<NotificationOutboxRecord[]> {
    const snap = await this.db
      .collection('notifications')
      .orderBy('createdAt', 'desc')
      .limit(Math.min(limit, 200))
      .get();
    return snap.docs.map((d) => d.data() as NotificationOutboxRecord);
  }
}

