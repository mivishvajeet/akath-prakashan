import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Layers,
  ShoppingBag,
  Check,
  Eye,
  ArrowRight,
  Box,
} from 'lucide-react';
import {
  AuthorRecord,
  BookRecord,
  FirstPageExcerpt,
} from '../types/publishing';
import { BookCoverArt } from './BookCoverArt';
import { resolvePublicAssetUrl } from '../utils/githubPagesAdapter';

interface BookMetaLookup {
  titleEn: string;
  authorEn: string;
  categoryEn: string;
  descriptionEn: string;
  formatEn: string;
}

interface HeroInteractiveBookPlinthProps {
  books: BookRecord[];
  authors: AuthorRecord[];
  activeHeroBook: BookRecord;
  activeHeroAuthor?: AuthorRecord;
  activeHeroExcerpt?: FirstPageExcerpt;
  activeHeroIndex: number;
  activeHeroEnMeta?: BookMetaLookup;
  secondaryBooks: BookRecord[];
  bookEnglishMeta: Record<string, BookMetaLookup>;
  isMr: boolean;
  showFullSpread: boolean;
  setShowFullSpread: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedBookId: React.Dispatch<React.SetStateAction<string>>;
  onNavigate: (path: string) => void;
  onAddToCart: (bookId: string) => void;
  onOpenLookInside?: (bookId: string) => void;
  recentlyAddedBookId?: string | null;
}

type InspectionMode = 'cover3d' | 'jacket' | 'pages';

export const HeroInteractiveBookPlinth: React.FC<
  HeroInteractiveBookPlinthProps
> = ({
  books,
  authors,
  activeHeroBook,
  activeHeroAuthor,
  activeHeroExcerpt,
  activeHeroIndex,
  activeHeroEnMeta,
  secondaryBooks,
  bookEnglishMeta,
  isMr,
  showFullSpread,
  setShowFullSpread,
  setSelectedBookId,
  onNavigate,
  onAddToCart,
  onOpenLookInside,
  recentlyAddedBookId,
}) => {
  const [inspectMode, setInspectMode] = useState<InspectionMode>('cover3d');
  const [tilt, setTilt] = useState<{
    rx: number;
    ry: number;
    gx: number;
    gy: number;
  }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 35,
  });
  const stageRef = useRef<HTMLDivElement | null>(null);

  const effectiveMode: InspectionMode = showFullSpread ? 'jacket' : inspectMode;

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el || effectiveMode !== 'cover3d') return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 16;
    const rx = (0.5 - py) * 12;
    setTilt({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
  };

  const handleStageMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 35 });
  };

  const switchBook = (bookId: string) => {
    setSelectedBookId(bookId);
    setShowFullSpread(false);
    setInspectMode('cover3d');
  };

  const isAdded = recentlyAddedBookId === activeHeroBook.id;
  const activeTitle = isMr
    ? activeHeroBook.title
    : activeHeroEnMeta?.titleEn || activeHeroBook.title;
  const activeAuthorName = activeHeroAuthor
    ? isMr
      ? activeHeroAuthor.name
      : activeHeroEnMeta?.authorEn || activeHeroAuthor.transliteratedName
    : '';
  const activeCategory = isMr
    ? activeHeroBook.category
    : activeHeroEnMeta?.categoryEn || activeHeroBook.category;
  const activeBlurb = isMr
    ? activeHeroBook.description
    : activeHeroEnMeta?.descriptionEn || activeHeroBook.description;
  const pullQuoteLine =
    activeHeroExcerpt?.highlightedLine || activeHeroExcerpt?.openingHook || '';

  return (
    <div
      data-testid="home-featured-edition-dossier"
      className="w-full max-w-[1120px] mx-auto min-w-0"
    >
      <div className="bg-[#FFFDF9] border border-[#DED4BF] rounded-[4px] overflow-hidden">
        {/* Clean Archival Inspector Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-[#F6F1E5] border-b border-[#E3DAC6]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => {
                setShowFullSpread(false);
                setInspectMode('cover3d');
              }}
              className={`min-h-[34px] px-3 py-1 rounded-[3px] text-[11px] font-mono uppercase tracking-[0.09em] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                effectiveMode === 'cover3d'
                  ? 'bg-[#14285C] text-[#FFFDF7] font-semibold'
                  : 'text-[#4E493F] hover:text-[#14285C] hover:bg-white/70'
              }`}
            >
              <Box className="w-3.5 h-3.5 shrink-0" />
              <span>{isMr ? '३डी पुस्तक' : '3D Edition'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFullSpread(false);
                setInspectMode('pages');
              }}
              className={`min-h-[34px] px-3 py-1 rounded-[3px] text-[11px] font-mono uppercase tracking-[0.09em] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                effectiveMode === 'pages'
                  ? 'bg-[#14285C] text-[#FFFDF7] font-semibold'
                  : 'text-[#4E493F] hover:text-[#14285C] hover:bg-white/70'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>{isMr ? 'आतील पान' : 'Open Folio'}</span>
            </button>

            {activeHeroBook.coverSpreadUrl && (
              <button
                type="button"
                data-testid="toggle-featured-jacket-spread"
                onClick={() => {
                  const next = !showFullSpread;
                  setShowFullSpread(next);
                  setInspectMode(next ? 'jacket' : 'cover3d');
                }}
                className={`min-h-[34px] px-3 py-1 rounded-[3px] text-[11px] font-mono uppercase tracking-[0.09em] transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  effectiveMode === 'jacket'
                    ? 'bg-[#14285C] text-[#FFFDF7] font-semibold'
                    : 'text-[#4E493F] hover:text-[#14285C] hover:bg-white/70'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>{isMr ? 'पूर्ण वेष्टन' : 'Full Jacket'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono text-[#4E493F]">
            <button
              type="button"
              onClick={() => {
                const prevIdx =
                  (activeHeroIndex - 1 + books.length) % books.length;
                if (books[prevIdx]) switchBook(books[prevIdx].id);
              }}
              aria-label={isMr ? 'मागील पुस्तक' : 'Previous edition'}
              className="w-8 h-8 rounded-[3px] bg-white border border-[#D8CEBA] hover:border-[#14285C] text-[#14285C] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="tabular-nums font-semibold text-[#14285C] px-1.5">
              0{activeHeroIndex + 1} / 0{books.length}
            </span>
            <button
              type="button"
              onClick={() => {
                const nextIdx = (activeHeroIndex + 1) % books.length;
                if (books[nextIdx]) switchBook(books[nextIdx].id);
              }}
              aria-label={isMr ? 'पुढील पुस्तक' : 'Next edition'}
              className="w-8 h-8 rounded-[3px] bg-white border border-[#D8CEBA] hover:border-[#14285C] text-[#14285C] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-Zone Daylight Monograph Spread */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch divide-y lg:divide-y-0 lg:divide-x divide-[#E3DAC6]">
          {/* Left 6 Cols: Sunlit Paper Studio Pedestal */}
          <div
            ref={stageRef}
            onMouseMove={handleStageMouseMove}
            onMouseLeave={handleStageMouseLeave}
            className="lg:col-span-6 relative akath-halftone-paper px-5 py-8 sm:py-10 min-h-[300px] sm:min-h-[350px] flex items-center justify-center overflow-hidden [perspective:1200px]"
          >
            {/* Subtle Floor Shadow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 w-[56%] h-6 rounded-full"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(24,26,32,0.18) 0%, rgba(24,26,32,0.06) 50%, rgba(24,26,32,0) 76%)',
              }}
            />

            <AnimatePresence mode="wait">
              {effectiveMode === 'jacket' && activeHeroBook.coverSpreadUrl ? (
                <motion.div
                  key={`spread-showcase-${activeHeroBook.id}`}
                  initial={{ opacity: 0, rotateX: 6, scale: 0.97 }}
                  animate={{ opacity: 1, rotateX: 0, scale: 1 }}
                  exit={{ opacity: 0, rotateX: -6, scale: 0.97 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-30 w-full space-y-2.5"
                >
                  <img
                    src={resolvePublicAssetUrl(activeHeroBook.coverSpreadUrl)}
                    alt={activeHeroBook.title}
                    width={800}
                    height={600}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-[225px] object-contain mx-auto rounded-[2px] shadow-md"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#57534E] px-1">
                    <span>
                      {activeHeroBook.isbn
                        ? `ISBN ${activeHeroBook.isbn}`
                        : 'Print Wraparound Spread'}
                    </span>
                    {activeHeroBook.coverPdfUrl && (
                      <a
                        href={resolvePublicAssetUrl(activeHeroBook.coverPdfUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#14285C] hover:underline"
                      >
                        {isMr ? 'मूळ कव्हर PDF ↗' : 'Open Press PDF ↗'}
                      </a>
                    )}
                  </div>
                </motion.div>
              ) : effectiveMode === 'pages' ? (
                <motion.div
                  key={`open-pages-${activeHeroBook.id}`}
                  initial={{ opacity: 0, rotateY: -12, scale: 0.96 }}
                  animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                  exit={{ opacity: 0, rotateY: 12, scale: 0.96 }}
                  transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-30 w-full max-w-[460px] rounded-[3px] bg-white border border-[#D4C7AD] shadow-[0_18px_36px_-18px_rgba(24,26,32,0.22)] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E5DEC9]"
                >
                  <div className="p-4 sm:p-5 space-y-2 text-left">
                    <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#8A3B28] font-semibold">
                      {isMr ? 'प्रकाशन नोंद' : 'Colophon'}
                    </p>
                    <p className="font-serif text-base font-bold text-[#0B1325] leading-snug">
                      {activeTitle}
                    </p>
                    <p className="text-xs font-serif text-[#57534E]">
                      {activeAuthorName}
                    </p>
                    <div className="pt-2 border-t border-[#E5DEC9]/70 space-y-1 text-[11px] font-mono text-[#57534E] tabular-nums">
                      <p>
                        {isMr ? 'पृष्ठसंख्या' : 'Extent'}:{' '}
                        <strong className="text-[#0B1325]">
                          {activeHeroBook.pageCount || '—'}{' '}
                          {isMr ? 'पृष्ठे' : 'pp.'}
                        </strong>
                      </p>
                      <p>
                        {isMr ? 'आवृत्ती' : 'Imprint'}:{' '}
                        <strong className="text-[#0B1325]">Nanded Press</strong>
                      </p>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 flex flex-col justify-between space-y-3 bg-[#FAF7F0] text-left">
                    <div className="space-y-2">
                      <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#14285C] font-semibold">
                        {isMr ? 'पहिलं पान उतारा' : 'Opening Excerpt'}
                      </p>
                      <p className="text-[12.5px] font-serif text-[#292524] leading-relaxed line-clamp-4">
                        {activeHeroExcerpt?.excerptParagraphs?.[0] ||
                          activeBlurb}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLookInside
                          ? onOpenLookInside(activeHeroBook.id)
                          : onNavigate(`/books/${activeHeroBook.slug}`)
                      }
                      className="text-left text-[11.5px] font-semibold text-[#14285C] hover:underline cursor-pointer"
                    >
                      {isMr
                        ? 'संपूर्ण नमुना पान उघडा →'
                        : 'Open Sample Reader →'}
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={`hero-book-3d-${activeHeroBook.id}`}
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-20 w-full flex items-center justify-center"
                >
                  {secondaryBooks[0] && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.05, rotateY: -6, x: -4 }}
                      onClick={() => switchBook(secondaryBooks[0].id)}
                      aria-label={
                        isMr
                          ? `${secondaryBooks[0].title} पहा`
                          : `Switch to ${
                              bookEnglishMeta[secondaryBooks[0].id]?.titleEn ||
                              secondaryBooks[0].title
                            }`
                      }
                      className="hidden sm:block absolute left-3 lg:left-5 w-[94px] lg:w-[106px] -rotate-6 opacity-75 hover:opacity-100 transition-opacity cursor-pointer z-10 rounded-[2px] shadow-[0_14px_26px_-10px_rgba(24,26,32,0.3)]"
                    >
                      <BookCoverArt
                        book={secondaryBooks[0]}
                        author={authors.find(
                          (a) => a.id === secondaryBooks[0].authorId
                        )}
                        size="md"
                      />
                    </motion.button>
                  )}

                  <div
                    className="relative z-30 transition-transform duration-200 ease-out cursor-pointer"
                    style={{
                      transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                      transformStyle: 'preserve-3d',
                    }}
                    onClick={() => onNavigate(`/books/${activeHeroBook.slug}`)}
                  >
                    <div
                      className={`relative w-[150px] sm:w-[178px] rounded-r-[3px] shadow-[0_26px_38px_-14px_rgba(24,26,32,0.34)] ${
                        tilt.rx === 0 && tilt.ry === 0
                          ? 'akath-hero-book-float'
                          : ''
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="absolute -right-2 top-1 bottom-1 w-2.5 rounded-r-[2px] bg-gradient-to-r from-[#EFE9DB] via-[#FAF6EC] to-[#DCD4C0] border-y border-r border-[#C8BFA8]"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-2 bg-gradient-to-r from-black/20 to-transparent rounded-l-[2px] pointer-events-none z-20"
                      />

                      <BookCoverArt
                        book={activeHeroBook}
                        author={activeHeroAuthor}
                        size="lg"
                        priority={true}
                      />

                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[2px] z-20 transition-opacity duration-200"
                        style={{
                          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.28) 0%, transparent 58%)`,
                        }}
                      />
                    </div>
                  </div>

                  {secondaryBooks[1] && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.05, rotateY: 6, x: 4 }}
                      onClick={() => switchBook(secondaryBooks[1].id)}
                      aria-label={
                        isMr
                          ? `${secondaryBooks[1].title} पहा`
                          : `Switch to ${
                              bookEnglishMeta[secondaryBooks[1].id]?.titleEn ||
                              secondaryBooks[1].title
                            }`
                      }
                      className="hidden sm:block absolute right-3 lg:right-5 w-[94px] lg:w-[106px] rotate-6 opacity-75 hover:opacity-100 transition-opacity cursor-pointer z-20 rounded-[2px] shadow-[0_14px_26px_-10px_rgba(24,26,32,0.3)]"
                    >
                      <BookCoverArt
                        book={secondaryBooks[1]}
                        author={authors.find(
                          (a) => a.id === secondaryBooks[1].authorId
                        )}
                        size="md"
                      />
                    </motion.button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <p className="pointer-events-none hidden sm:block absolute bottom-2.5 left-1/2 -translate-x-1/2 text-[10px] font-mono uppercase tracking-[0.14em] text-[#6E675B] whitespace-nowrap">
              {effectiveMode === 'cover3d'
                ? isMr
                  ? 'पुस्तक फिरवण्यासाठी कर्सर हलवा किंवा कव्हरवर क्लिक करा'
                  : 'Move cursor to tilt · Click flanking books to switch'
                : isMr
                ? 'वरील टॅबवरून पाहण्याची पद्धत बदला'
                : 'Switch views above or select another volume'}
            </p>
          </div>

          {/* Right 6 Cols: Crisp Editorial Edition Sheet */}
          <div className="lg:col-span-6 p-5 sm:p-7 lg:p-8 flex flex-col justify-between bg-[#FFFDF9]">
            <AnimatePresence mode="wait">
              <motion.div
                key={`hero-copy-${activeHeroBook.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-4 text-left"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-[0.14em] border-b border-[#EAE1CF] pb-2.5">
                  <span className="font-semibold text-[#8A3B28] truncate">
                    {activeCategory}
                  </span>
                  <span className="text-[#5C564B] tabular-nums shrink-0">
                    {activeHeroBook.isbn
                      ? `ISBN ${activeHeroBook.isbn}`
                      : `ED. 0${activeHeroIndex + 1}`}
                  </span>
                </div>

                <div className="space-y-1">
                  <h2
                    onClick={() => onNavigate(`/books/${activeHeroBook.slug}`)}
                    className="text-2xl sm:text-[28px] font-serif not-italic font-semibold text-[#0B1325] hover:text-[#14285C] transition-colors cursor-pointer leading-snug"
                  >
                    {activeTitle}
                  </h2>
                  {activeAuthorName && (
                    <p className="text-[14.5px] font-serif text-[#4E493F]">
                      {isMr ? 'लेखक: ' : 'By '}
                      <span className="font-semibold text-[#181A20]">
                        {activeAuthorName}
                      </span>
                    </p>
                  )}
                </div>

                {pullQuoteLine && (
                  <blockquote className="py-2.5 border-y border-[#EAE1CF] text-[14px] sm:text-[14.5px] font-serif not-italic text-[#14285C] leading-[1.6]">
                    “{pullQuoteLine}”
                  </blockquote>
                )}

                <p
                  data-testid="featured-edition-blurb"
                  className="text-[14px] text-[#3F3B34] leading-[1.68] line-clamp-3"
                >
                  {activeBlurb}
                </p>

                <div className="flex flex-wrap items-baseline justify-between gap-4 pt-1 text-xs font-mono text-[#57534E] tabular-nums">
                  <div className="flex items-center gap-2">
                    <span>
                      {isMr
                        ? 'पेपरबॅक'
                        : activeHeroEnMeta?.formatEn || 'Paperback'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeHeroBook.pageCount
                        ? `${activeHeroBook.pageCount} ${isMr ? 'पृष्ठे' : 'pp.'}`
                        : '—'}
                    </span>
                  </div>
                  <span className="text-xl font-serif font-bold text-[#0B1325] tabular-nums">
                    ₹{activeHeroBook.price}
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="pt-5 mt-5 border-t border-[#EAE1CF] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="hero-look-inside-btn"
                  onClick={() =>
                    onOpenLookInside
                      ? onOpenLookInside(activeHeroBook.id)
                      : onNavigate(`/books/${activeHeroBook.slug}`)
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-[4px] bg-[#14285C] hover:bg-[#0B1736] text-[#FFFDF7] text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-4 h-4 text-[#E6C36B] shrink-0" />
                  <span>{isMr ? 'नमुना पान वाचा' : 'Look Inside'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onAddToCart(activeHeroBook.id)}
                  className={`min-h-[44px] px-4 py-2.5 rounded-[4px] text-[13px] font-semibold border inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    isAdded
                      ? 'bg-[#174D3A] text-[#FFFDF7] border-[#174D3A]'
                      : 'bg-[#FAF7F0] hover:bg-[#EFE7D6] text-[#0B1325] border-[#CFC4AE]'
                  }`}
                >
                  {isAdded ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{isMr ? 'पिशवीत जोडले' : 'Added to Bag'}</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4 text-[#8A3B28] shrink-0" />
                      <span>{isMr ? 'पिशवीत जोडा' : 'Add to Bag'}</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(`/books/${activeHeroBook.slug}`)}
                className="w-full min-h-[36px] text-[12.5px] font-medium text-[#14285C] hover:text-[#0B1325] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>
                  {isMr
                    ? 'संपूर्ण ग्रंथ परिचय, पिनकोड वितरण व अभिप्राय पहा'
                    : 'View Full Edition, Delivery Estimator & Reviews'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
