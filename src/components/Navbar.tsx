import React, { useState, useEffect, useRef } from 'react';
import {
  motion,
  AnimatePresence,
  type PanInfo,
} from 'motion/react';
import {
  Search,
  ShoppingBag,
  Menu,
  X,
  BookOpen,
  Feather,
  ArrowUpRight,
  Globe,
  User,
  Shield,
  LogOut,
  ChevronDown,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../i18n/translations';
import { AppLanguage } from '../utils/validation';
import { AnimatedTortoiseEmblem } from './SarvamIllustrations';
import { PublicUserProfile } from '../types/publishing';

interface NavbarProps {
  currentPath: string;
  cartCount: number;
  onNavigate: (path: string) => void;
  onPrefetchRoute?: (path: string) => void;
  onOpenSearch: () => void;
  onOpenMiniCart?: () => void;
  user?: PublicUserProfile | null;
  onLogout?: () => Promise<void>;
  onQuickPersonaSwitch?: (
    persona: 'reader' | 'author' | 'admin' | 'guest',
    targetPath?: string
  ) => Promise<void>;
  immersiveHidden?: boolean;
}

export const Navbar: React.FC<NavbarProps> = React.memo(({
  currentPath,
  cartCount,
  onNavigate,
  onPrefetchRoute,
  onOpenSearch,
  onOpenMiniCart,
  user,
  onLogout,
  immersiveHidden = false,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDesktopDropdown, setOpenDesktopDropdown] = useState<
    null | '/books' | '/vachankatta'
  >(null);
  const prevCartCountRef = useRef<number>(cartCount);
  const [isCartPopping, setIsCartPopping] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const quickNavRef = useRef<HTMLElement | null>(null);
  const dropdownTimerRef = useRef<number | null>(null);

  const drawerTouchRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    trackingHorizontal: boolean | null;
  } | null>(null);
  const edgeSwipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
  } | null>(null);

  // Synchronized state transition variants for smooth mobile menu open/close
  const drawerBackdropVariants = {
    closed: {
      opacity: 0,
      transition: {
        duration: 0.24,
        ease: [0.32, 0.72, 0, 1] as [number, number, number, number],
      },
    },
    open: {
      opacity: 1,
      transition: {
        duration: 0.28,
        ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
      },
    },
  };

  const drawerPanelVariants = {
    closed: {
      x: 380,
      opacity: 0,
      transition: {
        duration: 0.26,
        ease: [0.32, 0.72, 0, 1] as [number, number, number, number],
      },
    },
    open: {
      x: 0,
      opacity: 1,
      transition: {
        type: 'spring' as const,
        stiffness: 340,
        damping: 34,
        mass: 0.85,
        staggerChildren: 0.03,
        delayChildren: 0.04,
      },
    },
  };

  const drawerItemVariants = {
    closed: {
      opacity: 0,
      x: 16,
      transition: { duration: 0.16 },
    },
    open: {
      opacity: 1,
      x: 0,
      transition: {
        duration: 0.24,
        ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
      },
    },
  };

  // Trigger a subtle 'pop' animation on the cart counter whenever a book is added
  useEffect(() => {
    if (cartCount > prevCartCountRef.current) {
      setIsCartPopping(true);
      const timer = window.setTimeout(() => {
        setIsCartPopping(false);
      }, 380);
      prevCartCountRef.current = cartCount;
      return () => window.clearTimeout(timer);
    }
    prevCartCountRef.current = cartCount;
  }, [cartCount]);

  // Close mobile menu if immersive reading hides the navbar
  useEffect(() => {
    if (immersiveHidden && mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [immersiveHidden, mobileMenuOpen]);

  // Lock body scroll cleanly when mobile drawer is open
  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'contain';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehavior = originalOverscroll;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  // Track subtle page scroll via rAF + direct DOM attribute (zero React re-renders on scroll)
  useEffect(() => {
    let rafId: number | null = null;
    let lastScrolled: boolean | null = null;

    const applyScrollState = () => {
      rafId = null;
      const next = window.scrollY > 18;
      if (next !== lastScrolled) {
        lastScrolled = next;
        headerRef.current?.setAttribute('data-scrolled', next ? 'true' : 'false');
      }
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyScrollState);
      }
    };

    applyScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Center the active tab in the mobile/tablet quick-navigation rail on route transitions
  useEffect(() => {
    setOpenDesktopDropdown(null);
    const container = quickNavRef.current;
    if (!container) return;
    const activeChip = container.querySelector<HTMLElement>(
      '[data-active-quick-link="true"]'
    );
    if (activeChip && container.scrollWidth > container.clientWidth) {
      const targetLeft =
        activeChip.offsetLeft -
        container.clientWidth / 2 +
        activeChip.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: 'auto',
      });
    }
  }, [currentPath]);

  const handleOpenDropdown = (path: '/books' | '/vachankatta') => {
    if (dropdownTimerRef.current !== null) {
      window.clearTimeout(dropdownTimerRef.current);
      dropdownTimerRef.current = null;
    }
    setOpenDesktopDropdown(path);
  };

  const handleScheduleCloseDropdown = () => {
    if (dropdownTimerRef.current !== null) {
      window.clearTimeout(dropdownTimerRef.current);
    }
    dropdownTimerRef.current = window.setTimeout(() => {
      setOpenDesktopDropdown(null);
    }, 90);
  };

  const handleDrawerDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.x > 68 || info.velocity.x > 360) {
      setMobileMenuOpen(false);
    }
  };

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    drawerTouchRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      trackingHorizontal: null,
    };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const state = drawerTouchRef.current;
    if (!state || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - state.startX;
    const deltaY = touch.clientY - state.startY;

    if (state.trackingHorizontal === null) {
      if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
      state.trackingHorizontal = Math.abs(deltaX) > Math.abs(deltaY) * 1.2;
    }
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const state = drawerTouchRef.current;
    drawerTouchRef.current = null;
    if (!state || e.changedTouches.length === 0) return;
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - state.startX;
    const deltaY = touch.clientY - state.startY;
    const elapsed = Math.max(1, Date.now() - state.startTime);
    const velocityX = (deltaX / elapsed) * 1000;

    if (
      state.trackingHorizontal &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.15 &&
      (deltaX > 68 || velocityX > 380)
    ) {
      setMobileMenuOpen(false);
    }
  };

  const handleEdgeSwipeStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1 || immersiveHidden || mobileMenuOpen) return;
    const touch = e.touches[0];
    edgeSwipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
    };
  };

  const handleEdgeSwipeEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = edgeSwipeRef.current;
    edgeSwipeRef.current = null;
    if (!state || e.changedTouches.length === 0) return;
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - state.startX;
    const deltaY = touch.clientY - state.startY;
    const elapsed = Math.max(1, Date.now() - state.startTime);
    const velocityX = (deltaX / elapsed) * 1000;

    if (
      deltaX < -36 &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.25 &&
      (deltaX < -48 || velocityX < -280)
    ) {
      setMobileMenuOpen(true);
    }
  };

  const navItems = [
    { label: lang === 'mr' ? 'मुख्यपृष्ठ' : 'Home', path: '/' },
    { label: t.nav.books, path: '/books' },
    { label: t.nav.vachankatta, path: '/vachankatta' },
    { label: t.nav.authors, path: '/authors' },
    { label: t.nav.about, path: '/about' },
    { label: t.nav.submitManuscript, path: '/submit-manuscript' },
    { label: t.nav.contact, path: '/contact' },
  ];

  const isActive = (path: string) => {
    if (path === '/') return currentPath === '/';
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLang(nextLang);
  };

  const roleBadgeLabel =
    user?.role === 'admin'
      ? lang === 'mr'
        ? 'प्रशासक'
        : 'Admin'
      : user?.role === 'author'
      ? lang === 'mr'
        ? 'लेखक'
        : 'Author'
      : lang === 'mr'
      ? 'वाचक'
      : 'Reader';

  return (
    <>
      <header
        ref={headerRef}
        data-testid="primary-navbar"
        data-scrolled="false"
        data-immersive-hidden={immersiveHidden ? 'true' : 'false'}
        aria-hidden={immersiveHidden ? true : undefined}
        className={`akath-navbar-header sticky top-0 z-50 text-[#141519] w-full bg-[#FAF7F0]/96 border-b border-[#E4DCCB] transition-[background-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          immersiveHidden
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'opacity-100'
        }`}
      >
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 lg:px-8">
          {/* =================================================================
              MAIN EDITORIAL HEADER ROW (DESKTOP lg+)
              Zone 1: Brand Wordmark | Zone 2: Unboxed Typography Nav | Zone 3: Quiet Utilities + 1 Primary Action
              ================================================================= */}
          <div className="min-h-[60px] sm:min-h-[66px] py-1.5 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
            {/* ZONE 1: Brand Identity */}
            <button
              type="button"
              onClick={() => handleNav('/')}
              className="group flex items-center gap-2.5 text-left focus:outline-none shrink-0 cursor-pointer min-w-0"
              aria-label={
                lang === 'mr'
                  ? 'अकथ प्रकाशन — मुख्यपृष्ठ'
                  : 'Akath Prakashan — Home'
              }
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#FAF7F0] border border-[#DDD3C0] group-hover:border-[#172C68] flex items-center justify-center p-0.5 transition-colors duration-200 shrink-0">
                <AnimatedTortoiseEmblem
                  className="w-7 h-7 sm:w-8 sm:h-8 shrink-0"
                  variant="indigo"
                  animate={true}
                  hideAndSeekOnHover={true}
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-serif not-italic text-[16px] sm:text-[19px] font-semibold text-[#141519] group-hover:text-[#172C68] transition-colors leading-none tracking-tight whitespace-nowrap">
                  अकथ प्रकाशन
                </span>
                <span className="mt-1 text-[8.5px] sm:text-[9px] font-mono uppercase tracking-[0.18em] text-[#78716C] whitespace-nowrap">
                  {lang === 'mr' ? 'मराठी प्रकाशन संस्था' : 'AKATH PRAKASHAN'}
                </span>
              </div>
            </button>

            {/* ZONE 2 (DESKTOP xl+ >=1280px): Pure Editorial Typography Navigation (Zero Pill Bubbles, Zero Tablet Overlap) */}
            <nav
              aria-label={
                lang === 'mr' ? 'मुख्य नेव्हिगेशन' : 'Primary Navigation'
              }
              className="hidden xl:flex items-center gap-3.5 2xl:gap-5 relative min-w-0"
            >
              {navItems.map((item) => {
                const active = isActive(item.path);
                const hasDropdown =
                  item.path === '/books' || item.path === '/vachankatta';
                const isDropdownOpen = openDesktopDropdown === item.path;

                if (hasDropdown) {
                  return (
                    <div
                      key={item.path}
                      className="relative"
                      onMouseEnter={() =>
                        handleOpenDropdown(
                          item.path as '/books' | '/vachankatta'
                        )
                      }
                      onMouseLeave={handleScheduleCloseDropdown}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(item.path)}
                        onMouseEnter={() => onPrefetchRoute?.(item.path)}
                        onFocus={() => onPrefetchRoute?.(item.path)}
                        aria-current={active ? 'page' : undefined}
                        aria-expanded={isDropdownOpen}
                        className={`relative px-1.5 py-2 text-[13px] xl:text-[13.5px] tracking-[0.01em] transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                          active || isDropdownOpen
                            ? 'text-[#172C68] font-semibold'
                            : 'text-[#2C2925] font-medium hover:text-[#172C68]'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 opacity-60 transition-transform duration-200 ${
                            isDropdownOpen ? 'rotate-180 text-[#172C68] opacity-100' : ''
                          }`}
                        />
                        {active && (
                          <motion.span
                            layoutId="akath-active-nav-pill"
                            className="absolute left-1 right-1 bottom-0 h-[1.5px] bg-[#172C68]"
                            transition={{
                              type: 'spring',
                              stiffness: 420,
                              damping: 34,
                            }}
                          />
                        )}
                      </button>

                      {/* Archival Editorial Index Popover */}
                      <AnimatePresence>
                        {isDropdownOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.99 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.99 }}
                            transition={{
                              duration: 0.16,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            onMouseEnter={() =>
                              handleOpenDropdown(
                                item.path as '/books' | '/vachankatta'
                              )
                            }
                            onMouseLeave={handleScheduleCloseDropdown}
                            className="absolute left-0 top-full mt-2 w-[312px] rounded-xl bg-[#FAF7F0] border border-[#DDD4C2] shadow-[0_22px_48px_-16px_rgba(20,21,25,0.2)] p-2.5 z-50 space-y-1"
                          >
                            {item.path === '/books' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleNav('/books')}
                                  className="w-full px-3 py-2.5 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center justify-between transition-colors cursor-pointer group"
                                >
                                  <div>
                                    <p className="text-xs font-semibold text-[#172C68]">
                                      {lang === 'mr'
                                        ? 'संपूर्ण ग्रंथसूची पहा'
                                        : 'Explore Full Catalogue'}
                                    </p>
                                    <p className="text-[11px] text-[#6B655D]">
                                      {lang === 'mr'
                                        ? 'सर्व प्रकाशित आवृत्त्या व तपशील'
                                        : 'All published editions & details'}
                                    </p>
                                  </div>
                                  <ArrowUpRight className="w-4 h-4 text-[#172C68] opacity-60 group-hover:opacity-100" />
                                </button>
                                <div className="h-px bg-[#E4DCCB] mx-2" />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav('/books/scholar-juice')
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5 text-[#C84B31] shrink-0" />
                                  <span className="text-xs font-medium text-[#141519] truncate">
                                    {lang === 'mr'
                                      ? 'स्कॉलर ज्यूस · जी. के. ऐनापुरे'
                                      : 'Scholar Juice · G. K. Ainapure'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav('/books/dhukyachi-dulai')
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5 text-[#174D3A] shrink-0" />
                                  <span className="text-xs font-medium text-[#141519] truncate">
                                    {lang === 'mr'
                                      ? 'धुक्याची दुलई · अनुरत्न वाघमारे'
                                      : 'Dhukyachi Dulai · Anuratna Waghmare'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav(
                                      '/books/lokshahimadhye-samajmadhyamancha-vapar'
                                    )
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5 text-[#172C68] shrink-0" />
                                  <span className="text-xs font-medium text-[#141519] truncate">
                                    {lang === 'mr'
                                      ? 'लोकशाहीमध्ये समाजमाध्यमांचा वापर'
                                      : 'Social Media in Democracy'}
                                  </span>
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav('/vachankatta/first-page')
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center justify-between transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <Sparkles className="w-3.5 h-3.5 text-[#C84B31]" />
                                    <span className="text-xs font-medium text-[#141519]">
                                      {lang === 'mr'
                                        ? 'पहिलं पान · उतारे व PDF'
                                        : 'First Page Excerpts & PDFs'}
                                    </span>
                                  </div>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B655D]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav('/vachankatta/articles')
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center justify-between transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <FileText className="w-3.5 h-3.5 text-[#172C68]" />
                                    <span className="text-xs font-medium text-[#141519]">
                                      {lang === 'mr'
                                        ? 'संपादकीय लेख'
                                        : 'Editorial Essays'}
                                    </span>
                                  </div>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B655D]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNav('/vachankatta/reading-lists')
                                  }
                                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFFFFF] text-left flex items-center justify-between transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <BookOpen className="w-3.5 h-3.5 text-[#174D3A]" />
                                    <span className="text-xs font-medium text-[#141519]">
                                      {lang === 'mr'
                                        ? 'वाचन याद्या'
                                        : 'Curated Reading Lists'}
                                    </span>
                                  </div>
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[#6B655D]" />
                                </button>
                              </>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                }

                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleNav(item.path)}
                    onMouseEnter={() => onPrefetchRoute?.(item.path)}
                    onFocus={() => onPrefetchRoute?.(item.path)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative px-1.5 py-2 text-[13px] xl:text-[13.5px] tracking-[0.01em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-[#172C68] font-semibold'
                        : 'text-[#2C2925] font-medium hover:text-[#172C68]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <motion.span
                        layoutId="akath-active-nav-pill"
                        className="absolute left-1 right-1 bottom-0 h-[1.5px] bg-[#172C68]"
                        transition={{
                          type: 'spring',
                          stiffness: 420,
                          damping: 34,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* ZONE 3: Quiet Typographic Utilities + Single Primary Cart Action */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 xl:gap-3 shrink-0">
              {/* Quiet Borderless Search Trigger */}
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label={t.nav.searchAria}
                data-testid="navbar-search-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-0 px-2 py-1.5 rounded-lg hover:bg-[#172C68]/[0.05] text-[#2C2925] hover:text-[#172C68] text-[12.5px] font-medium transition-colors shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4 text-[#172C68] shrink-0" />
                <span className="hidden 2xl:inline max-w-[84px] truncate">
                  {t.nav.search}
                </span>
                <kbd className="hidden 2xl:inline-block text-[10px] font-mono text-[#78716C] opacity-80">
                  ⌘K
                </kbd>
              </button>

              <span
                aria-hidden="true"
                className="hidden sm:block h-4 w-px bg-[#DDD4C2] shrink-0"
              />

              {/* Minimal Typographic Language Switcher (मराठी / EN) */}
              <div
                role="group"
                aria-label={lang === 'mr' ? 'भाषा निवडा' : 'Select language'}
                data-testid="desktop-lang-switcher"
                className="hidden sm:inline-flex items-center gap-1 shrink-0"
              >
                {(
                  [
                    { code: 'mr', label: 'मराठी' },
                    { code: 'en', label: 'EN' },
                  ] as const
                ).map((item, idx) => {
                  const active = lang === item.code;
                  return (
                    <React.Fragment key={item.code}>
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className="text-[11px] text-[#B8AE9E] select-none"
                        >
                          /
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleLanguageChange(item.code)}
                        aria-pressed={active}
                        data-testid={`lang-btn-${item.code}`}
                        className={`px-1 py-1 text-[11.5px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'text-[#172C68] font-bold underline underline-offset-4 decoration-[1.5px]'
                            : 'text-[#6B655D] hover:text-[#141519] font-medium'
                        }`}
                      >
                        <span>{item.label}</span>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="hidden md:block h-4 w-px bg-[#DDD4C2] shrink-0"
              />

              {/* Clean Unboxed Account / Sign In Controls */}
              {user ? (
                <div className="hidden md:flex items-center gap-2 shrink-0">
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      data-testid="navbar-admin-link"
                      onClick={() => handleNav('/admin')}
                      className={`px-1.5 py-1 text-[12px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        currentPath.startsWith('/admin')
                          ? 'text-[#172C68] font-semibold underline underline-offset-4'
                          : 'text-[#2C2925] hover:text-[#172C68]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5 text-[#172C68] shrink-0" />
                      <span className="hidden xl:inline">
                        {lang === 'mr' ? 'प्रशासक' : 'Admin'}
                      </span>
                    </button>
                  )}

                  {(user.role === 'author' || user.role === 'admin') && (
                    <button
                      type="button"
                      data-testid="navbar-author-link"
                      onClick={() => handleNav('/author/dashboard')}
                      className={`px-1.5 py-1 text-[12px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        currentPath.startsWith('/author')
                          ? 'text-[#172C68] font-semibold underline underline-offset-4'
                          : 'text-[#2C2925] hover:text-[#172C68]'
                      }`}
                    >
                      <Feather className="w-3.5 h-3.5 text-[#C84B31] shrink-0" />
                      <span className="hidden 2xl:inline">
                        {lang === 'mr' ? 'लेखक दालन' : 'Studio'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="navbar-account-btn"
                    onClick={() => handleNav('/account')}
                    className={`px-1.5 py-1 text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      currentPath.startsWith('/account')
                        ? 'text-[#172C68] font-semibold underline underline-offset-4'
                        : 'text-[#2C2925] hover:text-[#172C68]'
                    }`}
                  >
                    <User className="w-3.5 h-3.5 text-[#172C68] shrink-0" />
                    <span className="max-w-[76px] truncate">
                      {user.name.split(' ')[0]}
                    </span>
                  </button>

                  {onLogout && (
                    <button
                      type="button"
                      data-testid="navbar-logout-btn"
                      onClick={() => onLogout()}
                      title={lang === 'mr' ? 'लॉगआउट' : 'Sign Out'}
                      aria-label={lang === 'mr' ? 'लॉगआउट' : 'Sign Out'}
                      className="p-1.5 rounded-lg text-[#6B655D] hover:text-[#C84B31] hover:bg-[#C84B31]/10 transition-colors shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="navbar-signin-btn"
                  onClick={() => handleNav('/login')}
                  onMouseEnter={() => onPrefetchRoute?.('/login')}
                  onFocus={() => onPrefetchRoute?.('/login')}
                  className={`hidden md:inline-flex min-h-[36px] px-2 py-1.5 text-[12.5px] font-medium items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    currentPath === '/login' || currentPath === '/register'
                      ? 'text-[#172C68] font-semibold underline underline-offset-4'
                      : 'text-[#2C2925] hover:text-[#172C68]'
                  }`}
                >
                  <User className="w-3.5 h-3.5 text-[#172C68] shrink-0" />
                  <span>{lang === 'mr' ? 'लॉगिन' : 'Sign In'}</span>
                </button>
              )}

              {/* Single Primary Action — Cart Button */}
              <button
                type="button"
                onClick={() => {
                  if (onOpenMiniCart && currentPath !== '/cart' && currentPath !== '/checkout') {
                    setMobileMenuOpen(false);
                    setOpenDesktopDropdown(null);
                    onOpenMiniCart();
                  } else {
                    handleNav('/cart');
                  }
                }}
                onMouseEnter={() => onPrefetchRoute?.('/cart')}
                onFocus={() => onPrefetchRoute?.('/cart')}
                aria-label={`${t.nav.cart} (${cartCount})`}
                data-testid="navbar-cart-btn"
                className="relative inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full bg-[#172C68] hover:bg-[#0F1E4A] active:scale-[0.98] text-[#FFFDF7] text-[12px] font-medium transition-[background-color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#E8C56E] shrink-0" />
                <span className="hidden sm:inline">{t.nav.cart}</span>
                <motion.span
                  data-testid="navbar-cart-count"
                  data-cart-pop={isCartPopping ? 'true' : 'false'}
                  animate={
                    isCartPopping
                      ? { scale: [1, 1.34, 0.92, 1.06, 1], y: [0, -2, 0] }
                      : { scale: 1, y: 0 }
                  }
                  transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                  className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold tabular-nums transition-colors ${
                    isCartPopping
                      ? 'bg-[#C84B31] text-[#FFFDF7]'
                      : 'bg-[#E8C56E] text-[#141519]'
                  }`}
                >
                  {cartCount}
                </motion.span>
              </button>

              {/* Mobile & Tablet Menu Toggle (<xl) with Smooth Icon State Transition */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-controls="akath-mobile-drawer"
                data-menu-state={mobileMenuOpen ? 'open' : 'closed'}
                aria-label={
                  mobileMenuOpen
                    ? lang === 'mr'
                      ? 'मेनू बंद करा'
                      : 'Close navigation menu'
                    : lang === 'mr'
                    ? 'मेनू उघडा'
                    : 'Open navigation menu'
                }
                data-testid="navbar-mobile-menu-btn"
                className={`xl:hidden inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-[38px] sm:min-w-0 px-2.5 py-1.5 rounded-lg border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 cursor-pointer ${
                  mobileMenuOpen
                    ? 'bg-[#141519] text-[#FFFDF7] border-[#141519]'
                    : 'bg-[#FFFFFF] border-[#DDD4C2] text-[#141519] hover:border-[#172C68]'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {mobileMenuOpen ? (
                    <motion.span
                      key="menu-close-icon"
                      initial={{ rotate: -65, opacity: 0, scale: 0.8 }}
                      animate={{ rotate: 0, opacity: 1, scale: 1 }}
                      exit={{ rotate: 65, opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-flex items-center justify-center"
                    >
                      <X className="w-4 h-4 text-[#E8C56E]" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="menu-open-icon"
                      initial={{ rotate: 65, opacity: 0, scale: 0.8 }}
                      animate={{ rotate: 0, opacity: 1, scale: 1 }}
                      exit={{ rotate: -65, opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-flex items-center justify-center"
                    >
                      <Menu className="w-4 h-4 text-[#172C68]" />
                    </motion.span>
                  )}
                </AnimatePresence>
                <span className="hidden sm:inline text-[11.5px] font-semibold">
                  {lang === 'mr' ? 'मेनू' : 'Menu'}
                </span>
              </button>
            </div>
          </div>

          {/* =================================================================
              MOBILE & TABLET (<xl) EDITORIAL SWIPEABLE QUICK-NAV RAIL
              ================================================================= */}
          <div className="xl:hidden flex items-center justify-between gap-2.5 py-1.5 border-t border-[#E4DCCB]">
            {/* Mobile (<sm) Compact Typographic Language Switcher */}
            <div className="flex sm:hidden items-center gap-1 shrink-0 pr-2 border-r border-[#DDD4C2]">
              <div
                role="group"
                aria-label={lang === 'mr' ? 'भाषा निवडा' : 'Select language'}
                className="inline-flex items-center gap-1"
              >
                {(
                  [
                    { code: 'mr', label: 'मराठी' },
                    { code: 'en', label: 'EN' },
                  ] as const
                ).map((item, idx) => {
                  const active = lang === item.code;
                  return (
                    <React.Fragment key={item.code}>
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className="text-[10.5px] text-[#B8AE9E] select-none"
                        >
                          /
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleLanguageChange(item.code)}
                        aria-pressed={active}
                        className={`min-h-[30px] px-1 py-0.5 text-[11px] font-mono transition-colors cursor-pointer ${
                          active
                            ? 'text-[#172C68] font-bold underline underline-offset-4 decoration-[1.5px]'
                            : 'text-[#6B655D] font-medium'
                        }`}
                      >
                        {item.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Horizontal Swipeable Editorial Navigation Rail (Centered on Tablet md–xl, Zero Overlap) */}
            <nav
              ref={quickNavRef}
              aria-label={
                lang === 'mr' ? 'द्रुत दुवे' : 'Quick Navigation'
              }
              data-testid="mobile-tablet-quick-nav"
              className="akath-swipe-rail snap-x snap-mandatory flex items-center gap-3.5 sm:gap-5 md:gap-6 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1 justify-start md:justify-center"
            >
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    data-active-quick-link={active ? 'true' : 'false'}
                    onClick={() => handleNav(item.path)}
                    onMouseEnter={() => onPrefetchRoute?.(item.path)}
                    onTouchStart={() => onPrefetchRoute?.(item.path)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative snap-center min-h-[34px] px-0.5 py-1 text-[12px] sm:text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                      active
                        ? 'text-[#172C68] border-[#172C68] font-semibold'
                        : 'text-[#2C2925] border-transparent hover:text-[#172C68] font-medium'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Right-Edge Touch Swipe-to-Open Sensor Strip on Mobile & Tablet */}
      {!mobileMenuOpen && !immersiveHidden && (
        <div
          data-testid="mobile-edge-swipe-zone"
          aria-hidden="true"
          onTouchStart={handleEdgeSwipeStart}
          onTouchEnd={handleEdgeSwipeEnd}
          className="fixed top-20 right-0 bottom-16 w-3 z-40 xl:hidden touch-pan-y select-none"
        />
      )}

      {/* =====================================================================
          MOBILE & TABLET SLIDE-IN ARCHIVAL DRAWER (RENDERED OUTSIDE <header>)
          Uses synchronized Motion variants (drawerBackdropVariants & drawerPanelVariants)
          and a decoupled inner scroll container so open/close transitions are smooth.
          ===================================================================== */}
      <AnimatePresence mode="wait">
        {mobileMenuOpen && (
          <div
            key="akath-mobile-drawer-layer"
            data-testid="navbar-mobile-drawer-overlay"
            data-state={mobileMenuOpen ? 'open' : 'closed'}
            className="fixed inset-0 z-[100] xl:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'mr' ? 'मोबाईल नेव्हिगेशन मेनू' : 'Navigation Menu'}
          >
            {/* Archival Paper Frosted-Glass Backdrop Overlay (Smooth Fade In/Out) */}
            <motion.div
              variants={drawerBackdropVariants}
              initial="closed"
              animate="open"
              exit="closed"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 archival-frosted-overlay"
              aria-hidden="true"
            />

            {/* Right-to-Left Slide-In Archival Paper Drawer */}
            <motion.nav
              id="akath-mobile-drawer"
              data-testid="navbar-mobile-drawer"
              data-touch-gesture="swipe-right-to-close"
              variants={drawerPanelVariants}
              initial="closed"
              animate="open"
              exit="closed"
              drag="x"
              dragConstraints={{ left: 0, right: 380 }}
              dragDirectionLock={true}
              dragElastic={{ left: 0.02, right: 0.45 }}
              onDragEnd={handleDrawerDragEnd}
              className="fixed top-0 right-0 bottom-0 h-[100dvh] max-h-[100dvh] w-[min(92vw,360px)] rounded-l-xl archival-drawer-surface bg-[#FAF6EC] text-[#1C1917] border-l border-[#DCD4C0] flex flex-col overflow-hidden z-10 shadow-2xl"
            >
              {/* Left-Edge Tactile Grab Handle */}
              <div
                data-testid="mobile-drawer-drag-handle"
                aria-hidden="true"
                onTouchStart={handleDrawerTouchStart}
                onTouchMove={handleDrawerTouchMove}
                onTouchEnd={handleDrawerTouchEnd}
                title={
                  lang === 'mr'
                    ? 'मेनू बंद करण्यासाठी उजवीकडे स्वाइप करा'
                    : 'Swipe right to close drawer'
                }
                className="absolute left-1.5 top-1/2 -translate-y-1/2 z-30 flex items-center justify-center w-3 h-16 pointer-events-auto"
              >
                <span className="w-1 h-12 rounded-full bg-[#243B8A]/25" />
              </div>

              {/* Pinned Drawer Header */}
              <div className="shrink-0 p-4 sm:p-5 border-b border-[#DCD4C0] flex items-center justify-between bg-[#FFFDF7] text-[#1C1917] z-20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#FAF6EC] border border-[#DCD4C0] flex items-center justify-center p-0.5 shrink-0">
                    <AnimatedTortoiseEmblem
                      className="w-8 h-8 shrink-0"
                      variant="indigo"
                      animate={true}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="font-serif not-italic text-[18px] font-extrabold text-[#1C1917] block leading-tight truncate">
                      अकथ प्रकाशन
                    </span>
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#57534E] block truncate">
                      {lang === 'mr'
                        ? 'मराठी प्रकाशन संस्था · नांदेड'
                        : 'AKATH PRAKASHAN · NANDED'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="navbar-mobile-drawer-close"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={lang === 'mr' ? 'मेनू बंद करा' : 'Close menu'}
                  className="p-2 rounded-lg bg-[#FAF6EC] border border-[#DCD4C0] text-[#1C1917] hover:border-[#243B8A] transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Drawer Body (Decoupled from outer drag container for smooth touch scrolling) */}
              <div className="shrink-0 p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto overscroll-contain">
                {/* Language Switcher inside Drawer */}
                <motion.div
                  variants={drawerItemVariants}
                  className="flex items-center justify-between p-3 rounded-lg bg-[#FFFDF7] border border-[#DCD4C0]"
                >
                  <span className="text-[12px] font-semibold text-[#1C1917] inline-flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#243B8A]" />
                    <span>{lang === 'mr' ? 'भाषा निवडा' : 'Language'}</span>
                  </span>
                  <div className="inline-flex rounded-lg bg-[#FAF6EC] p-0.5 border border-[#DCD4C0]">
                    {(
                      [
                        { code: 'mr', label: 'मराठी' },
                        { code: 'en', label: 'English' },
                      ] as const
                    ).map((item) => {
                      const active = lang === item.code;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => handleLanguageChange(item.code)}
                          className={`px-3 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#243B8A] text-[#FFFDF7]'
                              : 'text-[#57534E] hover:text-[#1C1917]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>

                {/* Primary Navigation Links (Smooth Staggered Items) */}
                <motion.div variants={drawerItemVariants} className="space-y-2">
                  {navItems.map((item) => {
                    const active = isActive(item.path);
                    return (
                      <button
                        key={item.path}
                        type="button"
                        data-testid={`mobile-drawer-link-${item.path}`}
                        onClick={() => handleNav(item.path)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full px-4 py-3 rounded-lg text-left text-[14.5px] flex items-center justify-between border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#243B8A] text-[#FFFDF7] border-[#243B8A] font-semibold'
                            : 'bg-[#FFFDF7] text-[#1C1917] border-[#E5DEC9] hover:border-[#243B8A]'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ArrowUpRight className="w-4 h-4 opacity-70 shrink-0" />
                      </button>
                    );
                  })}
                </motion.div>

                {/* Secondary Actions: Track Order + Account / Auth */}
                <motion.div
                  variants={drawerItemVariants}
                  className="pt-3 border-t border-[#DCD4C0] grid grid-cols-1 gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleNav('/track-order')}
                    className="px-4 py-2.5 rounded-lg bg-[#FFFDF7] border border-[#DCD4C0] text-[13.5px] font-medium text-[#1C1917] hover:border-[#243B8A] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#243B8A]" />
                      <span>{t.nav.trackOrder}</span>
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-[#243B8A]" />
                  </button>

                  {user ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleNav('/account')}
                        className="px-4 py-2.5 rounded-lg bg-[#243B8A] text-[#FFFDF7] text-[13.5px] font-semibold flex items-center justify-between cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <User className="w-4 h-4 text-[#FFD966]" />
                          <span>
                            {user.name} ({roleBadgeLabel})
                          </span>
                        </span>
                        <ArrowUpRight className="w-4 h-4 text-[#FFD966]" />
                      </button>

                      {(user.role === 'author' || user.role === 'admin') && (
                        <button
                          type="button"
                          onClick={() => handleNav('/author/dashboard')}
                          className="px-4 py-2.5 rounded-lg bg-[#FFFDF7] border border-[#DCD4C0] text-[13.5px] font-semibold text-[#243B8A] flex items-center justify-between cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Feather className="w-4 h-4 text-[#EF6855]" />
                            <span>
                              {lang === 'mr' ? 'लेखक दालन' : 'Author Studio'}
                            </span>
                          </span>
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      )}

                      {user.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleNav('/admin')}
                          className="px-4 py-2.5 rounded-lg bg-[#FFD966] text-[#1C1917] text-[13.5px] font-bold flex items-center justify-between cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Shield className="w-4 h-4 text-[#243B8A]" />
                            <span>
                              {lang === 'mr'
                                ? 'प्रशासक नियंत्रण कक्ष'
                                : 'Admin Console'}
                            </span>
                          </span>
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleNav('/login')}
                      className="px-4 py-2.5 rounded-lg bg-[#EF6855] text-[#FFFDF7] text-[13.5px] font-semibold flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <User className="w-4 h-4 text-[#FFFDF7]" />
                        <span>
                          {lang === 'mr'
                            ? 'लॉगिन / नवीन वाचक नोंदणी'
                            : 'Sign In / Create Account'}
                        </span>
                      </span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  )}
                </motion.div>
              </div>

              {/* Pinned Drawer Footer Colophon */}
              <div className="shrink-0 p-4 border-t border-[#DCD4C0] bg-[#FFFDF7] text-[11.5px] font-mono text-[#57534E] flex items-center justify-between z-20">
                <span>© अकथ प्रकाशन</span>
                <span className="text-[#243B8A] font-semibold">
                  {lang === 'mr' ? 'मराठी साहित्य विश्व' : 'Marathi Publishing House'}
                </span>
              </div>
            </motion.nav>
          </div>
        )}
      </AnimatePresence>
    </>
  );
});
