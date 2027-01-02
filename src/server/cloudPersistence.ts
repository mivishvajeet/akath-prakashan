import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  getAdminFirestore,
  getAdminFirestoreAccessStatus,
  getActivePersistenceEngine,
  verifyAdminFirestoreReadWrite,
} from './firestoreAdmin';
import {
  createFirestoreRepositories,
  stripUndefinedDeep,
  type FirestoreRepositories,
} from './firestoreRepositories';
import {
  FirestoreInventoryRepository,
  FirestoreNotificationsRepository,
  FirestorePaymentsRepository,
} from './firestoreCommerce';
import {
  BookRecord,
  EditorialArticle,
  ContactInquiry,
  NewsletterSubscriber,
  SavedAddress,
  AuthorApplicationRecord,
  BookReviewRecord,
  OrderRecord,
  ManuscriptSubmission,
  AuthorRecord,
  FirstPageExcerpt,
  ReadingList,
  PromotionRecord,
  AnalyticsEvent,
  SiteConfigRecord,
} from '../types/publishing';
import {
  InternalUserRecord,
  InternalSessionRecord,
  TokenRecord,
  usersStore,
  sessionsStore,
  tokensStore,
  addressesStore,
  authorApplicationsStore,
  reviewsStore,
  securityAuditStore,
  hashPassword,
  generateOpaqueToken,
} from './authStore';
import {
  promotionsStore,
  adminNotificationsStore,
  inventoryMovementsStore,
  mediaAssetsStore,
  backupSnapshotsStore,
  siteConfigStore,
  type CmsBackupSnapshot,
} from './cmsStore';
import {
  exportCashfreeDurableState,
  hydrateCashfreeDurableState,
  CashfreeOrderPaymentRecord,
} from './cashfreeService';
import {
  exportInventoryDurableState,
  hydrateInventoryDurableState,
  InventoryTransactionRecord,
  StockReservation,
} from './inventoryService';
import {
  exportNotificationsDurableState,
  hydrateNotificationsDurableState,
  NotificationOutboxRecord,
} from './notificationService';

// ============================================================================
// 1. BOOTSTRAPPED OWNER ADMIN CONFIGURATION
// ============================================================================

export const BOOTSTRAPPED_ADMIN_EMAIL = 'vishudhawle11111@gmail.com';

export function ensureBootstrappedOwnerAdmin(): InternalUserRecord {
  const normalized = BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const existing = usersStore.find((u) => u.email.toLowerCase() === normalized);
  if (existing) {
    existing.role = 'admin';
    existing.accountStatus = 'active';
    existing.emailVerified = true;
    return existing;
  }

  const nowIso = new Date().toISOString();
  const ownerAdmin: InternalUserRecord = {
    id: 'usr-owner-admin-vishvajeet',
    name: 'Vishvajeet Dhawale (Editorial Admin)',
    email: normalized,
    phone: '9270282932',
    city: 'नांदेड',
    bio: 'अकथ प्रकाशन संस्थापक व संपादकीय प्रशासक (Bootstrapped Owner Admin).',
    role: 'admin',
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
    createdAt: '2026-09-01T08:00:00.000Z',
    updatedAt: nowIso,
    passwordHash: hashPassword(generateOpaqueToken(24)),
    savedCart: [],
  };

  usersStore.unshift(ownerAdmin);
  return ownerAdmin;
}

// ============================================================================
// 2. PERSISTENT DATABASE SNAPSHOT & LIVE CLOUD FIRESTORE CONNECTIVITY PROBE
// ============================================================================

const DB_STORAGE_FILE = path.resolve(
  process.cwd(),
  process.env.AUTH_DB_STORAGE_FILE || '.aistudio/akath-auth-db.json'
);

export interface PersistentDatabaseSnapshot {
  version: number;
  projectId: string;
  firestoreDatabaseId: string;
  updatedAt: string;
  users: InternalUserRecord[];
  sessions: InternalSessionRecord[];
  tokens: TokenRecord[];
  addresses: SavedAddress[];
  authorApplications: AuthorApplicationRecord[];
  reviews: BookReviewRecord[];
  orders: OrderRecord[];
  manuscripts: ManuscriptSubmission[];
  books?: BookRecord[];
  articles?: EditorialArticle[];
  authors?: AuthorRecord[];
  excerpts?: FirstPageExcerpt[];
  readingLists?: ReadingList[];
  promotions?: PromotionRecord[];
  siteConfig?: SiteConfigRecord;
  inquiries?: ContactInquiry[];
  subscribers?: NewsletterSubscriber[];
  securityAuditLogs?: typeof securityAuditStore;
  adminNotifications?: typeof adminNotificationsStore;
  inventoryMovements?: typeof inventoryMovementsStore;
  mediaAssets?: typeof mediaAssetsStore;
  analyticsEvents?: AnalyticsEvent[];
  cmsBackups?: CmsBackupSnapshot[];
  cashfree?: {
    payments: CashfreeOrderPaymentRecord[];
    processedEvents: Array<[string, number]>;
  };
  inventory?: {
    transactions: InventoryTransactionRecord[];
    reservations: StockReservation[];
    seenIdempotencyKeys: string[];
  };
  notifications?: NotificationOutboxRecord[];
}

let persistenceVersion = 1;
let lastPersistedAt = new Date().toISOString();
let linkedOrdersStoreRef: OrderRecord[] | null = null;
let linkedManuscriptsStoreRef: ManuscriptSubmission[] | null = null;
let linkedBooksStoreRef: BookRecord[] | null = null;
let linkedArticlesStoreRef: EditorialArticle[] | null = null;
let linkedAuthorsStoreRef: AuthorRecord[] | null = null;
let linkedExcerptsStoreRef: FirstPageExcerpt[] | null = null;
let linkedReadingListsStoreRef: ReadingList[] | null = null;
let linkedInquiriesStoreRef: ContactInquiry[] | null = null;
let linkedSubscribersStoreRef: NewsletterSubscriber[] | null = null;
let linkedAnalyticsStoreRef: AnalyticsEvent[] | null = null;

export interface LiveFirestoreProbeResult {
  reachable: boolean;
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
  endpoint: string;
  error?: string;
}

let lastFirestoreProbe: LiveFirestoreProbeResult | null = null;
let lastFirestoreProbeTs = 0;
const FIRESTORE_PROBE_CACHE_MS = 15_000;

/**
 * Verifies REAL live connectivity to the provisioned Firebase Cloud Firestore
 * database via Firestore REST API. Both HTTP 200 (document exists) and HTTP 404
 * (database reachable, document not yet seeded) prove genuine network and
 * Firestore routing reachability; 403, 5xx, timeout, or network failure return
 * reachable: false.
 */
export async function probeLiveFirestoreConnectivity(
  forceRefresh = false
): Promise<LiveFirestoreProbeResult> {
  const now = Date.now();
  if (
    !forceRefresh &&
    lastFirestoreProbe &&
    now - lastFirestoreProbeTs < FIRESTORE_PROBE_CACHE_MS
  ) {
    return lastFirestoreProbe;
  }

  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/site_config/public`;

  const startedAt = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    const latencyMs = Date.now() - startedAt;
    const reachable = res.status === 200 || res.status === 404;
    lastFirestoreProbe = {
      reachable,
      httpStatus: res.status,
      latencyMs,
      checkedAt: new Date().toISOString(),
      endpoint: `projects/${projectId}/databases/${databaseId}/documents/site_config/public`,
      ...(reachable ? {} : { error: `Firestore returned HTTP ${res.status}` }),
    };
  } catch (err) {
    lastFirestoreProbe = {
      reachable: false,
      httpStatus: null,
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
      endpoint: `projects/${projectId}/databases/${databaseId}/documents/site_config/public`,
      error: err instanceof Error ? err.message : 'Firestore connectivity probe failed',
    };
  }

  lastFirestoreProbeTs = Date.now();
  return lastFirestoreProbe;
}

function mergeById<T extends { id: string }>(target: T[], incoming: T[]): void {
  if (!Array.isArray(incoming)) return;
  const existingMap = new Map<string, number>();
  target.forEach((item, idx) => {
    if (item && typeof item.id === 'string') {
      existingMap.set(item.id, idx);
    }
  });

  for (const item of incoming) {
    if (!item || typeof item.id !== 'string') continue;
    const existingIdx = existingMap.get(item.id);
    if (existingIdx !== undefined) {
      target[existingIdx] = { ...target[existingIdx], ...item };
    } else {
      target.push(item);
      existingMap.set(item.id, target.length - 1);
    }
  }
}

export function initDatabasePersistence(refs: {
  ordersStore: OrderRecord[];
  manuscriptsStore: ManuscriptSubmission[];
  booksStore?: BookRecord[];
  articlesStore?: EditorialArticle[];
  authorsStore?: AuthorRecord[];
  excerptsStore?: FirstPageExcerpt[];
  readingListsStore?: ReadingList[];
  inquiriesStore?: ContactInquiry[];
  subscribersStore?: NewsletterSubscriber[];
  analyticsStore?: AnalyticsEvent[];
}): void {
  linkedOrdersStoreRef = refs.ordersStore;
  linkedManuscriptsStoreRef = refs.manuscriptsStore;
  linkedBooksStoreRef = refs.booksStore || null;
  linkedArticlesStoreRef = refs.articlesStore || null;
  linkedAuthorsStoreRef = refs.authorsStore || null;
  linkedExcerptsStoreRef = refs.excerptsStore || null;
  linkedReadingListsStoreRef = refs.readingListsStore || null;
  linkedInquiriesStoreRef = refs.inquiriesStore || null;
  linkedSubscribersStoreRef = refs.subscribersStore || null;
  linkedAnalyticsStoreRef = refs.analyticsStore || null;

  ensureBootstrappedOwnerAdmin();

  try {
    if (fs.existsSync(DB_STORAGE_FILE)) {
      const raw = fs.readFileSync(DB_STORAGE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistentDatabaseSnapshot>;
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.version === 'number') {
          persistenceVersion = Math.max(persistenceVersion, parsed.version);
        }
        if (typeof parsed.updatedAt === 'string') {
          lastPersistedAt = parsed.updatedAt;
        }
        if (Array.isArray(parsed.users)) {
          for (const persistedUser of parsed.users) {
            if (!persistedUser || typeof persistedUser.email !== 'string') continue;
            const existingByEmail = usersStore.find(
              (u) => u.email.toLowerCase() === persistedUser.email.toLowerCase()
            );
            if (existingByEmail) {
              if (!existingByEmail.id.startsWith('usr-seed-')) {
                Object.assign(existingByEmail, persistedUser);
              }
            } else {
              usersStore.push(persistedUser);
            }
          }
        }
        if (Array.isArray(parsed.addresses)) {
          mergeById(addressesStore, parsed.addresses);
        }
        if (Array.isArray(parsed.authorApplications)) {
          mergeById(authorApplicationsStore, parsed.authorApplications);
        }
        if (Array.isArray(parsed.reviews)) {
          mergeById(reviewsStore, parsed.reviews);
        }
        if (Array.isArray(parsed.orders) && linkedOrdersStoreRef) {
          for (const ord of parsed.orders) {
            if (
              ord &&
              typeof ord.id === 'string' &&
              !ord.id.startsWith('ord-seed-') &&
              !linkedOrdersStoreRef.some((o) => o.id === ord.id)
            ) {
              linkedOrdersStoreRef.unshift(ord);
            }
          }
        }
        if (Array.isArray(parsed.manuscripts) && linkedManuscriptsStoreRef) {
          for (const ms of parsed.manuscripts) {
            if (
              ms &&
              typeof ms.id === 'string' &&
              !linkedManuscriptsStoreRef.some((m) => m.id === ms.id)
            ) {
              linkedManuscriptsStoreRef.unshift(ms);
            }
          }
        }
        if (Array.isArray(parsed.books) && linkedBooksStoreRef) {
          mergeById(linkedBooksStoreRef, parsed.books);
        }
        if (Array.isArray(parsed.articles) && linkedArticlesStoreRef) {
          mergeById(linkedArticlesStoreRef, parsed.articles);
        }
        if (Array.isArray(parsed.inquiries) && linkedInquiriesStoreRef) {
          mergeById(linkedInquiriesStoreRef, parsed.inquiries);
        }
        if (Array.isArray(parsed.subscribers) && linkedSubscribersStoreRef) {
          mergeById(linkedSubscribersStoreRef, parsed.subscribers);
        }
        if (parsed.cashfree) {
          hydrateCashfreeDurableState(parsed.cashfree);
        }
        if (parsed.inventory) {
          hydrateInventoryDurableState(parsed.inventory);
        }
        if (parsed.notifications) {
          hydrateNotificationsDurableState(parsed.notifications);
        }
      }
    }
  } catch {
    // Ignore corrupted or missing initial snapshot file
  }

  ensureBootstrappedOwnerAdmin();
}

function buildDatabaseSnapshot(): PersistentDatabaseSnapshot {
  persistenceVersion += 1;
  lastPersistedAt = new Date().toISOString();

  return {
    version: persistenceVersion,
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    updatedAt: lastPersistedAt,
    users: usersStore,
    // Keep revoked sessions and consumed tokens in the snapshot so Firestore
    // persists logouts and single-use token consumption across instances.
    sessions: sessionsStore.slice(0, 500),
    tokens: tokensStore.slice(0, 500),
    addresses: addressesStore,
    authorApplications: authorApplicationsStore,
    reviews: reviewsStore,
    orders: linkedOrdersStoreRef || [],
    manuscripts: linkedManuscriptsStoreRef || [],
    books: linkedBooksStoreRef || undefined,
    articles: linkedArticlesStoreRef || undefined,
    authors: linkedAuthorsStoreRef || undefined,
    excerpts: linkedExcerptsStoreRef || undefined,
    readingLists: linkedReadingListsStoreRef || undefined,
    promotions: promotionsStore,
    siteConfig: siteConfigStore.published,
    inquiries: linkedInquiriesStoreRef || undefined,
    subscribers: linkedSubscribersStoreRef || undefined,
    securityAuditLogs: securityAuditStore.slice(0, 500),
    adminNotifications: adminNotificationsStore.slice(0, 200),
    inventoryMovements: inventoryMovementsStore.slice(0, 500),
    mediaAssets: mediaAssetsStore,
    analyticsEvents: linkedAnalyticsStoreRef ? linkedAnalyticsStoreRef.slice(0, 500) : undefined,
    cmsBackups: backupSnapshotsStore.slice(0, 50),
    cashfree: exportCashfreeDurableState(),
    inventory: exportInventoryDurableState(),
    notifications: exportNotificationsDurableState(),
  };
}

function writeLocalRecoverySnapshot(snapshot: PersistentDatabaseSnapshot): void {
  // Only write local JSON snapshot outside ephemeral Vercel serverless runtimes
  // when Firestore is NOT the active engine (or recovery JSON is enabled).
  if (process.env.VERCEL) return;
  if (getAdminFirestore() && process.env.AUTH_DB_WRITE_RECOVERY_JSON === 'false') {
    return;
  }
  try {
    const dir = path.dirname(DB_STORAGE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    // Atomic write-then-rename prevents partial/corrupted snapshot files on crash
    const tmpFile = `${DB_STORAGE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
    fs.renameSync(tmpFile, DB_STORAGE_FILE);
  } catch {
    // Ignore read-only filesystem errors in ephemeral containers
  }
}

export function persistDatabaseState(): PersistentDatabaseSnapshot {
  const snapshot = buildDatabaseSnapshot();
  writeLocalRecoverySnapshot(snapshot);

  // On Vercel, the response middleware strictly awaits persistDatabaseStateAsync()
  // before finishing the HTTP response; avoid a competing detached background write.
  if (!process.env.VERCEL) {
    void syncSnapshotToFirestoreAsync(snapshot, false);
  }

  return snapshot;
}

export async function persistDatabaseStateAsync(): Promise<PersistentDatabaseSnapshot> {
  const snapshot = buildDatabaseSnapshot();
  writeLocalRecoverySnapshot(snapshot);
  if (getAdminFirestore()) {
    await syncSnapshotToFirestoreAsync(snapshot, true);
  }
  return snapshot;
}

/**
 * Targeted write for auth mutations (/api/auth/*) so login/logout/signup only
 * touch auth collections instead of rewriting all 26 storefront collections.
 */
export async function persistAuthCollectionsAsync(): Promise<void> {
  const db = getAdminFirestore();
  if (!db) {
    throw new Error('Server-side Firestore is not configured.');
  }

  const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
  const authGroups: Array<{ name: string; items: Array<{ id: string }> }> = [
    { name: 'users', items: usersStore },
    { name: 'auth_sessions', items: sessionsStore.slice(0, 500) },
    { name: 'auth_tokens', items: tokensStore.slice(0, 500) },
    { name: 'security_audit_logs', items: securityAuditStore.slice(0, 100) },
  ];

  for (const group of authGroups) {
    for (const item of group.items) {
      if (item && typeof item.id === 'string' && item.id.trim()) {
        ops.push({
          col: group.name,
          id: item.id.trim(),
          data: stripUndefinedDeep(item as unknown as Record<string, unknown>),
        });
      }
    }
  }

  const run = firestoreSyncChain.then(
    () => commitOpsToFirestoreAsync(db, ops),
    () => commitOpsToFirestoreAsync(db, ops)
  );
  firestoreSyncChain = run.catch(() => {});
  await run;
}

export interface PersistedPhoneOtpChallenge {
  phone: string;
  otpHash: string;
  salt: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  hourlyCount: number;
  hourlyResetAt: number;
}

export async function getPhoneOtpChallengeFromFirestoreAsync(
  phone: string
): Promise<PersistedPhoneOtpChallenge | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  const snap = await db.collection('phone_otp_challenges').doc(phone).get();
  if (!snap.exists) return null;
  return snap.data() as PersistedPhoneOtpChallenge;
}

export async function savePhoneOtpChallengeToFirestoreAsync(
  challenge: PersistedPhoneOtpChallenge
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db
    .collection('phone_otp_challenges')
    .doc(challenge.phone)
    .set(stripUndefinedDeep(challenge as unknown as Record<string, unknown>));
  return true;
}

export async function deletePhoneOtpChallengeFromFirestoreAsync(
  phone: string
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db.collection('phone_otp_challenges').doc(phone).delete();
  return true;
}

export async function consumePhoneOtpAttemptInFirestoreAsync(
  phone: string,
  maxAttempts: number
): Promise<{
  status: 'ok' | 'not_found' | 'expired' | 'max_attempts';
  challenge?: PersistedPhoneOtpChallenge;
}> {
  const db = getAdminFirestore();
  if (!db) return { status: 'not_found' };
  const docRef = db.collection('phone_otp_challenges').doc(phone);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return { status: 'not_found' };
    const challenge = snap.data() as PersistedPhoneOtpChallenge;
    if (Date.now() > challenge.expiresAt) {
      tx.delete(docRef);
      return { status: 'expired' };
    }
    if (challenge.attempts >= maxAttempts) {
      tx.delete(docRef);
      return { status: 'max_attempts' };
    }
    const updated: PersistedPhoneOtpChallenge = {
      ...challenge,
      attempts: challenge.attempts + 1,
    };
    tx.set(docRef, stripUndefinedDeep(updated as unknown as Record<string, unknown>));
    return { status: 'ok', challenge: updated };
  });
}

export async function deleteFirestoreDocumentAsync(
  collectionName: 'addresses' | 'reviews',
  docId: string
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db.collection(collectionName).doc(docId).delete();
  return true;
}

function hashRateLimitDocId(scope: string, key: string): string {
  return crypto
    .createHash('sha256')
    .update(`${scope}:${key}`)
    .digest('hex')
    .slice(0, 48);
}

/**
 * Atomic Firestore-backed rate limiter for serverless auth endpoints.
 * Document IDs are SHA-256 hashes so no raw IP addresses or emails appear in keys.
 * Returns null when Admin Firestore is unavailable so callers fall back to memory.
 */
export async function checkDistributedRateLimitAsync(
  ip: string,
  bucket: string,
  maxRequests: number,
  windowMs: number
): Promise<boolean | null> {
  const db = getAdminFirestore();
  if (!db) return null;

  const docRef = db
    .collection('auth_rate_limits')
    .doc(hashRateLimitDocId('rl', `${bucket}:${ip}`));
  const now = Date.now();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists
      ? (snap.data() as { count?: number; resetAt?: number })
      : null;

    if (!data || !data.resetAt || now > data.resetAt) {
      tx.set(docRef, {
        scope: 'rate_limit',
        bucket,
        count: 1,
        resetAt: now + windowMs,
        expiresAt: now + windowMs + 60_000,
      });
      return true;
    }

    const currentCount = Number(data.count || 0);
    if (currentCount >= maxRequests) {
      return false;
    }

    tx.update(docRef, { count: currentCount + 1 });
    return true;
  });
}

export async function isLoginThrottledDistributedAsync(
  key: string,
  windowMs: number
): Promise<boolean | null> {
  const db = getAdminFirestore();
  if (!db) return null;

  const docRef = db
    .collection('auth_rate_limits')
    .doc(hashRateLimitDocId('login', key));
  const snap = await docRef.get();
  if (!snap.exists) return false;

  const data = snap.data() as {
    lockedUntil?: number;
    firstFailureAt?: number;
  };
  const now = Date.now();
  if (data.lockedUntil && data.lockedUntil > now) return true;
  if (data.firstFailureAt && now - data.firstFailureAt > windowMs) {
    await docRef.delete().catch(() => {});
    return false;
  }
  return false;
}

export async function recordLoginFailureDistributedAsync(
  key: string,
  maxFailures: number,
  windowMs: number
): Promise<boolean | null> {
  const db = getAdminFirestore();
  if (!db) return null;

  const docRef = db
    .collection('auth_rate_limits')
    .doc(hashRateLimitDocId('login', key));
  const now = Date.now();

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists
      ? (snap.data() as {
          failures?: number;
          firstFailureAt?: number;
          lockedUntil?: number;
        })
      : null;

    if (!data || !data.firstFailureAt || now - data.firstFailureAt > windowMs) {
      tx.set(docRef, {
        scope: 'login_throttle',
        failures: 1,
        firstFailureAt: now,
        lockedUntil: 0,
        expiresAt: now + windowMs + 60_000,
      });
      return false;
    }

    const failures = Number(data.failures || 0) + 1;
    const lockedUntil = failures >= maxFailures ? now + windowMs : 0;
    tx.update(docRef, {
      failures,
      lockedUntil,
      expiresAt: (lockedUntil || data.firstFailureAt + windowMs) + 60_000,
    });
    return lockedUntil > 0;
  });
}

export async function clearLoginFailuresDistributedAsync(
  key: string
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db
    .collection('auth_rate_limits')
    .doc(hashRateLimitDocId('login', key))
    .delete();
  return true;
}

async function commitOpsToFirestoreAsync(
  db: NonNullable<ReturnType<typeof getAdminFirestore>>,
  ops: Array<{ col: string; id: string; data: Record<string, unknown> }>
): Promise<void> {
  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + CHUNK)) {
      batch.set(db.collection(op.col).doc(op.id), op.data, { merge: true });
    }
    await batch.commit();
  }
}

export interface ServerFirestoreLayer {
  repos: FirestoreRepositories;
  payments: FirestorePaymentsRepository;
  inventory: FirestoreInventoryRepository;
  notifications: FirestoreNotificationsRepository;
}

export function getServerFirestoreLayer(): ServerFirestoreLayer | null {
  const db = getAdminFirestore();
  if (!db) return null;
  return {
    repos: createFirestoreRepositories(db),
    payments: new FirestorePaymentsRepository(db),
    inventory: new FirestoreInventoryRepository(db),
    notifications: new FirestoreNotificationsRepository(db),
  };
}

let firestoreSyncChain: Promise<void> = Promise.resolve();

async function commitSnapshotToFirestoreAsync(
  snapshot: PersistentDatabaseSnapshot
): Promise<void> {
  const db = getAdminFirestore();
  if (!db) {
    throw new Error('Server-side Firestore is not configured.');
  }

  const collections: Array<{ name: string; items: Array<{ id: string }> }> = [
    { name: 'users', items: snapshot.users },
    { name: 'auth_sessions', items: snapshot.sessions },
    { name: 'auth_tokens', items: snapshot.tokens },
    { name: 'addresses', items: snapshot.addresses },
    { name: 'author_applications', items: snapshot.authorApplications },
    { name: 'reviews', items: snapshot.reviews },
    { name: 'orders', items: snapshot.orders },
    { name: 'manuscripts', items: snapshot.manuscripts },
    ...(snapshot.books ? [{ name: 'books', items: snapshot.books }] : []),
    ...(snapshot.articles ? [{ name: 'articles', items: snapshot.articles }] : []),
    ...(snapshot.authors ? [{ name: 'cms_authors', items: snapshot.authors }] : []),
    ...(snapshot.excerpts ? [{ name: 'cms_excerpts', items: snapshot.excerpts }] : []),
    ...(snapshot.readingLists ? [{ name: 'cms_reading_lists', items: snapshot.readingLists }] : []),
    ...(snapshot.promotions ? [{ name: 'cms_promotions', items: snapshot.promotions }] : []),
    ...(snapshot.inquiries ? [{ name: 'inquiries', items: snapshot.inquiries }] : []),
    ...(snapshot.subscribers ? [{ name: 'newsletter', items: snapshot.subscribers }] : []),
    ...(snapshot.securityAuditLogs ? [{ name: 'security_audit_logs', items: snapshot.securityAuditLogs }] : []),
    ...(snapshot.adminNotifications ? [{ name: 'admin_notifications', items: snapshot.adminNotifications }] : []),
    ...(snapshot.inventoryMovements ? [{ name: 'inventory_movements', items: snapshot.inventoryMovements }] : []),
    ...(snapshot.mediaAssets ? [{ name: 'media_assets', items: snapshot.mediaAssets }] : []),
    ...(snapshot.analyticsEvents ? [{ name: 'analytics_events', items: snapshot.analyticsEvents }] : []),
    ...(snapshot.cmsBackups
      ? [
          {
            name: 'cms_backups',
            items: snapshot.cmsBackups.map((b) => ({ ...b, id: b.snapshotId })),
          },
        ]
      : []),
    ...(snapshot.notifications ? [{ name: 'notifications', items: snapshot.notifications }] : []),
  ];

  const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
  for (const group of collections) {
    for (const item of group.items) {
      if (item && typeof item.id === 'string' && item.id.trim()) {
        ops.push({
          col: group.name,
          id: item.id.trim(),
          data: stripUndefinedDeep(item as unknown as Record<string, unknown>),
        });
      }
    }
  }
  if (snapshot.siteConfig) {
    ops.push({
      col: 'site_config',
      id: 'public',
      data: stripUndefinedDeep(snapshot.siteConfig as unknown as Record<string, unknown>),
    });
  }
  if (snapshot.cashfree?.payments) {
    for (const p of snapshot.cashfree.payments) {
      if (p && typeof p.orderId === 'string' && p.orderId.trim()) {
        ops.push({
          col: 'cashfree_payments',
          id: p.orderId.trim(),
          data: stripUndefinedDeep(p as unknown as Record<string, unknown>),
        });
      }
    }
  }
  if (snapshot.inventory?.transactions) {
    for (const tx of snapshot.inventory.transactions) {
      if (tx && typeof tx.id === 'string' && tx.id.trim()) {
        ops.push({
          col: 'inventory_transactions',
          id: tx.id.trim(),
          data: stripUndefinedDeep(tx as unknown as Record<string, unknown>),
        });
      }
    }
  }

  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + CHUNK)) {
      batch.set(db.collection(op.col).doc(op.id), op.data, { merge: true });
    }
    await batch.commit();
  }
}

function syncSnapshotToFirestoreAsync(
  snapshot: PersistentDatabaseSnapshot,
  throwOnError = false
): Promise<void> {
  if (!getAdminFirestore()) {
    return throwOnError
      ? Promise.reject(new Error('Server-side Firestore is not configured.'))
      : Promise.resolve();
  }

  // Serialize writes without swallowing errors from callers expecting strict durability.
  const run = firestoreSyncChain.then(
    () => commitSnapshotToFirestoreAsync(snapshot),
    () => commitSnapshotToFirestoreAsync(snapshot)
  );
  firestoreSyncChain = run.catch(() => {});
  return throwOnError ? run : run.catch(() => {});
}

/**
 * Refreshes user, session, and single-use token stores from Firestore so warm
 * serverless instances observe sign-ups, revocations, and password resets made
 * on other instances.
 */
export async function refreshAuthStoresFromFirestoreAsync(): Promise<boolean> {
  const layer = getServerFirestoreLayer();
  if (!layer) return false;

  const [users, sessions, tokens] = await Promise.all([
    layer.repos.users.listAll(),
    layer.repos.sessions.listAll(),
    layer.repos.tokens.listAll(),
  ]);

  if (users.length > 0) mergeById(usersStore, users);
  if (sessions.length > 0) mergeById(sessionsStore, sessions);
  if (tokens.length > 0) mergeById(tokensStore, tokens);
  ensureBootstrappedOwnerAdmin();
  return true;
}

/**
 * Refreshes orders, books stock, and Cashfree payment records from Firestore so
 * warm serverless instances observe orders/payments created on other instances.
 */
export async function refreshCommerceStoresFromFirestoreAsync(): Promise<boolean> {
  const layer = getServerFirestoreLayer();
  if (!layer) return false;

  const [orders, books, paymentsSnap] = await Promise.all([
    layer.repos.orders.listAll(),
    layer.repos.books.listAll(),
    layer.repos.db.collection('cashfree_payments').limit(1000).get(),
  ]);

  if (orders.length > 0 && linkedOrdersStoreRef) {
    mergeById(linkedOrdersStoreRef, orders);
  }
  if (books.length > 0 && linkedBooksStoreRef) {
    mergeById(linkedBooksStoreRef, books);
  }
  if (!paymentsSnap.empty) {
    hydrateCashfreeDurableState({
      payments: paymentsSnap.docs.map((d) => d.data() as CashfreeOrderPaymentRecord),
    });
  }
  return true;
}

/**
 * Atomically claims a Cashfree webhook event key in Firestore across serverless
 * instances using create() (fails with ALREADY_EXISTS on duplicate replays).
 * Returns null when Admin Firestore is unavailable (caller uses in-memory check).
 */
export async function claimCashfreeWebhookEventAsync(
  eventKey: string,
  ttlMs = 24 * 60 * 60 * 1000
): Promise<boolean | null> {
  const db = getAdminFirestore();
  if (!db) return null;

  const safeId = hashRateLimitDocId('cf_webhook', eventKey);
  const now = Date.now();
  try {
    await db.collection('webhook_replay_events').doc(safeId).create({
      eventKey: safeId,
      receivedAt: now,
      expiresAt: now + ttlMs,
    });
    return true;
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 6 || code === 'already-exists' || /already exists/i.test(msg)) {
      return false;
    }
    throw err;
  }
}

export async function releaseCashfreeWebhookEventAsync(
  eventKey: string
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  const safeId = hashRateLimitDocId('cf_webhook', eventKey);
  await db.collection('webhook_replay_events').doc(safeId).delete();
  return true;
}

/**
 * Hydrates in-memory stores from Firestore on server startup when Admin
 * Firestore credentials or FIRESTORE_EMULATOR_HOST are available.
 */
export async function hydrateStoresFromFirestoreAsync(): Promise<{
  hydrated: boolean;
  collectionsLoaded: number;
}> {
  const layer = getServerFirestoreLayer();
  if (!layer) {
    return { hydrated: false, collectionsLoaded: 0 };
  }

  const probe = await verifyAdminFirestoreReadWrite();
  if (!probe.capable) {
    return { hydrated: false, collectionsLoaded: 0 };
  }

  const [
    users,
    sessions,
    tokens,
    addresses,
    authorApps,
    reviews,
    orders,
    manuscripts,
    books,
    articles,
    authors,
    excerpts,
    readingLists,
    promotions,
    inquiries,
    subscribers,
    auditLogs,
    adminNotifs,
    invMovements,
    mediaAssets,
    analyticsEvents,
    cmsBackups,
    siteConfig,
    notifications,
    paymentsSnap,
    invTxSnap,
  ] = await Promise.all([
    layer.repos.users.listAll(),
    layer.repos.sessions.listAll(),
    layer.repos.tokens.listAll(),
    layer.repos.addresses.listAll(),
    layer.repos.authorApplications.listAll(),
    layer.repos.reviews.listAll(),
    layer.repos.orders.listAll(),
    layer.repos.manuscripts.listAll(),
    layer.repos.books.listAll(),
    layer.repos.articles.listAll(),
    layer.repos.authors.listAll(),
    layer.repos.excerpts.listAll(),
    layer.repos.readingLists.listAll(),
    layer.repos.promotions.listAll(),
    layer.repos.inquiries.listAll(),
    layer.repos.subscribers.listAll(),
    layer.repos.securityAuditLogs.listAll(),
    layer.repos.adminNotifications.listAll(),
    layer.repos.inventoryMovements.listAll(),
    layer.repos.mediaAssets.listAll(),
    layer.repos.analyticsEvents.listAll(),
    layer.repos.cmsBackups.listAll(),
    layer.repos.siteConfig.getPublicConfig(),
    layer.repos.db.collection('notifications').limit(1000).get(),
    layer.repos.db.collection('cashfree_payments').limit(1000).get(),
    layer.repos.db.collection('inventory_transactions').limit(1000).get(),
  ]);

  if (users.length > 0) mergeById(usersStore, users);
  if (sessions.length > 0) mergeById(sessionsStore, sessions);
  if (tokens.length > 0) mergeById(tokensStore, tokens);
  if (addresses.length > 0) mergeById(addressesStore, addresses);
  if (authorApps.length > 0) mergeById(authorApplicationsStore, authorApps);
  if (reviews.length > 0) mergeById(reviewsStore, reviews);
  if (orders.length > 0 && linkedOrdersStoreRef) mergeById(linkedOrdersStoreRef, orders);
  if (manuscripts.length > 0 && linkedManuscriptsStoreRef) mergeById(linkedManuscriptsStoreRef, manuscripts);
  if (books.length > 0 && linkedBooksStoreRef) mergeById(linkedBooksStoreRef, books);
  if (articles.length > 0 && linkedArticlesStoreRef) mergeById(linkedArticlesStoreRef, articles);
  if (authors.length > 0 && linkedAuthorsStoreRef) mergeById(linkedAuthorsStoreRef, authors);
  if (excerpts.length > 0 && linkedExcerptsStoreRef) mergeById(linkedExcerptsStoreRef, excerpts);
  if (readingLists.length > 0 && linkedReadingListsStoreRef) mergeById(linkedReadingListsStoreRef, readingLists);
  if (promotions.length > 0) mergeById(promotionsStore, promotions);
  if (inquiries.length > 0 && linkedInquiriesStoreRef) mergeById(linkedInquiriesStoreRef, inquiries);
  if (subscribers.length > 0 && linkedSubscribersStoreRef) mergeById(linkedSubscribersStoreRef, subscribers);
  if (auditLogs.length > 0) mergeById(securityAuditStore, auditLogs);
  if (adminNotifs.length > 0) mergeById(adminNotificationsStore, adminNotifs);
  if (invMovements.length > 0) mergeById(inventoryMovementsStore, invMovements);
  if (mediaAssets.length > 0) mergeById(mediaAssetsStore, mediaAssets);
  if (analyticsEvents.length > 0 && linkedAnalyticsStoreRef) mergeById(linkedAnalyticsStoreRef, analyticsEvents);
  if (cmsBackups.length > 0) {
    for (const b of cmsBackups) {
      if (!backupSnapshotsStore.some((existing) => existing.snapshotId === b.snapshotId)) {
        backupSnapshotsStore.push(b);
      }
    }
  }
  if (siteConfig) siteConfigStore.published = siteConfig;

  if (!notifications.empty) {
    hydrateNotificationsDurableState(
      notifications.docs.map((d) => d.data() as NotificationOutboxRecord)
    );
  }
  if (!paymentsSnap.empty) {
    hydrateCashfreeDurableState({
      payments: paymentsSnap.docs.map((d) => d.data() as CashfreeOrderPaymentRecord),
    });
  }
  if (!invTxSnap.empty) {
    hydrateInventoryDurableState({
      transactions: invTxSnap.docs.map((d) => d.data() as InventoryTransactionRecord),
    });
  }

  ensureBootstrappedOwnerAdmin();
  return { hydrated: true, collectionsLoaded: 26 };
}

function buildStatusSummaryPayload(probe: LiveFirestoreProbeResult | null) {
  const cfState = exportCashfreeDurableState();
  const invState = exportInventoryDurableState();
  const notifState = exportNotificationsDurableState();
  const adminStatus = getAdminFirestoreAccessStatus();
  const engine = getActivePersistenceEngine();
  const serverFirestoreActive = engine === 'firebase-firestore';

  return {
    connected: serverFirestoreActive,
    engine,
    persistenceMode: serverFirestoreActive
      ? 'server-admin-firestore'
      : 'local-json-snapshot-with-client-firestore-sync',
    firebaseAuth: {
      configured: Boolean(firebaseConfig.apiKey && firebaseConfig.projectId),
      adminIdTokenVerifierReady: adminStatus.authReady,
      authDomain: firebaseConfig.authDomain,
    },
    firestoreConnectivity: {
      reachable: probe ? probe.reachable : false,
      httpStatus: probe ? probe.httpStatus : null,
      latencyMs: probe ? probe.latencyMs : null,
      checkedAt: probe ? probe.checkedAt : null,
      endpoint: probe ? probe.endpoint : null,
      error: probe?.error || null,
    },
    adminSdk: {
      initialized: adminStatus.adminAppInitialized,
      authReady: adminStatus.authReady,
      firestoreReady: adminStatus.firestoreReady,
      credentialSource: adminStatus.credentialSource,
      emulatorHost: adminStatus.emulatorHost,
      error: adminStatus.lastReadWriteError,
      setupRequirement: adminStatus.setupRequirement,
    },
    serverReadWrite: {
      capable: adminStatus.serverReadWriteCapable,
      mode: serverFirestoreActive ? 'firestore-admin-sdk' : 'local-json-file',
      lastCheckedAt: adminStatus.lastReadWriteCheckAt,
      error: adminStatus.lastReadWriteError,
    },
    // Backward-compatible flat fields reflecting true state (never faked)
    firestoreReachable: probe ? probe.reachable : false,
    firestoreLatencyMs: probe ? probe.latencyMs : null,
    probeHttpStatus: probe ? probe.httpStatus : null,
    lastProbeAt: probe ? probe.checkedAt : null,
    probeError: probe?.error || null,
    adminSdkStatus: adminStatus.firestoreReady
      ? adminStatus.serverReadWriteCapable
        ? `firestore-admin-active (${adminStatus.credentialSource})`
        : `firestore-admin-unverified (${adminStatus.lastReadWriteError || 'read/write failed'})`
      : 'id-token-verifier-only (no server firestore credentials)',
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    authDomain: firebaseConfig.authDomain,
    bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    version: persistenceVersion,
    lastPersistedAt,
    counts: {
      users: usersStore.length,
      activeSessions: sessionsStore.filter((s) => !s.revokedAt).length,
      addresses: addressesStore.length,
      orders: linkedOrdersStoreRef ? linkedOrdersStoreRef.length : 0,
      manuscripts: linkedManuscriptsStoreRef ? linkedManuscriptsStoreRef.length : 0,
      authorApplications: authorApplicationsStore.length,
      reviews: reviewsStore.length,
      books: linkedBooksStoreRef ? linkedBooksStoreRef.length : 0,
      articles: linkedArticlesStoreRef ? linkedArticlesStoreRef.length : 0,
      payments: cfState.payments.length,
      inventoryTransactions: invState.transactions.length,
      notificationsOutbox: notifState.length,
    },
  };
}

export function getDatabaseStatusSummary() {
  return buildStatusSummaryPayload(lastFirestoreProbe);
}

export async function getDatabaseStatusSummaryAsync(forceRefresh = false) {
  const [probe] = await Promise.all([
    probeLiveFirestoreConnectivity(forceRefresh),
    getAdminFirestore() || forceRefresh
      ? verifyAdminFirestoreReadWrite()
      : Promise.resolve(null),
  ]);
  return buildStatusSummaryPayload(probe);
}

// ============================================================================
// 3. CRYPTOGRAPHIC FIREBASE ID TOKEN VERIFICATION (IAM-FREE, WORKS ON ALL PROJECTS)
// ============================================================================

export interface VerifiedGoogleIdentity {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  phoneNumber?: string;
  signInProvider?: string;
  providerIds?: string[];
}

/**
 * Initializes firebase-admin strictly with projectId ONLY for local cryptographic
 * RS256 public-key ID token verification via verifyIdToken(token).
 * Requires ZERO IAM permissions and works on both Starter Tier and User-Owned projects.
 * Never calls IAM-dependent Admin APIs (getFirestore, getUser, verifyIdToken(token, true)).
 */
function getIamFreeAdminAuth() {
  const adminApp = getAdminApps().some((a) => a.name === '[DEFAULT]')
    ? getAdminApp()
    : initializeAdminApp({ projectId: firebaseConfig.projectId });
  return getAdminAuth(adminApp);
}

export async function verifyFirebaseGoogleIdentity(params: {
  idToken?: string;
  uid?: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
}): Promise<VerifiedGoogleIdentity | null> {
  const rawToken = typeof params.idToken === 'string' ? params.idToken.trim() : '';

  // 1. Primary: Local cryptographic RS256 public-key verification via firebase-admin verifyIdToken(token)
  //    Zero IAM required; verifies signature, issuer, audience, and expiration against Google public keys.
  if (rawToken && firebaseConfig.projectId) {
    try {
      const decoded = await getIamFreeAdminAuth().verifyIdToken(rawToken);
      if (decoded && decoded.uid) {
        const phone10 =
          typeof decoded.phone_number === 'string'
            ? decoded.phone_number.replace(/\D/g, '').slice(-10)
            : undefined;
        const firebaseClaim = decoded.firebase as
          | { sign_in_provider?: unknown }
          | undefined;
        const signInProvider =
          typeof firebaseClaim?.sign_in_provider === 'string'
            ? firebaseClaim.sign_in_provider
            : undefined;
        const resolvedEmail = (
          decoded.email ||
          (phone10 ? `phone.${phone10}@users.akathpublication.in` : '')
        )
          .trim()
          .toLowerCase();
        if (resolvedEmail) {
          return {
            uid: decoded.uid,
            email: resolvedEmail,
            name: String(
              decoded.name ||
                params.name ||
                (phone10 ? `Reader ${phone10.slice(-4)}` : resolvedEmail.split('@')[0])
            ).trim(),
            emailVerified: Boolean(decoded.email_verified),
            ...(phone10 ? { phoneNumber: phone10 } : {}),
            ...(signInProvider ? { signInProvider } : {}),
          };
        }
      }
    } catch (err) {
      const code = (err as { code?: unknown })?.code;
      // Do NOT fall back to accounts:lookup on definitive token rejection errors.
      // Only fall back on transient network/cert-fetch failures.
      if (
        typeof code === 'string' &&
        (code === 'auth/argument-error' ||
          code === 'auth/id-token-expired' ||
          code === 'auth/id-token-revoked' ||
          code === 'auth/invalid-id-token' ||
          code === 'auth/user-disabled')
      ) {
        return null;
      }
      // Fall through to Identity Toolkit lookup on cert/network errors
    }
  }

  // 2. Secondary: Verify via Firebase Identity Toolkit accounts:lookup using the project's API key
  if (rawToken && firebaseConfig.apiKey) {
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
          firebaseConfig.apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: rawToken }),
          signal: AbortSignal.timeout(4000),
        }
      );
      if (lookupRes.ok) {
        const data = (await lookupRes.json()) as {
          users?: Array<{
            localId?: string;
            email?: string;
            displayName?: string;
            emailVerified?: boolean;
            phoneNumber?: string;
            providerUserInfo?: Array<{ providerId?: string }>;
          }>;
        };
        const firstUser = data.users?.[0];
        if (firstUser && firstUser.localId) {
          const phone10 = firstUser.phoneNumber
            ? firstUser.phoneNumber.replace(/\D/g, '').slice(-10)
            : undefined;
          const providerIds = Array.isArray(firstUser.providerUserInfo)
            ? firstUser.providerUserInfo
                .map((p) => p.providerId)
                .filter((p): p is string => typeof p === 'string' && p.length > 0)
            : [];
          const resolvedEmail = (
            firstUser.email ||
            (phone10 ? `phone.${phone10}@users.akathpublication.in` : '')
          )
            .trim()
            .toLowerCase();
          if (resolvedEmail) {
            return {
              uid: firstUser.localId,
              email: resolvedEmail,
              name: (
                firstUser.displayName ||
                params.name ||
                resolvedEmail.split('@')[0]
              ).trim(),
              emailVerified: Boolean(firstUser.emailVerified),
              ...(phone10 ? { phoneNumber: phone10 } : {}),
              ...(providerIds.length > 0 ? { providerIds } : {}),
            };
          }
        }
      }
    } catch {
      // Strictly fail closed when remote lookup is unavailable
    }
  }

  return null;
}

// ============================================================================
// 4. MERGE CLOUD FIRESTORE BUNDLE INTO SERVER STORES
// ============================================================================

export function mergeCloudBundleIntoServer(
  user: InternalUserRecord,
  bundle: {
    profile?: Record<string, unknown> | null;
    addresses?: Array<Record<string, unknown>>;
    orders?: Array<Record<string, unknown>>;
  }
): {
  syncedAddresses: number;
  syncedOrders: number;
} {
  let syncedAddresses = 0;
  let syncedOrders = 0;

  if (bundle.profile && typeof bundle.profile === 'object') {
    const p = bundle.profile;
    if (typeof p.name === 'string' && p.name.trim().length >= 2) {
      user.name = p.name.trim().slice(0, 120);
    }
    if (typeof p.phone === 'string' && /^[6-9][0-9]{9}$/.test(p.phone.trim())) {
      const candidatePhone = p.phone.trim();
      const conflict = usersStore.some(
        (u) =>
          u.id !== user.id &&
          (u.phone || '').replace(/\D/g, '').slice(-10) === candidatePhone
      );
      if (!conflict && !user.phoneVerified && user.phone !== candidatePhone) {
        user.phone = candidatePhone;
        user.phoneVerified = false;
      }
    }
    if (typeof p.city === 'string' && p.city.trim()) {
      user.city = p.city.trim().slice(0, 80);
    }
    if (typeof p.bio === 'string' && p.bio.trim()) {
      user.bio = p.bio.trim().slice(0, 1000);
    }
    if (Array.isArray(p.wishlistBookIds)) {
      const mergedWish = new Set<string>(user.wishlistBookIds);
      for (const bid of p.wishlistBookIds) {
        if (typeof bid === 'string' && bid.length <= 128) {
          mergedWish.add(bid);
        }
      }
      user.wishlistBookIds = Array.from(mergedWish).slice(0, 50);
    }
  }

  if (Array.isArray(bundle.addresses)) {
    for (const rawAddr of bundle.addresses.slice(0, 50)) {
      if (!rawAddr || typeof rawAddr.id !== 'string') continue;
      const cleanPhone = String(rawAddr.phone || '').replace(/\D/g, '').slice(-10);
      const cleanPin = String(rawAddr.postalCode || '').trim();
      if (!/^[6-9][0-9]{9}$/.test(cleanPhone) || !/^[1-9][0-9]{5}$/.test(cleanPin)) {
        continue;
      }
      const exists = addressesStore.some((a) => a.id === rawAddr.id);
      if (!exists && typeof rawAddr.addressLine1 === 'string' && rawAddr.addressLine1.trim().length >= 3) {
        addressesStore.push({
          id: String(rawAddr.id).slice(0, 128),
          userId: user.id,
          label: String(rawAddr.label || 'Home').slice(0, 80),
          fullName: String(rawAddr.fullName || user.name).slice(0, 120),
          phone: cleanPhone,
          addressLine1: String(rawAddr.addressLine1).slice(0, 240),
          city: String(rawAddr.city || 'Pune').slice(0, 80),
          district: String(rawAddr.district || rawAddr.city || 'Pune').slice(0, 80),
          state: String(rawAddr.state || 'Maharashtra').slice(0, 80),
          postalCode: cleanPin,
          isDefault: Boolean(rawAddr.isDefault),
          createdAt: String(rawAddr.createdAt || new Date().toISOString()),
          updatedAt: String(rawAddr.updatedAt || new Date().toISOString()),
        });
        syncedAddresses += 1;
      }
    }
  }

  if (Array.isArray(bundle.orders)) {
    syncedOrders = bundle.orders.length;
  }

  persistDatabaseState();
  return { syncedAddresses, syncedOrders };
}
