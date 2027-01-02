import fs from 'node:fs';
import path from 'node:path';
import type { Firestore } from 'firebase-admin/firestore';
import type { PersistentDatabaseSnapshot } from './cloudPersistence';
import { assertValidDocumentId, stripUndefinedDeep } from './firestoreRepositories';

export interface MigrationRelationshipCheck {
  name: string;
  totalChecked: number;
  validCount: number;
  orphanCount: number;
  orphanIds: string[];
}

export interface MigrationReport {
  startedAt: string;
  completedAt: string;
  status: 'completed' | 'completed_with_warnings' | 'failed';
  sourceFilePath: string;
  rollbackSnapshotPath: string | null;
  dryRun: boolean;
  sourceCounts: Record<string, number>;
  migratedCounts: Record<string, number>;
  firestoreVerifiedCounts: Record<string, number>;
  relationshipChecks: MigrationRelationshipCheck[];
  warnings: string[];
  errors: string[];
}

async function commitInBatches(
  db: Firestore,
  operations: Array<{ collection: string; id: string; data: Record<string, unknown> }>,
  dryRun: boolean
): Promise<number> {
  if (dryRun || operations.length === 0) return operations.length;
  const CHUNK_SIZE = 400;
  let written = 0;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      const ref = db.collection(op.collection).doc(op.id);
      batch.set(ref, stripUndefinedDeep(op.data), { merge: true });
    }
    await batch.commit();
    written += chunk.length;
  }
  return written;
}

export function createRollbackSnapshot(
  sourceFilePath: string,
  rawJson: string
): string {
  const dir = path.dirname(sourceFilePath);
  const base = path.basename(sourceFilePath, path.extname(sourceFilePath));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const rollbackPath = path.join(dir, `${base}.rollback-${stamp}.json`);
  fs.writeFileSync(rollbackPath, rawJson, { encoding: 'utf-8', mode: 0o600 });
  return rollbackPath;
}

export async function migrateJsonSnapshotToFirestore(params: {
  db: Firestore;
  sourceFilePath?: string;
  snapshotOverride?: PersistentDatabaseSnapshot;
  dryRun?: boolean;
  skipRollbackFile?: boolean;
}): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();
  const sourceFilePath = path.resolve(
    process.cwd(),
    params.sourceFilePath || process.env.AUTH_DB_STORAGE_FILE || '.aistudio/akath-auth-db.json'
  );
  const dryRun = Boolean(params.dryRun);
  const warnings: string[] = [];
  const errors: string[] = [];
  let rollbackSnapshotPath: string | null = null;

  let snapshot: PersistentDatabaseSnapshot;
  try {
    if (params.snapshotOverride) {
      snapshot = params.snapshotOverride;
    } else {
      if (!fs.existsSync(sourceFilePath)) {
        throw new Error(`Source JSON snapshot not found at ${sourceFilePath}`);
      }
      const raw = fs.readFileSync(sourceFilePath, 'utf-8');
      snapshot = JSON.parse(raw) as PersistentDatabaseSnapshot;
      if (!dryRun && !params.skipRollbackFile) {
        rollbackSnapshotPath = createRollbackSnapshot(sourceFilePath, raw);
      }
    }
  } catch (err) {
    return {
      startedAt,
      completedAt: new Date().toISOString(),
      status: 'failed',
      sourceFilePath,
      rollbackSnapshotPath,
      dryRun,
      sourceCounts: {},
      migratedCounts: {},
      firestoreVerifiedCounts: {},
      relationshipChecks: [],
      warnings,
      errors: [err instanceof Error ? err.message : 'Failed to read source JSON snapshot'],
    };
  }

  const users = Array.isArray(snapshot.users) ? snapshot.users : [];
  const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
  const tokens = Array.isArray(snapshot.tokens) ? snapshot.tokens : [];
  const addresses = Array.isArray(snapshot.addresses) ? snapshot.addresses : [];
  const authorApplications = Array.isArray(snapshot.authorApplications) ? snapshot.authorApplications : [];
  const reviews = Array.isArray(snapshot.reviews) ? snapshot.reviews : [];
  const orders = Array.isArray(snapshot.orders) ? snapshot.orders : [];
  const manuscripts = Array.isArray(snapshot.manuscripts) ? snapshot.manuscripts : [];
  const books = Array.isArray(snapshot.books) ? snapshot.books : [];
  const articles = Array.isArray(snapshot.articles) ? snapshot.articles : [];
  const authors = Array.isArray(snapshot.authors) ? snapshot.authors : [];
  const excerpts = Array.isArray(snapshot.excerpts) ? snapshot.excerpts : [];
  const readingLists = Array.isArray(snapshot.readingLists) ? snapshot.readingLists : [];
  const promotions = Array.isArray(snapshot.promotions) ? snapshot.promotions : [];
  const inquiries = Array.isArray(snapshot.inquiries) ? snapshot.inquiries : [];
  const subscribers = Array.isArray(snapshot.subscribers) ? snapshot.subscribers : [];
  const securityAuditLogs = Array.isArray(snapshot.securityAuditLogs) ? snapshot.securityAuditLogs : [];
  const adminNotifications = Array.isArray(snapshot.adminNotifications) ? snapshot.adminNotifications : [];
  const inventoryMovements = Array.isArray(snapshot.inventoryMovements) ? snapshot.inventoryMovements : [];
  const mediaAssets = Array.isArray(snapshot.mediaAssets) ? snapshot.mediaAssets : [];
  const analyticsEvents = Array.isArray(snapshot.analyticsEvents) ? snapshot.analyticsEvents : [];
  const cmsBackups = Array.isArray(snapshot.cmsBackups) ? snapshot.cmsBackups : [];
  const payments = Array.isArray(snapshot.cashfree?.payments) ? snapshot.cashfree.payments : [];
  const inventoryTransactions = Array.isArray(snapshot.inventory?.transactions)
    ? snapshot.inventory.transactions
    : [];
  const notifications = Array.isArray(snapshot.notifications) ? snapshot.notifications : [];

  const sourceCounts: Record<string, number> = {
    users: users.length,
    auth_sessions: sessions.length,
    auth_tokens: tokens.length,
    addresses: addresses.length,
    author_applications: authorApplications.length,
    reviews: reviews.length,
    orders: orders.length,
    manuscripts: manuscripts.length,
    books: books.length,
    articles: articles.length,
    cms_authors: authors.length,
    cms_excerpts: excerpts.length,
    cms_reading_lists: readingLists.length,
    cms_promotions: promotions.length,
    site_config: snapshot.siteConfig ? 1 : 0,
    inquiries: inquiries.length,
    newsletter: subscribers.length,
    security_audit_logs: securityAuditLogs.length,
    admin_notifications: adminNotifications.length,
    inventory_movements: inventoryMovements.length,
    media_assets: mediaAssets.length,
    analytics_events: analyticsEvents.length,
    cms_backups: cmsBackups.length,
    cashfree_payments: payments.length,
    inventory_transactions: inventoryTransactions.length,
    notifications: notifications.length,
  };

  // Validate & build idempotent batch operations
  const ops: Array<{ collection: string; id: string; data: Record<string, unknown> }> = [];
  const migratedCounts: Record<string, number> = {};

  const enqueue = <T extends Record<string, unknown>>(
    collection: string,
    items: T[],
    getId: (item: T) => string,
    transform?: (item: T) => Record<string, unknown>
  ) => {
    let count = 0;
    for (const item of items) {
      try {
        const cleanId = assertValidDocumentId(getId(item), `${collection}.id`);
        const docData = transform ? transform(item) : { ...item, id: cleanId };
        ops.push({ collection, id: cleanId, data: docData });
        count += 1;
      } catch (err) {
        warnings.push(
          `Skipped invalid ${collection} record: ${err instanceof Error ? err.message : 'invalid id'}`
        );
      }
    }
    migratedCounts[collection] = count;
  };

  enqueue('users', users as unknown as Record<string, unknown>[], (u) => String(u.id), (u) => ({
    ...u,
    email: typeof u.email === 'string' ? u.email.trim().toLowerCase() : u.email,
  }));
  enqueue('auth_sessions', sessions as unknown as Record<string, unknown>[], (s) => String(s.id));
  enqueue('auth_tokens', tokens as unknown as Record<string, unknown>[], (t) => String(t.id));
  enqueue('addresses', addresses as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('author_applications', authorApplications as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('reviews', reviews as unknown as Record<string, unknown>[], (r) => String(r.id));
  enqueue('orders', orders as unknown as Record<string, unknown>[], (o) => String(o.id));
  enqueue('manuscripts', manuscripts as unknown as Record<string, unknown>[], (m) => String(m.id));
  enqueue('books', books as unknown as Record<string, unknown>[], (b) => String(b.id));
  enqueue('articles', articles as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('cms_authors', authors as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('cms_excerpts', excerpts as unknown as Record<string, unknown>[], (e) => String(e.id));
  enqueue('cms_reading_lists', readingLists as unknown as Record<string, unknown>[], (r) => String(r.id));
  enqueue('cms_promotions', promotions as unknown as Record<string, unknown>[], (p) => String(p.id));
  if (snapshot.siteConfig) {
    ops.push({
      collection: 'site_config',
      id: 'public',
      data: snapshot.siteConfig as unknown as Record<string, unknown>,
    });
    migratedCounts.site_config = 1;
  } else {
    migratedCounts.site_config = 0;
  }
  enqueue('inquiries', inquiries as unknown as Record<string, unknown>[], (i) => String(i.id));
  enqueue('newsletter', subscribers as unknown as Record<string, unknown>[], (s) => String(s.id));
  enqueue('security_audit_logs', securityAuditLogs as unknown as Record<string, unknown>[], (s) => String(s.id));
  enqueue('admin_notifications', adminNotifications as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('inventory_movements', inventoryMovements as unknown as Record<string, unknown>[], (m) => String(m.id));
  enqueue('media_assets', mediaAssets as unknown as Record<string, unknown>[], (m) => String(m.id));
  enqueue('analytics_events', analyticsEvents as unknown as Record<string, unknown>[], (a) => String(a.id));
  enqueue('cms_backups', cmsBackups as unknown as Record<string, unknown>[], (b) => String(b.snapshotId || b.id));
  enqueue('cashfree_payments', payments as unknown as Record<string, unknown>[], (p) => String(p.orderId));
  enqueue('inventory_transactions', inventoryTransactions as unknown as Record<string, unknown>[], (tx) => String(tx.id));
  enqueue('notifications', notifications as unknown as Record<string, unknown>[], (n) => String(n.id));

  try {
    await commitInBatches(params.db, ops, dryRun);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Batch write to Firestore failed');
  }

  // Verify relationship integrity
  const userIds = new Set(users.map((u) => u.id));
  const orderIds = new Set(orders.map((o) => o.id));
  const bookIds = new Set(books.map((b) => b.id));

  const checkRel = <T extends { id?: string }>(
    name: string,
    items: T[],
    getTargetId: (item: T) => string | undefined,
    validTargets: Set<string>,
    allowMissingTarget = false
  ): MigrationRelationshipCheck => {
    const orphanIds: string[] = [];
    let validCount = 0;
    for (const item of items) {
      const targetId = getTargetId(item);
      if (!targetId && allowMissingTarget) {
        validCount += 1;
        continue;
      }
      if (targetId && validTargets.has(targetId)) {
        validCount += 1;
      } else {
        orphanIds.push(String(item.id || targetId || 'unknown'));
      }
    }
    if (orphanIds.length > 0) {
      warnings.push(`Relationship "${name}" found ${orphanIds.length} orphan record(s).`);
    }
    return {
      name,
      totalChecked: items.length,
      validCount,
      orphanCount: orphanIds.length,
      orphanIds: orphanIds.slice(0, 20),
    };
  };

  const relationshipChecks: MigrationRelationshipCheck[] = [
    checkRel('addresses.userId -> users.id', addresses, (a) => a.userId, userIds),
    checkRel('orders.userId -> users.id', orders, (o) => o.userId, userIds, true),
    checkRel(
      'cashfree_payments.orderId -> orders.id',
      payments.map((p) => ({ id: p.orderId, orderId: p.orderId })),
      (p) => p.orderId,
      orderIds
    ),
    ...(books.length > 0
      ? [
          checkRel('reviews.bookId -> books.id', reviews, (r) => r.bookId, bookIds),
          checkRel(
            'inventory_transactions.bookId -> books.id',
            inventoryTransactions,
            (tx) => tx.bookId,
            bookIds
          ),
        ]
      : []),
  ];

  // Verify Firestore counts after write
  const firestoreVerifiedCounts: Record<string, number> = {};
  if (!dryRun && errors.length === 0) {
    for (const col of Object.keys(sourceCounts)) {
      try {
        const snap = await params.db.collection(col).count().get();
        firestoreVerifiedCounts[col] = snap.data().count;
      } catch (err) {
        warnings.push(
          `Could not verify count for ${col}: ${err instanceof Error ? err.message : 'count failed'}`
        );
      }
    }
  }

  const status: MigrationReport['status'] =
    errors.length > 0
      ? 'failed'
      : warnings.length > 0
        ? 'completed_with_warnings'
        : 'completed';

  return {
    startedAt,
    completedAt: new Date().toISOString(),
    status,
    sourceFilePath,
    rollbackSnapshotPath,
    dryRun,
    sourceCounts,
    migratedCounts,
    firestoreVerifiedCounts,
    relationshipChecks,
    warnings,
    errors,
  };
}

