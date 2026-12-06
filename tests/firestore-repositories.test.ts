import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  getAdminFirestore,
  getAdminFirestoreAccessStatus,
  getActivePersistenceEngine,
  resetAdminFirestoreCacheForTests,
} from '../src/server/firestoreAdmin';
import { getDatabaseStatusSummaryAsync } from '../src/server/cloudPersistence';
import {
  createFirestoreRepositories,
  RepositoryForbiddenError,
} from '../src/server/firestoreRepositories';
import {
  FirestoreInventoryRepository,
  FirestoreNotificationsRepository,
  FirestorePaymentsRepository,
} from '../src/server/firestoreCommerce';
import { migrateJsonSnapshotToFirestore } from '../src/server/firestoreMigration';

/**
 * Faithful in-process Firestore Admin test double supporting:
 * - collections, subcollections, doc CRUD, merge: true
 * - where('=='), orderBy, limit, startAfter(docSnap), count()
 * - WriteBatch
 * - Atomic runTransaction() with serialized optimistic isolation
 */
function createInMemoryFirestore(): Firestore {
  const store = new Map<string, Map<string, Record<string, unknown>>>();
  let txQueue = Promise.resolve();

  function getColMap(colPath: string): Map<string, Record<string, unknown>> {
    let m = store.get(colPath);
    if (!m) {
      m = new Map();
      store.set(colPath, m);
    }
    return m;
  }

  function makeDocSnap(colPath: string, id: string, data: Record<string, unknown> | undefined) {
    return {
      id,
      exists: data !== undefined,
      ref: makeDocRef(colPath, id),
      data: () => (data ? structuredClone(data) : undefined),
    };
  }

  function makeDocRef(colPath: string, id: string): any {
    return {
      id,
      path: `${colPath}/${id}`,
      collection(subName: string) {
        return makeCollectionRef(`${colPath}/${id}/${subName}`);
      },
      async get() {
        return makeDocSnap(colPath, id, getColMap(colPath).get(id));
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        const col = getColMap(colPath);
        const next = opts?.merge && col.has(id)
          ? { ...col.get(id)!, ...structuredClone(data) }
          : structuredClone(data);
        col.set(id, next);
      },
      async update(patch: Record<string, unknown>) {
        const col = getColMap(colPath);
        if (!col.has(id)) throw new Error(`NOT_FOUND: ${colPath}/${id}`);
        col.set(id, { ...col.get(id)!, ...structuredClone(patch) });
      },
      async delete() {
        getColMap(colPath).delete(id);
      },
    };
  }

  function makeQuery(
    colPath: string,
    filters: Array<{ field: string; op: string; value: unknown }> = [],
    order?: { field: string; dir: 'asc' | 'desc' },
    cursorId?: string,
    maxLimit?: number
  ): any {
    const apply = () => {
      let entries = Array.from(getColMap(colPath).entries()).map(([id, data]) => ({
        id,
        data: structuredClone(data),
      }));
      for (const f of filters) {
        entries = entries.filter((e) => {
          const val = e.data[f.field];
          if (f.op === '==') return val === f.value;
          return true;
        });
      }
      if (order) {
        entries.sort((a, b) => {
          const av = String(a.data[order.field] ?? '');
          const bv = String(b.data[order.field] ?? '');
          return order.dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (cursorId) {
        const idx = entries.findIndex((e) => e.id === cursorId);
        if (idx >= 0) entries = entries.slice(idx + 1);
      }
      if (typeof maxLimit === 'number') {
        entries = entries.slice(0, maxLimit);
      }
      return entries;
    };

    return {
      where(field: string, op: string, value: unknown) {
        return makeQuery(colPath, [...filters, { field, op, value }], order, cursorId, maxLimit);
      },
      orderBy(field: string, dir: 'asc' | 'desc' = 'asc') {
        return makeQuery(colPath, filters, { field, dir }, cursorId, maxLimit);
      },
      startAfter(docSnap: { id: string }) {
        return makeQuery(colPath, filters, order, docSnap.id, maxLimit);
      },
      limit(n: number) {
        return makeQuery(colPath, filters, order, cursorId, n);
      },
      count() {
        return {
          async get() {
            const entries = apply();
            return { data: () => ({ count: entries.length }) };
          },
        };
      },
      async get() {
        const entries = apply();
        const docs = entries.map((e) => makeDocSnap(colPath, e.id, e.data));
        return { empty: docs.length === 0, docs };
      },
    };
  }

  function makeCollectionRef(colPath: string): any {
    return {
      ...makeQuery(colPath),
      doc(id: string) {
        return makeDocRef(colPath, id);
      },
    };
  }

  return {
    collection(name: string) {
      return makeCollectionRef(name);
    },
    batch() {
      const ops: Array<() => Promise<void>> = [];
      return {
        set(ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) {
          ops.push(() => ref.set(data, opts));
        },
        update(ref: any, patch: Record<string, unknown>) {
          ops.push(() => ref.update(patch));
        },
        delete(ref: any) {
          ops.push(() => ref.delete());
        },
        async commit() {
          for (const op of ops) await op();
        },
      };
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        const writes: Array<() => Promise<void>> = [];
        const tx = {
          async get(target: any) {
            return target.get();
          },
          set(ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            writes.push(() => ref.set(data, opts));
          },
          update(ref: any, patch: Record<string, unknown>) {
            writes.push(() => ref.update(patch));
          },
          delete(ref: any) {
            writes.push(() => ref.delete());
          },
        };
        const result = await fn(tx);
        for (const w of writes) await w();
        return result;
      });
      txQueue = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  } as unknown as Firestore;
}

function getTestFirestore(): Firestore {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const db = getAdminFirestore();
    if (db) return db;
  }
  return createInMemoryFirestore();
}

describe('Backend Firestore Migration & Persistence Architecture', () => {
  beforeEach(() => {
    resetAdminFirestoreCacheForTests();
  });

  it('reports local-json-snapshot honestly when Admin Firestore credentials are absent', async () => {
    if (process.env.FIRESTORE_EMULATOR_HOST) {
      const status = getAdminFirestoreAccessStatus();
      expect(status.firestoreReady).toBe(true);
      expect(status.credentialSource).toBe('emulator');
      return;
    }
    const status = getAdminFirestoreAccessStatus();
    expect(status.firestoreReady).toBe(false);
    expect(status.serverReadWriteCapable).toBe(false);
    expect(status.setupRequirement).toContain('GOOGLE_APPLICATION_CREDENTIALS');
    expect(getActivePersistenceEngine()).toBe('local-json-snapshot');

    const dbSummary = await getDatabaseStatusSummaryAsync(false);
    expect(dbSummary.engine).toBe('local-json-snapshot');
    expect(dbSummary.connected).toBe(false);
    expect(dbSummary.serverReadWrite.capable).toBe(false);
    expect(dbSummary.firebaseAuth.adminIdTokenVerifierReady).toBe(true);
    expect(dbSummary.adminSdk.firestoreReady).toBe(false);
  });

  it('supports Firestore repository CRUD, pagination, and ownership enforcement', async () => {
    const db = getTestFirestore();
    const repos = createFirestoreRepositories(db);

    await repos.addresses.upsertAddress(
      {
        id: 'addr-1',
        userId: 'user-a',
        label: 'Home',
        fullName: 'Aarav',
        phone: '9876543210',
        addressLine1: 'Line 1',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        postalCode: '411001',
        isDefault: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      { userId: 'user-a' }
    );

    await repos.addresses.upsertAddress(
      {
        id: 'addr-2',
        userId: 'user-a',
        label: 'Work',
        fullName: 'Aarav',
        phone: '9876543210',
        addressLine1: 'Line 2',
        city: 'Pune',
        district: 'Pune',
        state: 'Maharashtra',
        postalCode: '411002',
        isDefault: true,
        createdAt: '2026-12-02T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
      { userId: 'user-a' }
    );

    const addr1 = await repos.addresses.getById('addr-1', { userId: 'user-a' });
    expect(addr1?.isDefault).toBe(false);

    // Non-owner cannot read or delete another user's address
    await expect(
      repos.addresses.getById('addr-2', { userId: 'user-b' })
    ).rejects.toThrow(RepositoryForbiddenError);
    await expect(
      repos.addresses.delete('addr-2', { userId: 'user-b' })
    ).rejects.toThrow(RepositoryForbiddenError);

    // Admin can read another user's address
    const adminRead = await repos.addresses.getById('addr-2', {
      userId: 'admin-1',
      isAdmin: true,
    });
    expect(adminRead?.id).toBe('addr-2');

    // Pagination on books
    for (let i = 1; i <= 5; i += 1) {
      await repos.books.upsert({
        id: `book-${i}`,
        slug: `book-${i}`,
        title: `पुस्तक ${i}`,
        authorId: 'auth-1',
        genre: 'Novel',
        priceInr: 250,
        pages: 200,
        language: 'Marathi',
        stockStatus: 'in_stock',
        stock: 10,
        status: 'published',
        coverImage: '',
      } as any);
    }
    const page1 = await repos.books.list({ limit: 2, orderByField: 'id', orderDirection: 'asc' });
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursorId).toBe('book-2');
    const page2 = await repos.books.list({
      limit: 2,
      cursorId: page1.nextCursorId!,
      orderByField: 'id',
      orderDirection: 'asc',
    });
    expect(page2.items.map((b) => b.id)).toEqual(['book-3', 'book-4']);
  });

  it('prevents overselling across concurrent Firestore inventory reservations', async () => {
    const db = getTestFirestore();
    const repos = createFirestoreRepositories(db);
    const inventory = new FirestoreInventoryRepository(db);

    await repos.books.upsert({
      id: 'book-scarce',
      slug: 'book-scarce',
      title: 'दुर्मीळ ग्रंथ',
      authorId: 'auth-1',
      genre: 'Essay',
      priceInr: 300,
      pages: 150,
      language: 'Marathi',
      stockStatus: 'limited_stock',
      stock: 3,
      status: 'published',
      coverImage: '',
    } as any);

    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((idx) =>
        inventory.reserveStock({
          orderId: `ord-concurrent-${idx}`,
          items: [{ bookId: 'book-scarce', quantity: 1 }],
        })
      )
    );

    const succeeded = results.filter((r) => r.ok);
    const rejected = results.filter((r) => !r.ok);
    expect(succeeded).toHaveLength(3);
    expect(rejected).toHaveLength(2);
  });

  it('enforces payment webhook idempotency and single stock deduction on retries', async () => {
    const db = getTestFirestore();
    const repos = createFirestoreRepositories(db);
    const payments = new FirestorePaymentsRepository(db);
    const inventory = new FirestoreInventoryRepository(db);

    await repos.books.upsert({
      id: 'book-idem',
      slug: 'book-idem',
      title: 'पुस्तक',
      authorId: 'auth-1',
      genre: 'Poetry',
      priceInr: 200,
      pages: 100,
      language: 'Marathi',
      stockStatus: 'in_stock',
      stock: 5,
      status: 'published',
      coverImage: '',
    } as any);

    const firstClaim = await payments.claimWebhookEvent({
      eventId: 'cf-evt-1001',
      orderId: 'ord-idem-1',
      eventType: 'PAYMENT_SUCCESS_WEBHOOK',
    });
    const duplicateClaim = await payments.claimWebhookEvent({
      eventId: 'cf-evt-1001',
      orderId: 'ord-idem-1',
      eventType: 'PAYMENT_SUCCESS_WEBHOOK',
    });
    expect(firstClaim.alreadyProcessed).toBe(false);
    expect(duplicateClaim.alreadyProcessed).toBe(true);

    await inventory.reserveStock({
      orderId: 'ord-idem-1',
      items: [{ bookId: 'book-idem', quantity: 2 }],
    });

    const commit1 = await inventory.commitReservedStock({
      orderId: 'ord-idem-1',
      items: [{ bookId: 'book-idem', quantity: 2 }],
      idempotencyKey: 'cf-evt-1001',
    });
    const commit2 = await inventory.commitReservedStock({
      orderId: 'ord-idem-1',
      items: [{ bookId: 'book-idem', quantity: 2 }],
      idempotencyKey: 'cf-evt-1001',
    });

    expect(commit1.idempotentReplay).toBe(false);
    expect(commit2.idempotentReplay).toBe(true);

    const updatedBook = await repos.books.getById('book-idem');
    expect(updatedBook?.stock).toBe(3);
  });

  it('runs idempotent JSON-to-Firestore migration with rollback snapshot and relationship verification', async () => {
    const db = getTestFirestore();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'akath-mig-'));
    const snapshotPath = path.join(tmpDir, 'akath-auth-db.json');

    const snapshot = {
      version: 1,
      projectId: 'coral-cursor-8fx4d',
      firestoreDatabaseId: 'ai-studio-akathprakashan-d885a1fd-1951-4f15-bdee-2d07b6d9f5bb',
      updatedAt: '2026-12-06T00:00:00.000Z',
      users: [
        {
          id: 'usr-mig-1',
          name: 'Meera',
          email: 'MEERA.MIG@EXAMPLE.COM',
          role: 'reader',
          accountStatus: 'active',
          emailVerified: true,
          wishlistBookIds: [],
          personalReadingList: [],
          notificationPreferences: {
            newReleases: true,
            orderUpdates: true,
            vachankattaDigest: true,
            publishingAlerts: true,
          },
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
          passwordHash: 'hash',
          savedCart: [],
        },
      ],
      sessions: [],
      tokens: [],
      addresses: [
        {
          id: 'addr-mig-1',
          userId: 'usr-mig-1',
          label: 'Home',
          fullName: 'Meera',
          phone: '9876543210',
          addressLine1: 'MG Road',
          city: 'Nanded',
          district: 'Nanded',
          state: 'Maharashtra',
          postalCode: '431601',
          isDefault: true,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      authorApplications: [],
      reviews: [],
      orders: [],
      manuscripts: [],
      notifications: [
        {
          id: 'notif-mig-1',
          eventType: 'payment_success',
          channel: 'email',
          recipientMasked: 'm***@example.com',
          subject: 'Order Confirmed',
          payloadSummary: 'तुमची ऑर्डर निश्चित झाली आहे.',
          status: 'sent',
          retryCount: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    };
    fs.writeFileSync(snapshotPath, JSON.stringify(snapshot), 'utf-8');

    const report1 = await migrateJsonSnapshotToFirestore({ db, sourceFilePath: snapshotPath });
    expect(report1.status).toBe('completed');
    expect(report1.rollbackSnapshotPath).toBeTruthy();
    expect(fs.existsSync(report1.rollbackSnapshotPath!)).toBe(true);
    expect(report1.firestoreVerifiedCounts.users).toBeGreaterThanOrEqual(1);
    expect(report1.firestoreVerifiedCounts.addresses).toBeGreaterThanOrEqual(1);
    expect(report1.firestoreVerifiedCounts.notifications).toBeGreaterThanOrEqual(1);

    // Second run is idempotent (counts remain identical)
    const report2 = await migrateJsonSnapshotToFirestore({
      db,
      sourceFilePath: snapshotPath,
      skipRollbackFile: true,
    });
    expect(report2.firestoreVerifiedCounts.users).toBe(report1.firestoreVerifiedCounts.users);
    expect(report2.firestoreVerifiedCounts.addresses).toBe(report1.firestoreVerifiedCounts.addresses);
    expect(report2.firestoreVerifiedCounts.notifications).toBe(report1.firestoreVerifiedCounts.notifications);

    // Simulating restart: fresh repository & notification instances read persisted state
    const freshRepos = createFirestoreRepositories(db);
    const freshNotifications = new FirestoreNotificationsRepository(db);
    const persistedUser = await freshRepos.users.findByEmail('meera.mig@example.com');
    const persistedNotif = await freshNotifications.getById('notif-mig-1');
    expect(persistedUser?.id).toBe('usr-mig-1');
    expect(persistedNotif?.payloadSummary).toContain('ऑर्डर');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

