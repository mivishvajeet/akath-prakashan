import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Image as ImageIcon,
} from 'lucide-react';
import {
  BookRecord,
  AuthorRecord,
  FirstPageExcerpt,
} from '../types/publishing';
import { resolvePublicAssetUrl } from '../utils/githubPagesAdapter';
import { useLanguage } from '../i18n/translations';

export interface LookInsideModalProps {
  book: BookRecord;
  author?: AuthorRecord;
  excerpt?: FirstPageExcerpt;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (bookId: string, qty?: number) => void;
  onOrderNow: (bookId: string) => void;
  recentlyAdded?: boolean;
}

type PaperTheme = 'ivory' | 'sepia' | 'night';

interface ReaderPage {
  key: string;
  label: string;
  heading?: string;
  sublines?: string[];
  paragraphs: string[];
  highlight?: string;
  note?: string;
  illustrationUrl?: string;
  isCoverSpread?: boolean;
}

const PAPER_THEMES: Record<
  PaperTheme,
  {
    bg: string;
    surface: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    labelMr: string;
    labelEn: string;
  }
> = {
  ivory: {
    bg: 'bg-[#FAF7F0]',
    surface: 'bg-[#FFFDF8]',
    border: 'border-[#E2D8C4]',
    text: 'text-[#181A20]',
    muted: 'text-[#5A544A]',
    accent: 'text-[#14285C]',
    labelMr: 'अभिलेखीय कागद',
    labelEn: 'Archival Ivory',
  },
  sepia: {
    bg: 'bg-[#F3E9D4]',
    surface: 'bg-[#F8F0DF]',
    border: 'border-[#DAC9A8]',
    text: 'text-[#2C2117]',
    muted: 'text-[#6A5741]',
    accent: 'text-[#7D3A2A]',
    labelMr: 'उबदार सेपिया',
    labelEn: 'Warm Sepia',
  },
  night: {
    bg: 'bg-[#121622]',
    surface: 'bg-[#191F30]',
    border: 'border-[#2B334B]',
    text: 'text-[#EDE9DF]',
    muted: 'text-[#9DA5BA]',
    accent: 'text-[#E6C36B]',
    labelMr: 'रात्रीचे वाचन',
    labelEn: 'Night Ink',
  },
};

export const LookInsideModal: React.FC<LookInsideModalProps> = ({
  book,
  author,
  excerpt,
  isOpen,
  onClose,
  onAddToCart,
  onOrderNow,
  recentlyAdded = false,
}) => {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';
  const [pageIdx, setPageIdx] = useState(0);
  const [fontScale, setFontScale] = useState<number>(0); // -1, 0, 1, 2
  const [paperTheme, setPaperTheme] = useState<PaperTheme>('ivory');

  const pages = useMemo<ReaderPage[]>(() => {
    const built: ReaderPage[] = [];

    // 1. Title & Editorial Frontispiece Page
    built.push({
      key: 'frontispiece',
      label: isMr ? 'मुखपृष्ठ व परिचय' : 'Title & Editorial Note',
      heading: book.title,
      sublines: [
        author
          ? `${author.name}${author.transliteratedName ? ` (${author.transliteratedName})` : ''}`
          : book.publisher,
        `${book.category} · ${book.edition}${book.pageCount ? ` · ${book.pageCount} ${isMr ? 'पाने' : 'pages'}` : ''}`,
      ],
      paragraphs: [
        book.description,
        ...(book.editorialContext ? [book.editorialContext] : []),
      ],
      highlight: excerpt?.highlightedLine,
      note: excerpt?.editorialNote || book.provenanceLabel,
    });

    // 2. Folio Pages (if the book has multi-page First Page PDF folio pages)
    if (excerpt?.folioPages && excerpt.folioPages.length > 0) {
      excerpt.folioPages.forEach((fp, idx) => {
        built.push({
          key: `folio-${fp.pageNumber}-${idx}`,
          label: isMr ? fp.labelMarathi : fp.labelEnglish,
          heading: fp.heading,
          sublines: fp.sublines,
          paragraphs: fp.bodyLines,
          illustrationUrl: fp.illustrationUrl
            ? resolvePublicAssetUrl(fp.illustrationUrl)
            : undefined,
        });
      });
    } else if (excerpt?.excerptParagraphs && excerpt.excerptParagraphs.length > 0) {
      // Split excerpt paragraphs cleanly into balanced reading pages (3 paragraphs per page)
      const chunkSize = 3;
      for (let i = 0; i < excerpt.excerptParagraphs.length; i += chunkSize) {
        const chunk = excerpt.excerptParagraphs.slice(i, i + chunkSize);
        const pageNum = Math.floor(i / chunkSize) + 1;
        built.push({
          key: `excerpt-${pageNum}`,
          label: isMr ? `नमुना पान ${pageNum}` : `Sample Page ${pageNum}`,
          heading: i === 0 ? excerpt.openingHook : undefined,
          paragraphs: chunk,
          highlight: i === 0 ? excerpt.highlightedLine : undefined,
        });
      }
    }

    // 3. Full Jacket Spread / Gallery Plate (if available)
    const spreadUrl =
      book.coverSpreadUrl ||
      book.galleryImages?.[1]?.url ||
      book.galleryImages?.[0]?.url;
    if (spreadUrl) {
      built.push({
        key: 'jacket-spread',
        label: isMr ? 'पूर्ण मुखपृष्ठ वेष्टन' : 'Full Jacket Spread',
        heading: isMr ? 'प्रकाशन वेष्टन व मुद्रण रूप' : 'Edition Cover & Print Presentation',
        paragraphs: [
          book.shippingNote ||
            (isMr
              ? 'नांदेड येथून सुरक्षित पॅकिंगसह संपूर्ण भारतात ट्रॅक्ड बुक-पोस्ट वितरण.'
              : 'Dispatched with protective archival packaging via tracked book-post across India.'),
        ],
        illustrationUrl: resolvePublicAssetUrl(spreadUrl),
        isCoverSpread: true,
      });
    }

    return built;
  }, [book, author, excerpt, isMr]);

  useEffect(() => {
    if (isOpen) {
      setPageIdx(0);
    }
  }, [isOpen, book.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setPageIdx((prev) => Math.min(pages.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setPageIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pages.length, onClose]);

  if (!isOpen) return null;

  const theme = PAPER_THEMES[paperTheme];
  const currentPage = pages[Math.min(pageIdx, pages.length - 1)] || pages[0];
  const isAvailable = book.availability !== 'out_of_stock' && book.stock > 0;

  const fontSizeClass =
    fontScale <= -1
      ? 'text-[14.5px] sm:text-[15.5px]'
      : fontScale === 0
      ? 'text-[16px] sm:text-[17.5px]'
      : fontScale === 1
      ? 'text-[18px] sm:text-[19.5px]'
      : 'text-[20px] sm:text-[21.5px]';

  return (
    <div
      data-testid="look-inside-reader-modal"
      role="dialog"
      aria-modal="true"
      aria-label={isMr ? `${book.title} — नमुना वाचन` : `${book.title} — Look Inside`}
      className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-5 bg-[#0B1222]/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-[820px] max-h-[92vh] flex flex-col rounded-[6px] border ${theme.border} ${theme.bg} ${theme.text} shadow-[0_32px_80px_-20px_rgba(0,0,0,0.6)] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Reader Toolbar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b ${theme.border} ${theme.surface}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className={`w-4 h-4 shrink-0 ${theme.accent}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-[0.18em] opacity-75">
                {isMr ? 'नमुना वाचन · पहिलं पान' : 'Look Inside · Sample Preview'}
              </p>
              <p className="font-serif font-bold text-[15px] truncate">
                {book.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Paper Theme Selector */}
            <div
              className={`inline-flex items-center rounded-[4px] border ${theme.border} p-0.5`}
              role="group"
              aria-label={isMr ? 'कागद रंग निवडा' : 'Reading theme'}
            >
              {(['ivory', 'sepia', 'night'] as PaperTheme[]).map((tKey) => (
                <button
                  key={tKey}
                  type="button"
                  onClick={() => setPaperTheme(tKey)}
                  title={isMr ? PAPER_THEMES[tKey].labelMr : PAPER_THEMES[tKey].labelEn}
                  aria-label={isMr ? PAPER_THEMES[tKey].labelMr : PAPER_THEMES[tKey].labelEn}
                  className={`w-6 h-6 rounded-[3px] flex items-center justify-center transition-all cursor-pointer ${
                    paperTheme === tKey ? 'ring-2 ring-[#9E7D3F]' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border ${
                      tKey === 'ivory'
                        ? 'bg-[#FAF7F0] border-[#C9BC9F]'
                        : tKey === 'sepia'
                        ? 'bg-[#EFE1C2] border-[#B99E6F]'
                        : 'bg-[#191F30] border-[#4A5578]'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Font Size Controls */}
            <div className={`inline-flex items-center rounded-[4px] border ${theme.border}`}>
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.max(-1, s - 1))}
                disabled={fontScale <= -1}
                aria-label={isMr ? 'अक्षर लहान करा' : 'Decrease font size'}
                className="px-2 py-1.5 hover:opacity-80 disabled:opacity-35 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono font-semibold select-none">
                A
              </span>
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.min(2, s + 1))}
                disabled={fontScale >= 2}
                aria-label={isMr ? 'अक्षर मोठे करा' : 'Increase font size'}
                className="px-2 py-1.5 hover:opacity-80 disabled:opacity-35 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isMr ? 'बंद करा' : 'Close preview'}
              className={`w-8 h-8 rounded-[4px] border ${theme.border} flex items-center justify-center hover:opacity-80 cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Page Tabs Bar */}
        <div
          className={`flex items-center gap-1.5 px-4 sm:px-6 py-2 border-b ${theme.border} overflow-x-auto no-scrollbar`}
        >
          {pages.map((p, idx) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPageIdx(idx)}
              className={`px-2.5 py-1 rounded-[3px] text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                idx === pageIdx
                  ? 'bg-[#14285C] text-[#FFFFFF] font-semibold'
                  : `${theme.muted} hover:opacity-100`
              }`}
            >
              {p.isCoverSpread && <ImageIcon className="w-3 h-3" />}
              <span>
                {String(idx + 1).padStart(2, '0')} · {p.label}
              </span>
            </button>
          ))}
        </div>

        {/* Book Page Reading Canvas */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-10 lg:px-14 py-6 sm:py-8">
          <article
            className={`max-w-[62ch] mx-auto rounded-[4px] border ${theme.border} ${theme.surface} px-6 sm:px-10 py-7 sm:py-9 shadow-[0_12px_32px_-20px_rgba(11,18,34,0.25)] space-y-5`}
          >
            <div className="flex items-center justify-between text-[10.5px] font-mono uppercase tracking-[0.16em] opacity-70 pb-3 border-b border-current/15">
              <span>{currentPage.label}</span>
              <span>
                {isMr ? 'पान' : 'Page'} {pageIdx + 1} / {pages.length}
              </span>
            </div>

            {currentPage.heading && (
              <h2 className={`font-serif font-bold text-[22px] sm:text-[26px] leading-snug ${theme.accent}`}>
                {currentPage.heading}
              </h2>
            )}

            {currentPage.sublines && currentPage.sublines.length > 0 && (
              <div className={`space-y-1 text-[13px] font-serif ${theme.muted}`}>
                {currentPage.sublines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}

            {currentPage.illustrationUrl && (
              <div className={`rounded-[4px] overflow-hidden border ${theme.border} p-2`}>
                <img
                  src={currentPage.illustrationUrl}
                  alt={currentPage.heading || book.title}
                  className="w-full max-h-[340px] object-contain mx-auto"
                />
              </div>
            )}

            {currentPage.highlight && (
              <blockquote
                className={`border-l-2 border-[#9E7D3F] pl-4 py-1 italic font-serif text-[17px] leading-relaxed ${theme.accent}`}
              >
                “{currentPage.highlight}”
              </blockquote>
            )}

            <div className={`space-y-4 font-serif leading-[1.9] ${fontSizeClass}`}>
              {currentPage.paragraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            {currentPage.note && (
              <p className={`pt-4 border-t border-current/15 text-[12.5px] font-sans ${theme.muted}`}>
                {currentPage.note}
              </p>
            )}
          </article>
        </div>

        {/* Bottom Navigation + Direct Conversion Footer */}
        <div
          className={`px-4 sm:px-6 py-3.5 border-t ${theme.border} ${theme.surface} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
        >
          {/* Page Flip Controls */}
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <button
              type="button"
              onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
              disabled={pageIdx === 0}
              className={`min-h-[38px] px-3 py-1.5 rounded-[4px] border ${theme.border} text-[12.5px] font-medium inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer`}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{isMr ? 'मागील पान' : 'Prev'}</span>
            </button>
            <span className="text-[12px] font-mono tabular-nums px-2 opacity-80">
              {pageIdx + 1} / {pages.length}
            </span>
            <button
              type="button"
              onClick={() => setPageIdx((p) => Math.min(pages.length - 1, p + 1))}
              disabled={pageIdx >= pages.length - 1}
              className={`min-h-[38px] px-3 py-1.5 rounded-[4px] border ${theme.border} text-[12.5px] font-medium inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer`}
            >
              <span>{isMr ? 'पुढील पान' : 'Next'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Direct Edition Conversion Actions */}
          <div className="flex items-center justify-end gap-2">
            {isAvailable ? (
              <>
                <button
                  type="button"
                  onClick={() => onAddToCart(book.id, 1)}
                  className="min-h-[40px] px-4 py-2 rounded-[4px] border border-[#14285C]/35 bg-white text-[#14285C] hover:bg-[#14285C] hover:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {recentlyAdded ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>{isMr ? 'पिशवीत जोडले' : 'In Bag'}</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>
                        {isMr ? `पिशवीत जोडा · ₹${book.price}` : `Add · ₹${book.price}`}
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOrderNow(book.id);
                    onClose();
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#14285C] hover:bg-[#0C1A3E] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{isMr ? 'UPI ने लगेच मागवा' : 'Order via UPI'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <span className="text-[12.5px] font-semibold text-[#B91C1C]">
                {isMr ? 'सध्या साठा संपला आहे' : 'Currently Out of Stock'}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
