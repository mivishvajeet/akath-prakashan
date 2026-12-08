import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useTransition,
  lazy,
  Suspense,
} from 'react';
import {
  BookRecord,
  AuthorRecord,
  EditorialArticle,
  FirstPageExcerpt,
  ReadingList,
  CartItemInput,
  CartQuoteResponse,
  OrderRecord,
  ManuscriptSubmission,
  PublicUserProfile,
} from './types/publishing';
import { LanguageContext, TRANSLATIONS } from './i18n/translations';
import { AppLanguage } from './utils/validation';
import {
  getGitHubPagesBasePath,
  normalizeAppRoutePath,
  getStaticBooks,
  getStaticAuthors,
  getStaticArticles,
  getStaticExcerpts,
  getStaticReadingLists,
  withResolvedBookAssets,
  withResolvedExcerptAssets,
} from './utils/githubPagesAdapter';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomeView } from './views/HomeView';
import { authFetch, setAuthSessionTokens } from './utils/authSession';
import { syncRouteSeoMetadata } from './utils/seoManager';

// Shared dynamic chunk loaders for route-based code splitting + hover/focus prefetching
const loadSearchModal = () => import('./components/SearchModal');
const loadMiniCartDrawer = () => import('./components/MiniCartDrawer');
const loadAuthAndRoleViews = () => import('./views/AuthAndRoleViews');
const loadBooksAndStoreView = () => import('./views/BooksAndStoreView');
const loadVachankattaView = () => import('./views/VachankattaView');
const loadPublishingHouseViews = () => import('./views/PublishingHouseViews');
const loadCommerceAndPolicyViews = () => import('./views/CommerceAndPolicyViews');
const loadAdminAndAuditViews = () => import('./views/AdminAndAuditViews');

const SearchModal = lazy(() =>
  loadSearchModal().then((m) => ({ default: m.SearchModal }))
);
const MiniCartDrawer = lazy(() =>
  loadMiniCartDrawer().then((m) => ({ default: m.MiniCartDrawer }))
);
const AuthPageView = lazy(() =>
  loadAuthAndRoleViews().then((m) => ({ default: m.AuthPageView }))
);
const ReaderAccountView = lazy(() =>
  loadAuthAndRoleViews().then((m) => ({ default: m.ReaderAccountView }))
);
const AuthorPortalView = lazy(() =>
  loadAuthAndRoleViews().then((m) => ({ default: m.AuthorPortalView }))
);
const BooksCatalogueView = lazy(() =>
  loadBooksAndStoreView().then((m) => ({ default: m.BooksCatalogueView }))
);
const BookDetailView = lazy(() =>
  loadBooksAndStoreView().then((m) => ({ default: m.BookDetailView }))
);
const VachankattaHubView = lazy(() =>
  loadVachankattaView().then((m) => ({ default: m.VachankattaHubView }))
);
const ArticleDetailView = lazy(() =>
  loadVachankattaView().then((m) => ({ default: m.ArticleDetailView }))
);
const AuthorsListView = lazy(() =>
  loadPublishingHouseViews().then((m) => ({ default: m.AuthorsListView }))
);
const AuthorDetailView = lazy(() =>
  loadPublishingHouseViews().then((m) => ({ default: m.AuthorDetailView }))
);
const AboutAkathView = lazy(() =>
  loadPublishingHouseViews().then((m) => ({ default: m.AboutAkathView }))
);
const SubmitManuscriptView = lazy(() =>
  loadPublishingHouseViews().then((m) => ({ default: m.SubmitManuscriptView }))
);
const ContactView = lazy(() =>
  loadPublishingHouseViews().then((m) => ({ default: m.ContactView }))
);
const CartView = lazy(() =>
  loadCommerceAndPolicyViews().then((m) => ({ default: m.CartView }))
);
const CheckoutView = lazy(() =>
  loadCommerceAndPolicyViews().then((m) => ({ default: m.CheckoutView }))
);
const OrderTrackingView = lazy(() =>
  loadCommerceAndPolicyViews().then((m) => ({ default: m.OrderTrackingView }))
);
const PolicyDocumentView = lazy(() =>
  loadCommerceAndPolicyViews().then((m) => ({ default: m.PolicyDocumentView }))
);
const AdminDashboardView = lazy(() =>
  loadAdminAndAuditViews().then((m) => ({ default: m.AdminDashboardView }))
);
const TechnicalAuditView = lazy(() =>
  loadAdminAndAuditViews().then((m) => ({ default: m.TechnicalAuditView }))
);

function prefetchRouteChunk(path: string) {
  const clean = normalizeAppRoutePath((path || '/').split('?')[0]);
  if (clean === '/' || clean === '') return;
  if (clean.startsWith('/books')) {
    void loadBooksAndStoreView();
  } else if (clean.startsWith('/vachankatta')) {
    void loadVachankattaView();
  } else if (
    clean.startsWith('/authors') ||
    clean === '/about' ||
    clean === '/submit-manuscript' ||
    clean === '/contact'
  ) {
    void loadPublishingHouseViews();
  } else if (
    clean === '/cart' ||
    clean === '/checkout' ||
    clean === '/track-order' ||
    clean.startsWith('/policies/') ||
    clean === '/privacy' ||
    clean === '/terms' ||
    clean === '/shipping-returns'
  ) {
    if (clean === '/cart') {
      void loadMiniCartDrawer();
    }
    void loadCommerceAndPolicyViews();
  } else if (clean.startsWith('/admin') || clean === '/audit') {
    void loadAdminAndAuditViews();
  } else if (
    clean === '/login' ||
    clean === '/register' ||
    clean === '/forgot-password' ||
    clean === '/reset-password' ||
    clean === '/verify-email' ||
    clean.startsWith('/account') ||
    clean.startsWith('/author')
  ) {
    void loadAuthAndRoleViews();
  }
}


const CART_STORAGE_KEY = 'akath_cart_v1';
const LANG_STORAGE_KEY = 'akath_lang_v2';

function loadInitialCart(): CartItemInput[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.bookId === 'string' &&
        typeof item.quantity === 'number' &&
        item.quantity >= 1
    );
  } catch {
    return [];
  }
}

function loadInitialLang(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'mr' ? 'mr' : 'en';
  } catch {
    return 'en';
  }
}

export default function App() {
  const [lang, setLangState] = useState<AppLanguage>(loadInitialLang);
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizeAppRoutePath(window.location.pathname)
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const handleOpenMiniCart = useCallback(() => {
    setRecentlyAddedBookId(null);
    setMiniCartOpen(true);
  }, []);
  const handleCloseMiniCart = useCallback(() => setMiniCartOpen(false), []);

  // Global Cmd+K / Ctrl+K shortcut for keyboard-only search opening/closing
  useEffect(() => {
    const handleGlobalSearchShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalSearchShortcut);
    return () => window.removeEventListener('keydown', handleGlobalSearchShortcut);
  }, []);

  // Authentication & Session state
  const [authUser, setAuthUser] = useState<PublicUserProfile | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  // Prevent a slow initial /api/auth/me response from overwriting a newer login/logout.
  const authSessionRevisionRef = useRef(0);

  const [books, setBooks] = useState<BookRecord[]>(() => getStaticBooks());
  const [authors, setAuthors] = useState<AuthorRecord[]>(() => getStaticAuthors());
  const [articles, setArticles] = useState<EditorialArticle[]>(() => getStaticArticles());
  const [excerpts, setExcerpts] = useState<FirstPageExcerpt[]>(() => getStaticExcerpts());
  const [readingLists, setReadingLists] = useState<ReadingList[]>(() =>
    getStaticReadingLists()
  );

  const [cartItems, setCartItems] = useState<CartItemInput[]>(loadInitialCart);
  const [cartQuote, setCartQuote] = useState<CartQuoteResponse | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [recentlyAddedBookId, setRecentlyAddedBookId] = useState<string | null>(null);
  const [isImmersiveNavHidden, setIsImmersiveNavHidden] = useState(false);
  const [isRoutePending, startRouteTransition] = useTransition();

  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const addedToastTimerRef = useRef<number | null>(null);

  // Sync HTML lang attribute and localStorage when language changes
  const setLang = useCallback((nextLang: AppLanguage) => {
    setLangState(nextLang);
    document.documentElement.lang = nextLang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Synchronize per-route SEO title, OpenGraph/Twitter tags, canonical URL, and Schema.org JSON-LD
  useEffect(() => {
    syncRouteSeoMetadata({
      path: currentPath,
      books,
      authors,
      articles,
      lang,
    });
  }, [currentPath, books, authors, articles, lang]);

  // History popstate listener with smooth scroll-position restoration
  useEffect(() => {
    const onPopState = () => {
      const nextRoute = normalizeAppRoutePath(window.location.pathname);
      startRouteTransition(() => {
        setCurrentPath(nextRoute);
        setIsImmersiveNavHidden(false);
      });
      const savedY = scrollPositionsRef.current.get(nextRoute) ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string) => {
    const [rawPathname, queryPart] = (path || '/').split('?');
    const normalizedRoute = normalizeAppRoutePath(rawPathname);
    // Preserve current scroll position for back/forward navigation
    scrollPositionsRef.current.set(currentPathRef.current, window.scrollY || 0);

    const base = getGitHubPagesBasePath();
    const fullPathname =
      base && normalizedRoute === '/'
        ? `${base}/`
        : base
          ? `${base}${normalizedRoute}`
          : normalizedRoute;
    const fullHistoryUrl = queryPart ? `${fullPathname}?${queryPart}` : fullPathname;
    window.history.pushState({}, '', fullHistoryUrl);
    startRouteTransition(() => {
      setCurrentPath(normalizedRoute);
      setIsImmersiveNavHidden(false);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSearch = useCallback(() => {
    void loadSearchModal();
    setSearchOpen(true);
  }, []);

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
  }, []);

  // Fetch initial publishing bootstrap data
  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.books) && data.books.length > 0) {
          setBooks(data.books.map(withResolvedBookAssets));
        }
        if (Array.isArray(data.authors) && data.authors.length > 0) {
          setAuthors(data.authors);
        }
        if (Array.isArray(data.articles)) {
          setArticles(data.articles);
        }
        if (Array.isArray(data.excerpts)) {
          setExcerpts(data.excerpts.map(withResolvedExcerptAssets));
        }
        if (Array.isArray(data.readingLists)) {
          setReadingLists(data.readingLists);
        }
      }
    } catch {
      // Static fallback already initialized via getStaticBooks(), etc.
    }
  }, []);

  // Fetch current authenticated user session on mount
  const fetchAuthSession = useCallback(async () => {
    const requestRevision = authSessionRevisionRef.current;
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        // Ignore stale bootstrap responses after a newer auth action has completed.
        if (requestRevision !== authSessionRevisionRef.current) return;
        setAuthUser(data.user || null);
        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
      }
    } catch {
      // Ignore network error
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
    fetchAuthSession();
  }, [fetchBootstrap, fetchAuthSession]);

  const handleAuthSuccess = useCallback(
    (payload: {
      user: PublicUserProfile;
      sessionToken?: string | null;
      csrfToken: string | null;
      mergedCart?: CartItemInput[];
      redirectTo?: string;
    }) => {
      authSessionRevisionRef.current += 1;
      if (payload.sessionToken !== undefined) {
        setAuthSessionTokens(payload.sessionToken, payload.csrfToken);
      }
      setAuthUser(payload.user);
      setCsrfToken(payload.csrfToken);
      if (Array.isArray(payload.mergedCart) && payload.mergedCart.length > 0) {
        setCartItems(payload.mergedCart);
      }
      navigate(payload.redirectTo || '/account');
    },
    [navigate]
  );

  const handleQuickPersonaSwitch = useCallback(
    async (
      persona: 'reader' | 'author' | 'admin' | 'guest',
      targetPath?: string
    ) => {
      if (persona === 'guest') {
        authSessionRevisionRef.current += 1;
        setAuthSessionTokens(null, null);
        setAuthUser(null);
        setCsrfToken(null);
        navigate(targetPath || '/');
        return;
      }
      try {
        const res = await fetch('/api/auth/sandbox-persona', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ persona }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.user) {
            authSessionRevisionRef.current += 1;
            setAuthSessionTokens(
              data.sessionToken || null,
              data.csrfToken || null
            );
            setAuthUser(data.user);
            setCsrfToken(data.csrfToken || null);
            if (Array.isArray(data.mergedCart) && data.mergedCart.length > 0) {
              setCartItems(data.mergedCart);
            }
            navigate(targetPath || data.redirectTo || '/account');
          }
        }
      } catch {
        // Ignore network error
      }
    },
    [navigate]
  );

  const handleLogout = useCallback(async () => {
    try {
      await Promise.allSettled([
        authFetch(
          '/api/auth/logout',
          {
            method: 'POST',
          },
          csrfToken
        ),
        import('./firebase/client').then((m) => m.signOutFirebaseClient()),
      ]);
    } finally {
      authSessionRevisionRef.current += 1;
      setAuthSessionTokens(null, null);
      setAuthUser(null);
      setCsrfToken(null);
      navigate('/');
    }
  }, [csrfToken, navigate]);

  // Persist cartItems to localStorage, compute instant 0ms client quote, and sync authoritative server quote
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage errors
    }

    if (books.length > 0) {
      const mergedMap = new Map<string, number>();
      for (const entry of cartItems) {
        if (!entry || typeof entry.bookId !== 'string') continue;
        const qty = Math.floor(Number(entry.quantity) || 0);
        if (qty <= 0) continue;
        mergedMap.set(entry.bookId, (mergedMap.get(entry.bookId) || 0) + qty);
      }

      const instantLines: CartQuoteResponse['items'] = [];
      const warnings: string[] = [];

      for (const [bookId, requestedQty] of mergedMap.entries()) {
        const book = books.find((b) => b.id === bookId);
        if (!book) continue;
        const maxAllowed = Math.min(book.stock, 20);
        if (maxAllowed <= 0) continue;
        const approvedQty = Math.min(requestedQty, maxAllowed);
        const author = authors.find((a) => a.id === book.authorId);
        instantLines.push({
          bookId: book.id,
          slug: book.slug,
          title: book.title,
          authorName: author?.name || 'अकथ प्रकाशन',
          format: book.format,
          unitPrice: book.price,
          requestedQuantity: requestedQty,
          approvedQuantity: approvedQty,
          availableStock: book.stock,
          lineTotal: book.price * approvedQty,
          stockWarning:
            requestedQty > approvedQty
              ? lang === 'mr'
                ? `उपलब्ध साठ्यानुसार संख्या ${approvedQty} वर मर्यादित केली आहे.`
                : `Quantity capped at ${approvedQty} based on available stock.`
              : undefined,
        });
      }

      const subtotal = instantLines.reduce((acc, l) => acc + l.lineTotal, 0);
      const freeShippingThreshold = 600;
      const shippingCost =
        subtotal === 0 ? 0 : subtotal >= freeShippingThreshold ? 0 : 45;
      const grandTotal = subtotal + shippingCost;

      setCartQuote({
        items: instantLines,
        subtotal,
        discountAmount: 0,
        shippingCost,
        shippingRuleNote:
          subtotal >= freeShippingThreshold
            ? lang === 'mr'
              ? '₹६००+ ऑर्डरवर मोफत वितरण लागू'
              : 'Free India Post shipping applied on ₹600+ orders'
            : lang === 'mr'
            ? '₹६०० खालील ऑर्डरसाठी ₹४५ स्पीड पोस्ट शुल्क'
            : '₹45 India Post dispatch fee on orders below ₹600',
        grandTotal,
        currency: 'INR',
        isValidForCheckout: instantLines.length > 0,
        validationMessages: warnings,
      });
    }

    // Skip redundant /api/cart/quote network request when cart is empty (0ms client quote already set)
    if (cartItems.length === 0) {
      setLoadingQuote(false);
      return;
    }

    let cancelled = false;
    const syncCartQuote = async () => {
      setLoadingQuote(true);
      try {
        const res = await fetch('/api/cart/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: cartItems, lang }),
        });
        if (res.ok && !cancelled) {
          const quote: CartQuoteResponse = await res.json();
          setCartQuote(quote);
        }
      } finally {
        if (!cancelled) setLoadingQuote(false);
      }
    };

    syncCartQuote();
    return () => {
      cancelled = true;
    };
  }, [cartItems, lang, books, authors]);

  // Debounced cloud cart synchronization to Firestore /cart_sessions/{uid}
  useEffect(() => {
    if (!authUser) return;
    const timer = window.setTimeout(() => {
      void import('./firebase/client')
        .then((m) => m.syncCartSessionToCloud(cartItems))
        .catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authUser, cartItems]);

  // Add to cart (merges quantities if already present, respects available stock, cancels stale toast timer)
  const handleAddToCart = useCallback(
    (bookId: string, addQty = 1) => {
      const qtyToAdd = Math.max(1, Math.floor(addQty));
      setCartItems((prev) => {
        const existingIndex = prev.findIndex((item) => item.bookId === bookId);
        const book = books.find((b) => b.id === bookId);
        const maxStock = book ? Math.min(book.stock, 20) : 20;
        if (maxStock <= 0) return prev;

        if (existingIndex > -1) {
          const updated = [...prev];
          const nextQty = Math.min(maxStock, updated[existingIndex].quantity + qtyToAdd);
          updated[existingIndex] = { bookId, quantity: nextQty };
          return updated;
        }
        return [...prev, { bookId, quantity: Math.min(maxStock, qtyToAdd) }];
      });

      setRecentlyAddedBookId(bookId);
      if (addedToastTimerRef.current !== null) {
        window.clearTimeout(addedToastTimerRef.current);
      }
      addedToastTimerRef.current = window.setTimeout(() => {
        addedToastTimerRef.current = null;
        setRecentlyAddedBookId((curr) => (curr === bookId ? null : curr));
      }, 4200);
    },
    [books]
  );

  const handleAddSingleToCart = useCallback(
    (bookId: string) => handleAddToCart(bookId, 1),
    [handleAddToCart]
  );

  // Update quantity in cart (strictly >= 1; removal uses handleRemoveCartItem)
  const handleUpdateCartQuantity = useCallback(
    (bookId: string, newQuantity: number) => {
      if (newQuantity < 1) return;
      setCartItems((prev) =>
        prev.map((item) =>
          item.bookId === bookId
            ? { ...item, quantity: Math.max(1, Math.floor(newQuantity)) }
            : item
        )
      );
    },
    []
  );

  const handleRemoveCartItem = useCallback((bookId: string) => {
    setCartItems((prev) => prev.filter((item) => item.bookId !== bookId));
  }, []);

  const handleClearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  // Excerpt reaction handler
  const handleReactExcerpt = async (
    excerptId: string,
    reactionType: 'readMore' | 'struckByLine' | 'wantContext'
  ) => {
    const res = await fetch(`/api/excerpts/${excerptId}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reactionType }),
    });
    if (res.ok) {
      const data = await res.json();
      setExcerpts((prev) =>
        prev.map((ex) =>
          ex.id === excerptId ? { ...ex, reactions: data.reactions } : ex
        )
      );
    }
  };

  // Place Order handler
  const handlePlaceOrder = async (payload: {
    idempotencyKey: string;
    customer: OrderRecord['customer'];
    paymentMethod: OrderRecord['paymentMethod'];
  }) => {
    const res = await authFetch(
      '/api/orders',
      {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          items: cartItems,
          lang,
        }),
      },
      csrfToken
    );
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: data.error,
        fieldErrors: data.fieldErrors,
      };
    }
    try {
      const { syncOrderToCloud } = await import('./firebase/client');
      await syncOrderToCloud(data.order as OrderRecord);
    } catch {
      // Non-blocking cloud sync fallback
    }
    return { ok: true, order: data.order as OrderRecord };
  };

  // Verify Order Payment handler (calls server-side ownership-verified & HMAC-signed checkout endpoint)
  const handleVerifyPayment = async (
    orderId: string,
    outcome: 'success' | 'failed',
    guestAccessToken?: string
  ) => {
    const res = await authFetch(
      `/api/orders/${orderId}/checkout-payment`,
      {
        method: 'POST',
        headers: {
          ...(guestAccessToken
            ? { 'X-Guest-Access-Token': guestAccessToken }
            : {}),
        },
        body: JSON.stringify({ outcome, lang, guestAccessToken }),
      },
      csrfToken
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error };
    }
    if (outcome === 'success') {
      setCartItems([]);
      try {
        const { syncOrderToCloud } = await import('./firebase/client');
        await syncOrderToCloud(data.order as OrderRecord);
      } catch {
        // Non-blocking cloud sync fallback
      }
      await fetchBootstrap();
    }
    return { ok: true, order: data.order as OrderRecord };
  };

  // Order lookup handler
  const handleLookupOrder = async (orderNumber: string, contact: string) => {
    const params = new URLSearchParams({ orderNumber, contact, lang });
    const res = await fetch(`/api/orders/lookup?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error };
    }
    return { ok: true, order: data.order as OrderRecord };
  };

  // Memoized Newsletter subscription handler (preserves React.memo on Footer)
  const handleSubscribeNewsletter = useCallback(
    async (email: string, name?: string) => {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          consentConfirmed: true,
          source: currentPathRef.current,
          lang,
        }),
      });
      const data = await res.json();
      return {
        ok: res.ok,
        message: data.message || data.error || '',
      };
    },
    [lang]
  );

  // Manuscript submission handler
  const handleSubmitManuscript = async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/manuscripts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, lang }),
    });
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: data.error,
        fieldErrors: data.fieldErrors,
      };
    }
    try {
      const { syncManuscriptToCloud } = await import('./firebase/client');
      await syncManuscriptToCloud(data.submission as ManuscriptSubmission);
    } catch {
      // Non-blocking cloud sync fallback
    }
    return { ok: true, submission: data.submission as ManuscriptSubmission };
  };

  // Contact submission handler
  const handleSubmitContact = async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, lang }),
    });
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: data.error,
        fieldErrors: data.fieldErrors,
      };
    }
    return { ok: true, message: data.message, inquiry: data.inquiry };
  };

  const totalCartCount = cartQuote
    ? cartQuote.items.reduce((sum, l) => sum + l.approvedQuantity, 0)
    : cartItems.reduce((sum, i) => sum + i.quantity, 0);

  // Route matching
  const renderMainView = () => {

    // 1. Authentication Views (/login, /register, /forgot-password, /reset-password, /verify-email)
    const authModes: Record<
      string,
      'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email'
    > = {
      '/login': 'login',
      '/register': 'register',
      '/forgot-password': 'forgot-password',
      '/reset-password': 'reset-password',
      '/verify-email': 'verify-email',
    };

    if (authModes[currentPath]) {
      const searchParams = new URLSearchParams(window.location.search);
      const redirectParam = searchParams.get('redirect') || undefined;
      return (
        <AuthPageView
          initialMode={authModes[currentPath]}
          redirectPath={redirectParam}
          guestCart={cartItems}
          onAuthSuccess={handleAuthSuccess}
          onNavigate={navigate}
        />
      );
    }

    // 2. Reader Account Routes (/account, /account/orders, /account/wishlist, /account/addresses, /account/security)
    if (currentPath === '/account' || currentPath.startsWith('/account/')) {
      if (!authUser) {
        return (
          <AuthPageView
            initialMode="login"
            redirectPath={currentPath}
            guestCart={cartItems}
            onAuthSuccess={handleAuthSuccess}
            onNavigate={navigate}
          />
        );
      }
      const sub = currentPath.replace('/account', '').replace(/^\//, '');
      const validTabs = ['profile', 'orders', 'wishlist', 'addresses', 'security'];
      const tab = (validTabs.includes(sub) ? sub : 'profile') as
        | 'profile'
        | 'orders'
        | 'wishlist'
        | 'addresses'
        | 'security';

      return (
        <ReaderAccountView
          user={authUser}
          csrfToken={csrfToken}
          activeSubTab={tab}
          books={books}
          authors={authors}
          onUserUpdated={setAuthUser}
          onLogout={handleLogout}
          onNavigate={navigate}
          onAddToCart={(id, qty) => handleAddToCart(id, qty || 1)}
        />
      );
    }

    // 3. Author Portal & Author Application Routes (/author/apply, /author/dashboard, /author/books)
    if (currentPath === '/author' || currentPath.startsWith('/author/')) {
      if (!authUser) {
        return (
          <AuthPageView
            initialMode="login"
            redirectPath={currentPath}
            guestCart={cartItems}
            onAuthSuccess={handleAuthSuccess}
            onNavigate={navigate}
          />
        );
      }
      const sub = currentPath.replace('/author', '').replace(/^\//, '');
      const mode: 'apply' | 'dashboard' | 'books' =
        sub === 'apply' ? 'apply' : sub === 'books' ? 'books' : 'dashboard';

      return (
        <AuthorPortalView
          user={authUser}
          csrfToken={csrfToken}
          subRoute={mode}
          onNavigate={navigate}
          onRefreshCatalog={fetchBootstrap}
        />
      );
    }

    // 4. Administrator Routes (/admin, /admin/users, /admin/books, /admin/orders)
    if (currentPath === '/admin' || currentPath.startsWith('/admin/')) {
      const sub = currentPath.replace('/admin', '').replace(/^\//, '');
      const validAdminRoutes = [
        'overview',
        'users',
        'authors',
        'books',
        'orders',
        'audit',
      ];
      const adminSubRoute = (
        validAdminRoutes.includes(sub) ? sub : 'overview'
      ) as 'overview' | 'users' | 'authors' | 'books' | 'orders' | 'audit';

      return (
        <AdminDashboardView
          user={authUser}
          csrfToken={csrfToken}
          activeSubRoute={adminSubRoute}
          onNavigate={navigate}
          onRefreshBootstrap={fetchBootstrap}
          onQuickPersonaSwitch={handleQuickPersonaSwitch}
        />
      );
    }

    if (currentPath === '/' || currentPath === '') {
      return (
        <HomeView
          books={books}
          authors={authors}
          articles={articles}
          excerpts={excerpts}
          onNavigate={navigate}
          onAddToCart={handleAddSingleToCart}
          recentlyAddedBookId={recentlyAddedBookId}
        />
      );
    }

    if (currentPath === '/books') {
      return (
        <BooksCatalogueView
          books={books}
          authors={authors}
          excerpts={excerpts}
          onNavigate={navigate}
          onAddToCart={handleAddToCart}
          recentlyAddedBookId={recentlyAddedBookId}
        />
      );
    }

    if (currentPath.startsWith('/books/')) {
      const slug = currentPath.replace('/books/', '').trim();
      const book = books.find((b) => b.slug === slug || b.id === slug);
      if (book) {
        const author = authors.find((a) => a.id === book.authorId);
        return (
          <BookDetailView
            book={book}
            author={author}
            allBooks={books}
            allAuthors={authors}
            excerpts={excerpts}
            articles={articles}
            onNavigate={navigate}
            onAddToCart={handleAddToCart}
            recentlyAddedBookId={recentlyAddedBookId}
            user={authUser}
            csrfToken={csrfToken}
            onUpdateUser={setAuthUser}
          />
        );
      }
      // Category fallback
      return (
        <BooksCatalogueView
          books={books}
          authors={authors}
          excerpts={excerpts}
          initialCategory={slug}
          onNavigate={navigate}
          onAddToCart={handleAddToCart}
          recentlyAddedBookId={recentlyAddedBookId}
        />
      );
    }

    if (currentPath === '/vachankatta' || currentPath.startsWith('/vachankatta/')) {
      const sub = currentPath.replace('/vachankatta', '').replace(/^\//, '');
      const categorySlugs = [
        'articles',
        'reviews',
        'interviews',
        'first-page',
        'reading-lists',
        'literary-world',
      ];
      if (!sub || categorySlugs.includes(sub)) {
        return (
          <VachankattaHubView
            articles={articles}
            excerpts={excerpts}
            readingLists={readingLists}
            books={books}
            authors={authors}
            activeSubRoute={sub || 'all'}
            onNavigate={navigate}
            onAddToCart={(id) => handleAddToCart(id, 1)}
            onReactExcerpt={handleReactExcerpt}
            recentlyAddedBookId={recentlyAddedBookId}
          />
        );
      }

      const matchedArticle = articles.find((a) => a.slug === sub || a.id === sub);
      if (matchedArticle) {
        return (
          <ArticleDetailView
            article={matchedArticle}
            allBooks={books}
            allAuthors={authors}
            allArticles={articles}
            onNavigate={navigate}
            onAddToCart={(id) => handleAddToCart(id, 1)}
            onImmersiveChange={setIsImmersiveNavHidden}
          />
        );
      }
    }

    if (currentPath === '/authors') {
      return <AuthorsListView authors={authors} books={books} onNavigate={navigate} />;
    }

    if (currentPath.startsWith('/authors/')) {
      const slug = currentPath.replace('/authors/', '').trim();
      const author = authors.find((a) => a.slug === slug || a.id === slug);
      if (author) {
        return (
          <AuthorDetailView
            author={author}
            books={books}
            articles={articles}
            onNavigate={navigate}
            onAddToCart={(id) => handleAddToCart(id, 1)}
            recentlyAddedBookId={recentlyAddedBookId}
          />
        );
      }
    }

    if (currentPath === '/about') {
      return <AboutAkathView onNavigate={navigate} />;
    }

    if (currentPath === '/submit-manuscript') {
      return <SubmitManuscriptView onSubmitManuscript={handleSubmitManuscript} />;
    }

    if (currentPath === '/contact') {
      return <ContactView onSubmitContact={handleSubmitContact} onNavigate={navigate} />;
    }

    if (currentPath === '/cart') {
      return (
        <CartView
          cartQuote={cartQuote}
          loadingQuote={loadingQuote}
          allBooks={books}
          allAuthors={authors}
          onUpdateQuantity={handleUpdateCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onAddToCart={handleAddToCart}
          onNavigate={navigate}
        />
      );
    }

    if (currentPath === '/checkout') {
      return (
        <CheckoutView
          cartQuote={cartQuote}
          onPlaceOrder={handlePlaceOrder}
          onVerifyPayment={handleVerifyPayment}
          onNavigate={navigate}
        />
      );
    }

    if (currentPath === '/track-order') {
      return <OrderTrackingView onLookupOrder={handleLookupOrder} />;
    }

    if (
      currentPath.startsWith('/policies/') ||
      currentPath === '/privacy' ||
      currentPath === '/terms' ||
      currentPath === '/shipping-returns'
    ) {
      const pType = (
        currentPath.startsWith('/policies/')
          ? currentPath.replace('/policies/', '')
          : currentPath.replace(/^\//, '')
      ) as 'privacy' | 'terms' | 'shipping-returns';
      return <PolicyDocumentView policyType={pType} onNavigate={navigate} />;
    }

    if (currentPath === '/audit') {
      return <TechnicalAuditView />;
    }

    // 404 Not Found
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="type-page-heading text-[#252832]">
          {lang === 'mr' ? 'हे पान सापडले नाही (४०४)' : 'Page Not Found (404)'}
        </h1>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="px-6 py-3 rounded-xl bg-[#EF6855] hover:bg-[#DE5542] text-[#FFFDF7] text-[15px] font-semibold transition-colors"
        >
          {lang === 'mr' ? 'मुख्यपृष्ठावर जा' : 'Return Home'}
        </button>
      </div>
    );
  };

  const languageContextValue = useMemo(
    () => ({
      lang,
      setLang,
      t: TRANSLATIONS[lang],
    }),
    [lang, setLang]
  );

  return (
    <LanguageContext.Provider value={languageContextValue}>
      <div className="min-h-screen flex flex-col bg-[#FAF7F0] text-[#1C1917]">
        {/* Subtle 2px Editorial Progress Hairline During On-Demand Chunk Transitions */}
        {isRoutePending && (
          <div
            aria-hidden="true"
            className="fixed top-0 inset-x-0 h-[2px] z-[120] bg-[#172C68]/20 overflow-hidden pointer-events-none"
          >
            <div className="h-full w-1/3 bg-[#172C68] akath-route-progress" />
          </div>
        )}

        <Navbar
          currentPath={currentPath}
          onNavigate={navigate}
          onPrefetchRoute={prefetchRouteChunk}
          cartCount={totalCartCount}
          onOpenSearch={handleOpenSearch}
          onOpenMiniCart={handleOpenMiniCart}
          user={authUser}
          onLogout={handleLogout}
          onQuickPersonaSwitch={handleQuickPersonaSwitch}
          immersiveHidden={isImmersiveNavHidden}
        />

        <main id="main-content" className="flex-1">
          <Suspense
            fallback={
              <div
                aria-busy="true"
                className="min-h-[60vh] bg-[#FAF7F0] flex items-center justify-center"
              >
                <span className="h-5 w-5 rounded-full border-2 border-[#172C68]/25 border-t-[#172C68] animate-spin" />
              </div>
            }
          >
            {renderMainView()}
          </Suspense>
        </main>

        <Footer
          onNavigate={navigate}
          onSubscribeNewsletter={handleSubscribeNewsletter}
        />

        {searchOpen && (
          <Suspense fallback={null}>
            <SearchModal
              isOpen={searchOpen}
              onClose={handleCloseSearch}
              books={books}
              authors={authors}
              articles={articles}
              onNavigate={navigate}
            />
          </Suspense>
        )}

        {miniCartOpen && (
          <Suspense fallback={null}>
            <MiniCartDrawer
              isOpen={miniCartOpen}
              onClose={handleCloseMiniCart}
              cartItems={cartItems}
              cartQuote={cartQuote}
              books={books}
              onUpdateQuantity={handleUpdateCartQuantity}
              onRemoveItem={handleRemoveCartItem}
              onNavigate={navigate}
            />
          </Suspense>
        )}

        {/* Interactive Added-to-Bag Floating Mini-Cart Notification Bar */}
        {recentlyAddedBookId && !miniCartOpen && currentPath !== '/cart' && currentPath !== '/checkout' && (() => {
          const addedBook = books.find((b) => b.id === recentlyAddedBookId);
          if (!addedBook) return null;
          const itemInCart = cartItems.find((i) => i.bookId === recentlyAddedBookId);
          const subtotal = cartQuote?.subtotal ?? 0;
          return (
            <div
              role="status"
              aria-live="polite"
              data-testid="added-to-cart-toast-bar"
              className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[420px] z-50 rounded-2xl bg-[#152354] text-[#FFFDF7] border border-[#FFD966]/45 shadow-[0_20px_50px_-12px_rgba(18,19,22,0.55)] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#FFD966]">
                    {lang === 'mr' ? '✓ पिशवीत समाविष्ट केले' : '✓ Added to Your Book Bag'}
                  </p>
                  <p className="font-serif text-[16px] font-bold text-[#FFFDF7] leading-snug">
                    {addedBook.title}
                  </p>
                  <p className="text-[12.5px] text-[#FFFDF7]/80">
                    {lang === 'mr'
                      ? `या पुस्तकाच्या प्रती: ${itemInCart?.quantity || 1} · एकूण पिशवी (${totalCartCount}): ₹${subtotal}`
                      : `Qty in bag: ${itemInCart?.quantity || 1} · Bag Subtotal (${totalCartCount}): ₹${subtotal}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRecentlyAddedBookId(null)}
                  aria-label="Close notification"
                  className="text-[#FFFDF7]/60 hover:text-[#FFFDF7] text-[14px] px-1.5 py-0.5 rounded cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="mt-3 pt-3 border-t border-white/15 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRecentlyAddedBookId(null);
                    setMiniCartOpen(true);
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFFDF7] text-[13px] font-semibold transition-colors cursor-pointer"
                >
                  {lang === 'mr' ? `पिशवी पहा (${totalCartCount})` : `View Bag (${totalCartCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecentlyAddedBookId(null);
                    navigate('/checkout');
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#FFD966] hover:bg-[#FFFDF7] text-[#152354] text-[13px] font-bold transition-colors cursor-pointer"
                >
                  {lang === 'mr' ? 'थेट ऑर्डर करा →' : 'Checkout Now →'}
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </LanguageContext.Provider>
  );
}
