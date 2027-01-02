import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  limit,
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  PublicUserProfile,
  SavedAddress,
  OrderRecord,
  ManuscriptSubmission,
  BookReviewRecord,
  CartItemInput,
  BookRecord,
  EditorialArticle,
  AuthorApplicationRecord,
} from '../types/publishing';

// ============================================================================
// 1. INITIALIZE FIREBASE APP, FIRESTORE, AUTH & CLOUD STORAGE
// ============================================================================

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Matches deployed firestore.rules isVerifiedUser(): email_verified OR phone_number verified
export function isVerifiedFirebaseUser(user: FirebaseUser | null): user is FirebaseUser {
  if (!user) return false;
  return Boolean(user.emailVerified || (user.phoneNumber && user.phoneNumber.trim().length >= 10));
}

// ============================================================================
// 2. MANDATORY FIRESTORE ERROR HANDLER (FIREBASE-INTEGRATION-RPC SPEC)
// ============================================================================

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  isAuthenticated: boolean;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  // Never emit user PII (UID, email, phone, providerInfo) into console logs or thrown errors
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    isAuthenticated: Boolean(auth.currentUser),
  };
  console.error('Firestore Error:', errInfo.operationType, errInfo.path);
  throw new Error(JSON.stringify(errInfo));
}

// ============================================================================
// 3. BOOT CONNECTION VALIDATION (getDocFromServer)
// ============================================================================

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'load',
    () => {
      setTimeout(() => {
        void testConnection();
      }, 3000);
    },
    { once: true }
  );
}

// ============================================================================
// 4. DEFENSIVE PAYLOAD SANITIZATION (MATCHING firebase-blueprint.json)
// ============================================================================

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const INDIAN_PHONE_PATTERN = /^[6-9][0-9]{9}$/;
const PIN_CODE_PATTERN = /^[1-9][0-9]{5}$/;

function sanitizeId(raw: string, fallbackPrefix = 'rec'): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, 128);
  if (cleaned.length >= 2 && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

function truncateStr(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return String(val).trim().slice(0, maxLen);
}

function isBootstrappedAdminClient(user: FirebaseUser | null): user is FirebaseUser {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === 'vishudhawle11111@gmail.com'
  );
}

// ============================================================================
// 5. CLOUD FIRESTORE SYNCHRONIZATION HELPERS (QUOTA-BOUNDED)
// ============================================================================

export async function syncUserProfileToCloud(
  profile: PublicUserProfile
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `users/${uid}`;
  const nowIso = new Date().toISOString();

  const allowedRole = isBootstrappedAdminClient(currentUser) ? 'admin' : 'reader';
  const normalizedPhone = (profile.phone || currentUser.phoneNumber || '')
    .replace(/\D/g, '')
    .slice(-10);

  const payload: Record<string, unknown> = {
    id: uid,
    ownerUid: uid,
    name: truncateStr(
      profile.name || currentUser.displayName || 'Akath Reader',
      120
    ),
    email: truncateStr(
      (currentUser.emailVerified && currentUser.email) ||
        profile.email ||
        currentUser.email ||
        (normalizedPhone ? `phone.${normalizedPhone}@users.akathpublication.in` : ''),
      254
    ),
    role: allowedRole,
    accountStatus: 'active',
    emailVerified: Boolean(currentUser.emailVerified),
    phoneVerified: Boolean(currentUser.phoneNumber),
    wishlistBookIds: Array.isArray(profile.wishlistBookIds)
      ? profile.wishlistBookIds
          .filter((id) => typeof id === 'string' && id.length <= 128)
          .slice(0, 50)
      : [],
    createdAt: truncateStr(profile.createdAt || nowIso, 64),
    updatedAt: truncateStr(nowIso, 64),
  };

  if (INDIAN_PHONE_PATTERN.test(normalizedPhone)) {
    payload.phone = normalizedPhone;
  }
  if (profile.city && profile.city.trim()) {
    payload.city = truncateStr(profile.city, 80);
  }
  if (profile.bio && profile.bio.trim()) {
    payload.bio = truncateStr(profile.bio, 1000);
  }

  try {
    const existingSnap = await getDoc(doc(db, 'users', uid));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      // Preserve immutable verification flags on owner updates to match hardened firestore.rules
      const updatePayload: Record<string, unknown> = {
        ...payload,
        id: existingData.id || uid,
        ownerUid: existingData.ownerUid || uid,
        email: existingData.email || payload.email,
        role: existingData.role || payload.role,
        accountStatus: existingData.accountStatus || 'active',
        emailVerified: Boolean(existingData.emailVerified),
        createdAt: existingData.createdAt || payload.createdAt,
      };
      if ('phoneVerified' in existingData) {
        updatePayload.phoneVerified = Boolean(existingData.phoneVerified);
      } else {
        delete updatePayload.phoneVerified;
      }
      await setDoc(doc(db, 'users', uid), updatePayload);
    } else {
      await setDoc(doc(db, 'users', uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function sanitizeSlug(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
  if (cleaned.length >= 2 && /^[a-z0-9_\-]+$/.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

export function mapOrderStatusToFirestore(
  status?: string
): 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' {
  switch (status) {
    case 'processing_fulfilment':
    case 'processing':
      return 'processing';
    case 'shipped':
      return 'shipped';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
    case 'refunded':
      return 'cancelled';
    default:
      return 'confirmed';
  }
}

export function mapPaymentStatusToFirestore(
  paymentStatus?: string
): 'pending' | 'success' | 'failed' | 'expired' | 'refunded' {
  switch (paymentStatus) {
    case 'verified':
    case 'success':
      return 'success';
    case 'failed':
      return 'failed';
    case 'expired':
      return 'expired';
    case 'refunded':
      return 'refunded';
    default:
      return 'pending';
  }
}

// ============================================================================
// PURE FIRESTORE PAYLOAD BUILDERS (100% SYNCHRONIZED WITH firestore.rules)
// ============================================================================

export function buildCartSessionPayload(
  uid: string,
  items: CartItemInput[],
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const cleanUid = sanitizeId(uid, 'usr');
  const cleanItems = (Array.isArray(items) ? items : [])
    .filter((i) => i && typeof i.bookId === 'string' && Number(i.quantity) >= 1)
    .slice(0, 30)
    .map((i) => ({
      bookId: sanitizeId(i.bookId, 'book'),
      quantity: Math.min(20, Math.max(1, Math.floor(Number(i.quantity)))),
    }));
  // Strictly matches isValidCartSession hasOnly(['userId', 'items', 'updatedAt'])
  return {
    userId: cleanUid,
    items: cleanItems,
    updatedAt: truncateStr(nowIso, 64),
  };
}

export function buildOrderPayload(
  order: OrderRecord,
  uid: string,
  fallbackEmail = 'reader@akath.in',
  isCreate = true,
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const orderId = sanitizeId(order.id, 'ord');
  const cleanUid = sanitizeId(uid, 'usr');
  const intSubtotal = Math.max(0, Math.min(1000000, Math.round(Number(order.subtotal) || 0)));
  const intShipping = Math.max(0, Math.min(10000, Math.round(Number(order.shippingCost) || 0)));
  const intGrandTotal = intSubtotal + intShipping;
  const payload: Record<string, unknown> = {
    id: orderId,
    orderNumber: sanitizeId(order.orderNumber || orderId, 'AK'),
    userId: cleanUid,
    customerName: truncateStr(order.customer?.fullName || 'Reader', 120),
    customerEmail: truncateStr(order.customer?.email || fallbackEmail, 254),
    subtotal: intSubtotal,
    shippingCost: intShipping,
    grandTotal: intGrandTotal,
    status: isCreate ? 'confirmed' : mapOrderStatusToFirestore(order.orderStatus),
    // Hardened firestore.rules require pending paymentStatus on non-admin order create
    paymentStatus: isCreate ? 'pending' : mapPaymentStatusToFirestore(order.paymentStatus),
    paymentGateway:
      order.paymentMethod === 'institutional_invoice'
        ? 'institutional_invoice'
        : 'cashfree_upi',
    createdAt: truncateStr(order.createdAt || nowIso, 64),
    updatedAt: truncateStr(order.updatedAt || nowIso, 64),
  };

  if (order.customer?.phone) {
    payload.customerPhone = truncateStr(order.customer.phone, 20);
  }
  if (order.fulfilment?.courierPartner) {
    payload.courierPartner = truncateStr(order.fulfilment.courierPartner, 100);
  }
  if (order.fulfilment?.trackingNumber) {
    payload.trackingNumber = truncateStr(order.fulfilment.trackingNumber, 80);
  }
  if (order.fulfilment?.dispatchedAt) {
    payload.dispatchedAt = truncateStr(order.fulfilment.dispatchedAt, 64);
  }
  if (order.fulfilment?.deliveredAt) {
    payload.deliveredAt = truncateStr(order.fulfilment.deliveredAt, 64);
  }
  if (order.customer?.addressLine1) {
    const addrParts = [
      order.customer.addressLine1,
      order.customer.addressLine2,
      order.customer.city,
      order.customer.district,
      order.customer.state,
      order.customer.postalCode,
    ]
      .filter(Boolean)
      .join(', ');
    payload.shippingAddress = truncateStr(addrParts, 360);
  }
  if (order.paymentMethod) {
    payload.paymentMethod = truncateStr(order.paymentMethod, 40);
  }
  if (Array.isArray(order.items) && order.items.length > 0) {
    const summaryText = order.items
      .map(
        (item) =>
          `${item.title} (${item.authorName}) × ${item.approvedQuantity} — ₹${item.lineTotal}`
      )
      .join(' | ');
    payload.itemsSummary = truncateStr(summaryText, 600);
  }
  return payload;
}

export function buildManuscriptPayload(
  manuscript: ManuscriptSubmission,
  uid: string,
  fallbackEmail = 'author@akath.in',
  attachmentMeta?: {
    attachmentPath?: string;
    attachmentFileName?: string;
    attachmentMimeType?: string;
  },
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const manuscriptId = sanitizeId(manuscript.id, 'ms');
  const cleanUid = sanitizeId(uid, 'usr');
  const rawSynopsis = (manuscript.synopsis || '').trim();
  const safeSynopsis =
    rawSynopsis.length >= 10
      ? rawSynopsis
      : `${rawSynopsis || 'Manuscript'} — Akath Prakashan submission`;

  const payload: Record<string, unknown> = {
    id: manuscriptId,
    referenceCode: sanitizeId(manuscript.referenceCode || manuscriptId, 'AKMS'),
    authorUserId: cleanUid,
    penName: truncateStr(manuscript.authorName || 'Author', 120),
    email: truncateStr(manuscript.email || fallbackEmail, 254),
    manuscriptTitle: truncateStr(manuscript.manuscriptTitle || 'Untitled', 200),
    genre: truncateStr(manuscript.category || 'novel', 64),
    synopsis: truncateStr(safeSynopsis, 5000),
    status: 'received',
    submittedAt: truncateStr(manuscript.submittedAt || nowIso, 64),
    updatedAt: truncateStr(nowIso, 64),
  };

  if (manuscript.phone) {
    payload.phone = truncateStr(manuscript.phone, 20);
  }
  if (attachmentMeta?.attachmentPath) {
    payload.attachmentPath = truncateStr(attachmentMeta.attachmentPath, 300);
  }
  if (attachmentMeta?.attachmentFileName) {
    payload.attachmentFileName = truncateStr(attachmentMeta.attachmentFileName, 160);
  }
  if (attachmentMeta?.attachmentMimeType) {
    payload.attachmentMimeType = truncateStr(attachmentMeta.attachmentMimeType, 100);
  }
  return payload;
}

export function buildAuthorApplicationPayload(
  application: AuthorApplicationRecord,
  uid: string,
  fallbackEmail = 'author@akath.in',
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const appId = sanitizeId(application.id, 'authapp');
  const cleanUid = sanitizeId(uid, 'usr');
  const rawBio = (application.biography || '').trim();
  const safeBio =
    rawBio.length >= 10 ? rawBio : `${rawBio || 'Author'} — Akath Prakashan`;

  const payload: Record<string, unknown> = {
    id: appId,
    userId: cleanUid,
    penName: truncateStr(application.penName || application.applicantName || 'Author', 120),
    email: truncateStr(application.applicantEmail || fallbackEmail, 254),
    literaryBio: truncateStr(safeBio, 2000),
    status:
      application.status === 'approved' || application.status === 'rejected'
        ? application.status
        : 'pending',
    submittedAt: truncateStr(application.submittedAt || nowIso, 64),
    updatedAt: truncateStr(nowIso, 64),
  };

  if (application.region && application.region.trim()) {
    payload.region = truncateStr(application.region, 100);
  }
  if (application.portfolioSummary && application.portfolioSummary.trim()) {
    payload.sampleWorkTitle = truncateStr(application.portfolioSummary, 200);
  }
  if (application.moderationNote && application.moderationNote.trim()) {
    payload.editorialNote = truncateStr(application.moderationNote, 1000);
  }
  return payload;
}

export function buildBookEditionPayload(
  book: BookRecord,
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const bookId = sanitizeId(book.id, 'book');
  const status: BookRecord['publicationStatus'] =
    book.publicationStatus === 'draft' ||
    book.publicationStatus === 'submitted_for_review' ||
    book.publicationStatus === 'published' ||
    book.publicationStatus === 'archived'
      ? book.publicationStatus
      : 'published';

  const payload: Record<string, unknown> = {
    id: bookId,
    slug: sanitizeSlug(book.slug || bookId, 'book'),
    title: truncateStr(book.title || 'Untitled Edition', 200),
    authorId: sanitizeId(book.authorId || 'author-akath', 'author'),
    price: Math.max(0, Math.min(100000, Number(book.price) || 0)),
    stock: Math.max(0, Math.min(1000000, Math.floor(Number(book.stock) || 0))),
    reservedStock: 0,
    lowStockThreshold: 10,
    publicationStatus: status,
    updatedAt: truncateStr(nowIso, 64),
  };

  if (book.transliteratedTitle && book.transliteratedTitle.trim()) {
    payload.transliteratedTitle = truncateStr(book.transliteratedTitle, 200);
  }
  if (book.category && book.category.trim()) {
    payload.category = truncateStr(book.category, 64);
  }
  if (book.isbn && book.isbn.trim()) {
    payload.isbn = truncateStr(book.isbn, 32);
  }
  if (book.coverImageUrl && book.coverImageUrl.trim()) {
    payload.coverImageUrl = truncateStr(book.coverImageUrl, 500);
  }
  if (book.description && book.description.trim()) {
    payload.description = truncateStr(book.description, 5000);
  }
  return payload;
}

export function buildEditorialArticlePayload(
  article: EditorialArticle,
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const articleId = sanitizeId(article.id, 'art');
  const status =
    article.workflowStatus === 'draft' ||
    article.workflowStatus === 'scheduled' ||
    article.workflowStatus === 'published' ||
    article.workflowStatus === 'archived'
      ? article.workflowStatus
      : 'published';

  const payload: Record<string, unknown> = {
    id: articleId,
    slug: sanitizeSlug(article.slug || articleId, 'art'),
    title: truncateStr(article.title || 'Editorial Essay', 240),
    contributorName: truncateStr(
      article.contributorName || 'संपादकीय मंडळ, अकथ प्रकाशन',
      120
    ),
    status,
    publishedAt: truncateStr(article.publishedAt || nowIso, 64),
    updatedAt: truncateStr(nowIso, 64),
  };

  if (article.categoryMarathi && article.categoryMarathi.trim()) {
    payload.categoryMarathi = truncateStr(article.categoryMarathi, 80);
  }
  const lead = (article.leadParagraph || article.summary || '').trim();
  if (lead) {
    payload.leadParagraph = truncateStr(lead, 2000);
  }
  return payload;
}

export function buildSiteConfigPayload(
  config: {
    announcementBanner?: string;
    featuredBookId?: string;
    freeShippingThreshold?: number;
    standardShippingFee?: number;
  },
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: 'public',
    freeShippingThreshold: Math.max(
      0,
      Math.min(100000, Number(config.freeShippingThreshold ?? 500))
    ),
    standardShippingFee: Math.max(
      0,
      Math.min(5000, Number(config.standardShippingFee ?? 50))
    ),
    updatedAt: truncateStr(nowIso, 64),
  };
  if (config.announcementBanner && config.announcementBanner.trim()) {
    payload.announcementBanner = truncateStr(config.announcementBanner, 300);
  }
  if (config.featuredBookId && config.featuredBookId.trim()) {
    payload.featuredBookId = sanitizeId(config.featuredBookId, 'book');
  }
  return payload;
}

export function buildBookReviewPayload(
  review: BookReviewRecord,
  uid: string,
  nowIso = new Date().toISOString()
): Record<string, unknown> {
  const reviewId = sanitizeId(review.id, 'rev');
  const cleanUid = sanitizeId(uid, 'usr');
  const rawTitle = (review.title || '').trim();
  const rawComment = (review.comment || '').trim();
  return {
    id: reviewId,
    bookId: sanitizeId(review.bookId, 'book'),
    userId: cleanUid,
    reviewerName: truncateStr(review.reviewerName || 'Reader', 120),
    rating: Math.max(1, Math.min(5, Math.round(Number(review.rating) || 5))),
    title: truncateStr(rawTitle.length >= 2 ? rawTitle : 'Book Review', 160),
    comment: truncateStr(
      rawComment.length >= 5 ? rawComment : 'Recommended Marathi edition.',
      2500
    ),
    status: 'published',
    createdAt: truncateStr(review.createdAt || nowIso, 64),
    updatedAt: truncateStr(review.updatedAt || nowIso, 64),
  };
}

export async function syncCartSessionToCloud(
  items: CartItemInput[]
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `cart_sessions/${uid}`;
  const payload = buildCartSessionPayload(uid, items);

  try {
    await setDoc(doc(db, 'cart_sessions', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudCartSession(): Promise<CartItemInput[]> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return [];

  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `cart_sessions/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'cart_sessions', uid));
    if (!snap.exists()) return [];
    const data = snap.data();
    if (!Array.isArray(data.items)) return [];
    return data.items
      .filter((i: unknown): i is CartItemInput => {
        if (!i || typeof i !== 'object') return false;
        const item = i as Record<string, unknown>;
        return typeof item.bookId === 'string' && Number(item.quantity) >= 1;
      })
      .map((i) => ({
        bookId: String(i.bookId),
        quantity: Math.min(20, Math.max(1, Math.floor(Number(i.quantity)))),
      }));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncSavedAddressToCloud(
  address: SavedAddress
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const addressId = sanitizeId(address.id, 'addr');
  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `addresses/${addressId}`;
  const nowIso = new Date().toISOString();

  if (
    !INDIAN_PHONE_PATTERN.test((address.phone || '').trim()) ||
    !PIN_CODE_PATTERN.test((address.postalCode || '').trim())
  ) {
    return;
  }

  const payload = {
    id: addressId,
    userId: uid,
    label: truncateStr(address.label || 'Home', 80),
    fullName: truncateStr(address.fullName || 'Reader', 120),
    phone: address.phone.trim(),
    addressLine1: truncateStr(address.addressLine1, 240),
    city: truncateStr(address.city, 80),
    district: truncateStr(address.district || address.city, 80),
    state: truncateStr(address.state || 'Maharashtra', 80),
    postalCode: address.postalCode.trim(),
    isDefault: Boolean(address.isDefault),
    createdAt: truncateStr(address.createdAt || nowIso, 64),
    updatedAt: truncateStr(address.updatedAt || nowIso, 64),
  };

  try {
    await setDoc(doc(db, 'addresses', addressId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedAddressFromCloud(
  addressId: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const cleanId = sanitizeId(addressId, 'addr');
  const path = `addresses/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'addresses', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FirestoreCloudOrderDoc {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  subtotal: number;
  shippingCost: number;
  grandTotal: number;
  status: 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  courierPartner?: string;
  trackingNumber?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  shippingAddress?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  paymentGateway?: string;
  itemsSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export async function syncOrderToCloud(order: OrderRecord): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const orderId = sanitizeId(order.id, 'ord');
  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `orders/${orderId}`;
  const payload = buildOrderPayload(
    order,
    uid,
    currentUser.email || 'reader@akath.in',
    true
  );

  try {
    const existingSnap = await getDoc(doc(db, 'orders', orderId));
    if (!existingSnap.exists()) {
      await setDoc(doc(db, 'orders', orderId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncOrderStatusToCloud(order: OrderRecord): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isBootstrappedAdminClient(currentUser)) return;

  const orderId = sanitizeId(order.id, 'ord');
  const path = `orders/${orderId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'orders', orderId));
    const targetUid = existingSnap.exists()
      ? String(existingSnap.data().userId || currentUser.uid)
      : sanitizeId(order.userId || currentUser.uid, 'usr');
    const payload = buildOrderPayload(
      order,
      targetUid,
      order.customer?.email || currentUser.email || 'reader@akath.in',
      !existingSnap.exists()
    );
    if (existingSnap.exists()) {
      await setDoc(doc(db, 'orders', orderId), {
        ...existingSnap.data(),
        ...payload,
        status: mapOrderStatusToFirestore(order.orderStatus),
        paymentStatus: mapPaymentStatusToFirestore(order.paymentStatus),
        updatedAt: new Date().toISOString(),
      });
    } else {
      await setDoc(doc(db, 'orders', orderId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelOrderInCloud(orderId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const cleanId = sanitizeId(orderId, 'ord');
  const path = `orders/${cleanId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'orders', cleanId));
    if (!existingSnap.exists()) return;
    const data = existingSnap.data();
    if (
      data.status === 'shipped' ||
      data.status === 'delivered' ||
      data.status === 'cancelled'
    ) {
      return;
    }
    await updateDoc(doc(db, 'orders', cleanId), {
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToUserOrdersFromFirestore(
  onOrdersSnapshot: (
    orders: FirestoreCloudOrderDoc[],
    connectionMeta: { active: boolean; uid: string | null; syncedAt: string }
  ) => void
): () => void {
  let unsubscribeSnapshot: (() => void) | null = null;

  const attachListenerForUser = (fbUser: FirebaseUser | null) => {
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }

    if (!isVerifiedFirebaseUser(fbUser)) {
      onOrdersSnapshot([], {
        active: false,
        uid: null,
        syncedAt: new Date().toISOString(),
      });
      return;
    }

    const uid = sanitizeId(fbUser.uid, 'usr');
    const ordersQuery = query(
      collection(db, 'orders'),
      where('userId', '==', uid),
      limit(50)
    );

    unsubscribeSnapshot = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const list: FirestoreCloudOrderDoc[] = [];
        snapshot.forEach((docSnap) => {
          list.push(docSnap.data() as FirestoreCloudOrderDoc);
        });
        list.sort((a, b) =>
          String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        );
        onOrdersSnapshot(list, {
          active: true,
          uid,
          syncedAt: new Date().toISOString(),
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );
  };

  const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
    attachListenerForUser(fbUser);
  });

  return () => {
    unsubscribeAuth();
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
    }
  };
}

export async function syncManuscriptToCloud(
  manuscript: ManuscriptSubmission,
  attachmentMeta?: {
    attachmentPath?: string;
    attachmentFileName?: string;
    attachmentMimeType?: string;
    attachmentSizeBytes?: number;
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const manuscriptId = sanitizeId(manuscript.id, 'ms');
  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `manuscripts/${manuscriptId}`;
  const payload = buildManuscriptPayload(
    manuscript,
    uid,
    currentUser.email || 'author@akath.in',
    {
      attachmentPath: attachmentMeta?.attachmentPath,
      attachmentFileName: attachmentMeta?.attachmentFileName,
      attachmentMimeType: attachmentMeta?.attachmentMimeType,
    }
  );

  try {
    await setDoc(doc(db, 'manuscripts', manuscriptId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAuthorApplicationToCloud(
  application: AuthorApplicationRecord
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const appId = sanitizeId(application.id, 'authapp');
  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `author_applications/${appId}`;
  const payload = buildAuthorApplicationPayload(
    application,
    uid,
    currentUser.email || 'author@akath.in'
  );

  try {
    await setDoc(doc(db, 'author_applications', appId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAuthorApplicationDecisionToCloud(
  application: AuthorApplicationRecord
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isBootstrappedAdminClient(currentUser)) return;

  const appId = sanitizeId(application.id, 'authapp');
  const path = `author_applications/${appId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'author_applications', appId));
    if (!existingSnap.exists()) return;
    await updateDoc(doc(db, 'author_applications', appId), {
      status:
        application.status === 'approved' || application.status === 'rejected'
          ? application.status
          : 'pending',
      ...(application.moderationNote
        ? { editorialNote: truncateStr(application.moderationNote, 1000) }
        : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncReviewToCloud(
  review: BookReviewRecord
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const reviewId = sanitizeId(review.id, 'rev');
  const uid = sanitizeId(currentUser.uid, 'usr');
  const path = `reviews/${reviewId}`;
  const payload = buildBookReviewPayload(review, uid);

  try {
    await setDoc(doc(db, 'reviews', reviewId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReviewFromCloud(reviewId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return;

  const cleanId = sanitizeId(reviewId, 'rev');
  const path = `reviews/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'reviews', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Admin Cloud CMS Sync Helpers (strictly guarded by isBootstrappedAdminClient / firestore.rules isAdmin())
export async function syncBookToCloud(
  book: BookRecord,
  _authorName?: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isBootstrappedAdminClient(currentUser)) return;

  const bookId = sanitizeId(book.id, 'book');
  const path = `books/${bookId}`;
  const payload = buildBookEditionPayload(book);
  try {
    await setDoc(doc(db, 'books', bookId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncArticleToCloud(article: EditorialArticle): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isBootstrappedAdminClient(currentUser)) return;

  const articleId = sanitizeId(article.id, 'art');
  const path = `articles/${articleId}`;
  const payload = buildEditorialArticlePayload(article);
  try {
    await setDoc(doc(db, 'articles', articleId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSiteConfigToCloud(config: {
  announcementBanner?: string;
  featuredBookId?: string;
  freeShippingThreshold?: number;
  standardShippingFee?: number;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!isBootstrappedAdminClient(currentUser)) return;

  const path = 'site_config/public';
  const payload = buildSiteConfigPayload(config);
  try {
    await setDoc(doc(db, 'site_config', 'public'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudUserBundle(): Promise<{
  profile: Record<string, unknown> | null;
  addresses: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  manuscripts: Record<string, unknown>[];
  cartItems: CartItemInput[];
} | null> {
  const currentUser = auth.currentUser;
  if (!isVerifiedFirebaseUser(currentUser)) return null;

  const uid = sanitizeId(currentUser.uid, 'usr');
  let profile: Record<string, unknown> | null = null;
  const addresses: Record<string, unknown>[] = [];
  const orders: Record<string, unknown>[] = [];
  const manuscripts: Record<string, unknown>[] = [];
  let cartItems: CartItemInput[] = [];

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      profile = userSnap.data() as Record<string, unknown>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  try {
    const addrQ = query(
      collection(db, 'addresses'),
      where('userId', '==', uid),
      limit(20)
    );
    const addrSnaps = await getDocs(addrQ);
    addrSnaps.forEach((docSnap) => {
      addresses.push(docSnap.data() as Record<string, unknown>);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'addresses');
  }

  try {
    const ordQ = query(
      collection(db, 'orders'),
      where('userId', '==', uid),
      limit(50)
    );
    const ordSnaps = await getDocs(ordQ);
    ordSnaps.forEach((docSnap) => {
      orders.push(docSnap.data() as Record<string, unknown>);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }

  try {
    const msQ = query(
      collection(db, 'manuscripts'),
      where('authorUserId', '==', uid),
      limit(30)
    );
    const msSnaps = await getDocs(msQ);
    msSnaps.forEach((docSnap) => {
      manuscripts.push(docSnap.data() as Record<string, unknown>);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'manuscripts');
  }

  try {
    cartItems = await fetchCloudCartSession();
  } catch {
    cartItems = [];
  }

  return { profile, addresses, orders, manuscripts, cartItems };
}

// ============================================================================
// 6. FIREBASE CLOUD STORAGE UPLOADS (MANUSCRIPTS & BOOK COVERS)
// ============================================================================

const ALLOWED_MANUSCRIPT_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
]);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface StorageUploadResult {
  storagePath: string;
  downloadUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export async function uploadManuscriptAttachmentToStorage(
  file: File,
  referenceCode: string
): Promise<StorageUploadResult> {
  if (!ALLOWED_MANUSCRIPT_MIMES.has(file.type)) {
    throw new Error('Only PDF, DOCX, DOC, or TXT manuscript files are permitted.');
  }
  if (file.size <= 0 || file.size > 15 * 1024 * 1024) {
    throw new Error('Manuscript file size must be between 1 byte and 15 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const uid = auth.currentUser?.uid
    ? sanitizeId(auth.currentUser.uid, 'usr')
    : 'guest';
  const cleanRef = sanitizeId(referenceCode || `AKMS-${Date.now()}`, 'AKMS');
  const storagePath = `manuscripts/${uid}/${cleanRef}/${Date.now()}_${safeName}`;
  const fileRef = storageRef(storage, storagePath);
  await uploadBytes(fileRef, file, {
    contentType: file.type,
    customMetadata: {
      referenceCode: cleanRef,
      originalName: safeName,
    },
  });
  // Intentionally avoid getDownloadURL() on private author manuscripts so permanent
  // bearer URLs bypassing Storage Security Rules are never minted client-side.
  return {
    storagePath,
    downloadUrl: '',
    fileName: safeName,
    mimeType: file.type,
    sizeBytes: file.size,
  };
}

export async function uploadBookCoverToStorage(
  file: File,
  bookId: string
): Promise<StorageUploadResult> {
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    throw new Error('Only JPEG, PNG, or WebP book cover images are permitted.');
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Book cover image must be under 5 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 100);
  const cleanBookId = sanitizeId(bookId || 'book', 'book');
  const storagePath = `covers/${cleanBookId}/${Date.now()}_${safeName}`;
  const fileRef = storageRef(storage, storagePath);
  const snap = await uploadBytes(fileRef, file, { contentType: file.type });
  const downloadUrl = await getDownloadURL(snap.ref);
  return {
    storagePath,
    downloadUrl,
    fileName: safeName,
    mimeType: file.type,
    sizeBytes: file.size,
  };
}

// ============================================================================
// 7. UNIFIED FIREBASE AUTH WORKFLOWS (GOOGLE, EMAIL/PASSWORD, PHONE OTP)
// ============================================================================

export interface GoogleAuthResult {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  idToken: string;
}

export async function signInWithGooglePopup(): Promise<GoogleAuthResult> {
  const credential = await signInWithPopup(auth, googleProvider);
  const fbUser: FirebaseUser = credential.user;
  const idToken = await fbUser.getIdToken();
  const email = (fbUser.email || '').trim().toLowerCase();
  const name = (
    fbUser.displayName ||
    email.split('@')[0] ||
    'Akath Reader'
  ).trim();

  return {
    uid: fbUser.uid,
    email,
    name,
    emailVerified: Boolean(fbUser.emailVerified),
    idToken,
  };
}

export async function signInWithEmailPasswordFirebase(
  email: string,
  password: string
): Promise<GoogleAuthResult> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const fbUser = credential.user;
  const idToken = await fbUser.getIdToken();
  return {
    uid: fbUser.uid,
    email: (fbUser.email || email).trim().toLowerCase(),
    name: fbUser.displayName || email.split('@')[0] || 'Akath Reader',
    emailVerified: Boolean(fbUser.emailVerified),
    idToken,
  };
}

export async function registerWithEmailPasswordFirebase(
  name: string,
  email: string,
  password: string
): Promise<GoogleAuthResult> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );
  const fbUser = credential.user;
  if (name.trim()) {
    await updateProfile(fbUser, { displayName: name.trim() });
  }
  try {
    await sendEmailVerification(fbUser);
  } catch {
    // Non-blocking if email verification delivery is throttled
  }
  const idToken = await fbUser.getIdToken();
  return {
    uid: fbUser.uid,
    email: (fbUser.email || email).trim().toLowerCase(),
    name: name.trim() || email.split('@')[0] || 'Akath Reader',
    emailVerified: Boolean(fbUser.emailVerified),
    idToken,
  };
}

export async function sendFirebasePhoneOtp(
  phone10: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  const clean10 = phone10.replace(/\D/g, '').slice(-10);
  if (!INDIAN_PHONE_PATTERN.test(clean10)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
    size: 'invisible',
  });
  return signInWithPhoneNumber(auth, `+91${clean10}`, verifier);
}

export async function signOutFirebaseClient(): Promise<void> {
  try {
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
  } catch {
    // Ignore sign-out errors if no active Firebase client session
  }
}

export { onAuthStateChanged };
export type { FirebaseUser, ConfirmationResult };
