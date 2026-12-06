import type { Firestore, Query } from 'firebase-admin/firestore';
import type {
  AdminNotificationRecord,
  AnalyticsEvent,
  AuthorApplicationRecord,
  AuthorRecord,
  BookRecord,
  BookReviewRecord,
  ContactInquiry,
  EditorialArticle,
  FirstPageExcerpt,
  InventoryMovementRecord,
  ManuscriptSubmission,
  MediaAssetRecord,
  NewsletterSubscriber,
  OrderRecord,
  PromotionRecord,
  ReadingList,
  SavedAddress,
  SecurityAuditEvent,
  SiteConfigRecord,
} from '../types/publishing';
import type { CmsBackupSnapshot } from './cmsStore';
import type {
  InternalSessionRecord,
  InternalUserRecord,
  TokenRecord,
} from './authStore';

export class RepositoryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RepositoryValidationError';
  }
}

export class RepositoryForbiddenError extends Error {
  constructor(message = 'Forbidden: you do not own this resource') {
    super(message);
    this.name = 'RepositoryForbiddenError';
  }
}

export class RepositoryNotFoundError extends Error {
  constructor(message = 'Resource not found') {
    super(message);
    this.name = 'RepositoryNotFoundError';
  }
}

export interface PaginationOptions {
  limit?: number;
  cursorId?: string;
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursorId: string | null;
  totalReturned: number;
}

export interface ActorContext {
  userId: string;
  isAdmin?: boolean;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

export function assertValidDocumentId(id: string, label = 'id'): string {
  if (typeof id !== 'string' || !VALID_DOC_ID_RE.test(id.trim())) {
    throw new RepositoryValidationError(`Invalid ${label}: "${String(id)}"`);
  }
  return id.trim();
}

/**
 * Strips `undefined` values recursively because Firestore rejects `undefined`
 * property values unless `ignoreUndefinedProperties` is enabled.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export class BaseFirestoreRepository<T extends { id: string }> {
  constructor(
    protected readonly db: Firestore,
    public readonly collectionName: string,
    private readonly ownerField?: keyof T
  ) {}

  protected collection() {
    return this.db.collection(this.collectionName);
  }

  async getById(id: string, actor?: ActorContext): Promise<T | null> {
    const cleanId = assertValidDocumentId(id, `${this.collectionName}.id`);
    const snap = await this.collection().doc(cleanId).get();
    if (!snap.exists) return null;
    const data = snap.data() as T;
    if (actor && this.ownerField && !actor.isAdmin) {
      const ownerVal = data[this.ownerField];
      if (typeof ownerVal === 'string' && ownerVal !== actor.userId) {
        throw new RepositoryForbiddenError();
      }
    }
    return data;
  }

  async upsert(record: T, actor?: ActorContext): Promise<T> {
    const cleanId = assertValidDocumentId(record.id, `${this.collectionName}.id`);
    if (actor && this.ownerField && !actor.isAdmin) {
      const existing = await this.collection().doc(cleanId).get();
      if (existing.exists) {
        const existingOwner = (existing.data() as T)[this.ownerField];
        if (typeof existingOwner === 'string' && existingOwner !== actor.userId) {
          throw new RepositoryForbiddenError();
        }
      }
      const incomingOwner = record[this.ownerField];
      if (typeof incomingOwner === 'string' && incomingOwner !== actor.userId) {
        throw new RepositoryForbiddenError();
      }
    }

    const sanitized = stripUndefinedDeep({ ...record, id: cleanId });
    await this.collection().doc(cleanId).set(sanitized, { merge: true });
    return sanitized;
  }

  async delete(id: string, actor?: ActorContext): Promise<boolean> {
    const cleanId = assertValidDocumentId(id, `${this.collectionName}.id`);
    const docRef = this.collection().doc(cleanId);
    const snap = await docRef.get();
    if (!snap.exists) return false;

    if (actor && this.ownerField && !actor.isAdmin) {
      const ownerVal = (snap.data() as T)[this.ownerField];
      if (typeof ownerVal === 'string' && ownerVal !== actor.userId) {
        throw new RepositoryForbiddenError();
      }
    }

    await docRef.delete();
    return true;
  }

  async list(
    options: PaginationOptions & {
      filters?: Array<{ field: string; op: FirebaseFirestore.WhereFilterOp; value: unknown }>;
    } = {}
  ): Promise<PaginatedResult<T>> {
    const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 200);
    let query: Query = this.collection();

    if (options.filters) {
      for (const f of options.filters) {
        query = query.where(f.field, f.op, f.value);
      }
    }

    if (options.orderByField) {
      query = query.orderBy(options.orderByField, options.orderDirection || 'desc');
    }

    if (options.cursorId) {
      const cursorSnap = await this.collection().doc(options.cursorId).get();
      if (cursorSnap.exists) {
        query = query.startAfter(cursorSnap);
      }
    }

    const snap = await query.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    const hasMore = snap.docs.length > limit;
    const items = docs.map((d) => d.data() as T);

    return {
      items,
      nextCursorId: hasMore && docs.length > 0 ? docs[docs.length - 1].id : null,
      totalReturned: items.length,
    };
  }

  async listAll(maxDocs = 1000): Promise<T[]> {
    const snap = await this.collection().limit(maxDocs).get();
    return snap.docs.map((d) => d.data() as T);
  }

  async count(): Promise<number> {
    const snap = await this.collection().count().get();
    return snap.data().count;
  }
}

export class UsersFirestoreRepository extends BaseFirestoreRepository<InternalUserRecord> {
  constructor(db: Firestore) {
    super(db, 'users', 'id');
  }

  async findByEmail(email: string): Promise<InternalUserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    const snap = await this.collection().where('email', '==', normalized).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as InternalUserRecord);
  }
}

export class SessionsFirestoreRepository extends BaseFirestoreRepository<InternalSessionRecord> {
  constructor(db: Firestore) {
    super(db, 'auth_sessions', 'userId');
  }

  async findByTokenHash(tokenHash: string): Promise<InternalSessionRecord | null> {
    const snap = await this.collection().where('tokenHash', '==', tokenHash).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as InternalSessionRecord);
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const snap = await this.collection().where('userId', '==', userId).get();
    if (snap.empty) return 0;
    const nowIso = new Date().toISOString();
    const batch = this.db.batch();
    let count = 0;
    for (const doc of snap.docs) {
      const data = doc.data() as InternalSessionRecord;
      if (data.id !== exceptSessionId && !data.revokedAt) {
        batch.update(doc.ref, { revokedAt: nowIso });
        count += 1;
      }
    }
    if (count > 0) await batch.commit();
    return count;
  }
}

export class AddressesFirestoreRepository extends BaseFirestoreRepository<SavedAddress> {
  constructor(db: Firestore) {
    super(db, 'addresses', 'userId');
  }

  async listByUser(userId: string, limit = 50): Promise<SavedAddress[]> {
    const res = await this.list({
      limit,
      filters: [{ field: 'userId', op: '==', value: userId }],
    });
    return res.items.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  }

  async upsertAddress(address: SavedAddress, actor: ActorContext): Promise<SavedAddress> {
    if (!actor.isAdmin && address.userId !== actor.userId) {
      throw new RepositoryForbiddenError();
    }
    const cleanId = assertValidDocumentId(address.id, 'address.id');
    const sanitized = stripUndefinedDeep({ ...address, id: cleanId });

    await this.db.runTransaction(async (tx) => {
      if (sanitized.isDefault) {
        const userAddresses = await tx.get(
          this.collection().where('userId', '==', sanitized.userId)
        );
        for (const doc of userAddresses.docs) {
          if (doc.id !== cleanId && (doc.data() as SavedAddress).isDefault) {
            tx.update(doc.ref, { isDefault: false, updatedAt: sanitized.updatedAt });
          }
        }
      }
      tx.set(this.collection().doc(cleanId), sanitized, { merge: true });
    });

    return sanitized;
  }
}

export class OrdersFirestoreRepository extends BaseFirestoreRepository<OrderRecord> {
  constructor(db: Firestore) {
    super(db, 'orders', 'userId');
  }

  async listByUser(userId: string, options: PaginationOptions = {}): Promise<PaginatedResult<OrderRecord>> {
    return this.list({
      ...options,
      filters: [{ field: 'userId', op: '==', value: userId }],
      orderByField: options.orderByField || 'createdAt',
      orderDirection: options.orderDirection || 'desc',
    });
  }
}

export class ManuscriptsFirestoreRepository extends BaseFirestoreRepository<ManuscriptSubmission> {
  constructor(db: Firestore) {
    super(db, 'manuscripts');
  }

  async listByAuthorEmail(email: string, options: PaginationOptions = {}): Promise<PaginatedResult<ManuscriptSubmission>> {
    return this.list({
      ...options,
      filters: [{ field: 'email', op: '==', value: email.trim().toLowerCase() }],
      orderByField: options.orderByField || 'submittedAt',
      orderDirection: options.orderDirection || 'desc',
    });
  }
}

export class AuthorApplicationsFirestoreRepository extends BaseFirestoreRepository<AuthorApplicationRecord> {
  constructor(db: Firestore) {
    super(db, 'author_applications', 'userId');
  }

  async listByUser(userId: string): Promise<AuthorApplicationRecord[]> {
    const res = await this.list({
      filters: [{ field: 'userId', op: '==', value: userId }],
    });
    return res.items;
  }
}

export class ReviewsFirestoreRepository extends BaseFirestoreRepository<BookReviewRecord> {
  constructor(db: Firestore) {
    super(db, 'reviews', 'userId');
  }

  async listByBook(bookId: string, onlyPublished = true, options: PaginationOptions = {}): Promise<PaginatedResult<BookReviewRecord>> {
    const filters: Array<{ field: string; op: FirebaseFirestore.WhereFilterOp; value: unknown }> = [
      { field: 'bookId', op: '==', value: bookId },
    ];
    if (onlyPublished) {
      filters.push({ field: 'status', op: '==', value: 'published' });
    }
    return this.list({
      ...options,
      filters,
      orderByField: options.orderByField || 'createdAt',
      orderDirection: options.orderDirection || 'desc',
    });
  }
}

export class SiteConfigFirestoreRepository {
  constructor(private readonly db: Firestore) {}

  async getPublicConfig(): Promise<SiteConfigRecord | null> {
    const snap = await this.db.collection('site_config').doc('public').get();
    return snap.exists ? (snap.data() as SiteConfigRecord) : null;
  }

  async savePublicConfig(config: SiteConfigRecord): Promise<SiteConfigRecord> {
    const sanitized = stripUndefinedDeep(config);
    await this.db.collection('site_config').doc('public').set(sanitized, { merge: true });
    return sanitized;
  }
}

export interface FirestoreRepositories {
  db: Firestore;
  users: UsersFirestoreRepository;
  sessions: SessionsFirestoreRepository;
  tokens: BaseFirestoreRepository<TokenRecord>;
  addresses: AddressesFirestoreRepository;
  orders: OrdersFirestoreRepository;
  manuscripts: ManuscriptsFirestoreRepository;
  authorApplications: AuthorApplicationsFirestoreRepository;
  reviews: ReviewsFirestoreRepository;
  books: BaseFirestoreRepository<BookRecord>;
  articles: BaseFirestoreRepository<EditorialArticle>;
  promotions: BaseFirestoreRepository<PromotionRecord>;
  authors: BaseFirestoreRepository<AuthorRecord>;
  excerpts: BaseFirestoreRepository<FirstPageExcerpt>;
  readingLists: BaseFirestoreRepository<ReadingList>;
  inquiries: BaseFirestoreRepository<ContactInquiry>;
  subscribers: BaseFirestoreRepository<NewsletterSubscriber>;
  securityAuditLogs: BaseFirestoreRepository<SecurityAuditEvent>;
  adminNotifications: BaseFirestoreRepository<AdminNotificationRecord>;
  inventoryMovements: BaseFirestoreRepository<InventoryMovementRecord>;
  mediaAssets: BaseFirestoreRepository<MediaAssetRecord>;
  analyticsEvents: BaseFirestoreRepository<AnalyticsEvent>;
  cmsBackups: BaseFirestoreRepository<CmsBackupSnapshot & { id: string }>;
  siteConfig: SiteConfigFirestoreRepository;
}

export function createFirestoreRepositories(db: Firestore): FirestoreRepositories {
  return {
    db,
    users: new UsersFirestoreRepository(db),
    sessions: new SessionsFirestoreRepository(db),
    tokens: new BaseFirestoreRepository<TokenRecord>(db, 'auth_tokens', 'userId'),
    addresses: new AddressesFirestoreRepository(db),
    orders: new OrdersFirestoreRepository(db),
    manuscripts: new ManuscriptsFirestoreRepository(db),
    authorApplications: new AuthorApplicationsFirestoreRepository(db),
    reviews: new ReviewsFirestoreRepository(db),
    books: new BaseFirestoreRepository<BookRecord>(db, 'books'),
    articles: new BaseFirestoreRepository<EditorialArticle>(db, 'articles'),
    promotions: new BaseFirestoreRepository<PromotionRecord>(db, 'cms_promotions'),
    authors: new BaseFirestoreRepository<AuthorRecord>(db, 'cms_authors'),
    excerpts: new BaseFirestoreRepository<FirstPageExcerpt>(db, 'cms_excerpts'),
    readingLists: new BaseFirestoreRepository<ReadingList>(db, 'cms_reading_lists'),
    inquiries: new BaseFirestoreRepository<ContactInquiry>(db, 'inquiries'),
    subscribers: new BaseFirestoreRepository<NewsletterSubscriber>(db, 'newsletter'),
    securityAuditLogs: new BaseFirestoreRepository<SecurityAuditEvent>(db, 'security_audit_logs'),
    adminNotifications: new BaseFirestoreRepository<AdminNotificationRecord>(db, 'admin_notifications'),
    inventoryMovements: new BaseFirestoreRepository<InventoryMovementRecord>(db, 'inventory_movements'),
    mediaAssets: new BaseFirestoreRepository<MediaAssetRecord>(db, 'media_assets'),
    analyticsEvents: new BaseFirestoreRepository<AnalyticsEvent>(db, 'analytics_events'),
    cmsBackups: new BaseFirestoreRepository<CmsBackupSnapshot & { id: string }>(db, 'cms_backups'),
    siteConfig: new SiteConfigFirestoreRepository(db),
  };
}

