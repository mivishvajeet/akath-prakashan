import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  Feather,
  Check,
  ShoppingBag,
  FileEdit,
  CheckCircle2,
  Layers,
  Library,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Eye,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  BookRecord,
  AuthorRecord,
  EditorialArticle,
  FirstPageExcerpt,
} from '../types/publishing';
import { BookCoverArt } from '../components/BookCoverArt';
import { AnimatedTortoiseEmblem } from '../components/SarvamIllustrations';
import { HeroInteractiveBookPlinth } from '../components/HeroInteractiveShowcase';
import {
  CapabilitySpecimenPlate,
  JourneyStageGlyph,
} from '../components/PublishingCraftVisuals';
import {
  RotatingBookOrbitStage,
  AuthorStudioExperience,
} from '../components/AtmosphericOrbitBackdrop';
import {
  HalftoneBackdropPlate,
  HalftonePrintCardImage,
} from '../components/IndianHalftoneArt';
import { LookInsideModal } from '../components/LookInsideModal';
import { useLanguage } from '../i18n/translations';

interface HomeViewProps {
  books: BookRecord[];
  authors: AuthorRecord[];
  articles: EditorialArticle[];
  excerpts: FirstPageExcerpt[];
  onNavigate: (path: string) => void;
  onAddToCart: (bookId: string) => void;
  recentlyAddedBookId?: string | null;
}

const BOOK_ENGLISH_META: Record<
  string,
  {
    titleEn: string;
    authorEn: string;
    categoryEn: string;
    descriptionEn: string;
    formatEn: string;
  }
> = {
  'book-scholar-juice': {
    titleEn: 'Scholar Juice',
    authorEn: 'G. K. Ainapure',
    categoryEn: 'Long Short Stories',
    descriptionEn:
      'A deeply layered collection of contemporary long short stories exploring social realities, intellectual life, and human relationships with rare narrative precision.',
    formatEn: 'Paperback',
  },
  'book-dhukyachi-dulai': {
    titleEn: 'Dhukyachi Dulai',
    authorEn: 'Anuratna Waghmare',
    categoryEn: 'Travelogue',
    descriptionEn:
      'An evocative literary journey through the mist-laden valleys, monasteries, and quiet human rhythms of Bhutan, seen through a contemplative lens.',
    formatEn: 'Paperback',
  },
  'book-lokshahimadhye-samajmadhyamancha-vapar': {
    titleEn: 'Social Media in Democracy',
    authorEn: 'Akhilesh Pandit Yelkadre',
    categoryEn: 'Non-Fiction & Research',
    descriptionEn:
      'A rigorous examination of how digital platforms and social media shape public opinion, civic participation, and contemporary democratic institutions.',
    formatEn: 'Paperback',
  },
};

const PUBLISHING_CAPABILITIES = [
  {
    number: '01',
    titleEn: 'Manuscript Development',
    titleMr: 'हस्तलिखित विकास',
    descriptionEn:
      'Working with authors to shape, review and prepare manuscripts.',
    descriptionMr:
      'लेखकांसोबत संवाद साधून हस्तलिखिताची रचना, आशय आणि मांडणी प्रकाशनयोग्य करणे.',
    deliverableEn: 'Developmental Review',
    deliverableMr: 'संहिता मार्गदर्शन',
    Icon: FileEdit,
  },
  {
    number: '02',
    titleEn: 'Editing & Proofreading',
    titleMr: 'संपादन आणि मुद्रितशोधन',
    descriptionEn:
      'Improving language, structure, consistency and readability.',
    descriptionMr:
      'भाषा, वाक्यरचना, सुसूत्रता आणि वाचनसुलभता अधिक अचूक व समृद्ध करणे.',
    deliverableEn: 'Editorial Precision',
    deliverableMr: 'भाषासंस्कार व मुद्रितशोधन',
    Icon: CheckCircle2,
  },
  {
    number: '03',
    titleEn: 'Book Design & Production',
    titleMr: 'पुस्तक आरेखन आणि निर्मिती',
    descriptionEn: 'Cover design, typesetting, layout and print preparation.',
    descriptionMr:
      'आशयघन मुखपृष्ठ, देवनागरी अक्षरजुळणी, अंतर्गत मांडणी आणि छपाई पूर्वतयारी.',
    deliverableEn: 'Cover & Typesetting',
    deliverableMr: 'मुखपृष्ठ व अक्षरजुळणी',
    Icon: Layers,
  },
  {
    number: '04',
    titleEn: 'Publishing & Distribution',
    titleMr: 'प्रकाशन आणि वितरण',
    descriptionEn:
      'Publishing books and making them accessible to readers through available channels.',
    descriptionMr:
      'अधिकृत ISBN सह पुस्तके प्रकाशित करून ती उपलब्ध माध्यमांद्वारे वाचकांपर्यंत पोहोचवणे.',
    deliverableEn: 'ISBN-13 & Print Release',
    deliverableMr: 'ISBN व वाचक वितरण',
    Icon: Library,
  },
];

const PUBLISHING_JOURNEY_STAGES = [
  {
    step: '01',
    label: 'DISCOVER',
    descriptionEn: 'An author shares an idea or manuscript.',
    descriptionMr: 'लेखक आपली कल्पना किंवा हस्तलिखित संपादकीय कक्षाकडे पाठवतो.',
    milestoneEn: 'Stage 01 · Submission',
    milestoneMr: 'टप्पा ०१ · संहिता सादरीकरण',
  },
  {
    step: '02',
    label: 'REVIEW',
    descriptionEn: 'The manuscript is evaluated for publishing suitability.',
    descriptionMr: 'प्रकाशनयोग्यता आणि वाङ्मयीन गुणवत्तेसाठी संहितेचे परीक्षण केले जाते.',
    milestoneEn: 'Stage 02 · Evaluation',
    milestoneMr: 'टप्पा ०२ · वाङ्मयीन मूल्यमापन',
  },
  {
    step: '03',
    label: 'DEVELOP',
    descriptionEn: 'Editing, proofreading and manuscript preparation.',
    descriptionMr: 'संपादन, मुद्रितशोधन आणि अंतिम संहिता सज्जता केली जाते.',
    milestoneEn: 'Stage 03 · Editorial',
    milestoneMr: 'टप्पा ०३ · संपादन संस्कार',
  },
  {
    step: '04',
    label: 'PRODUCE',
    descriptionEn: 'Design, typesetting and printing.',
    descriptionMr: 'मुखपृष्ठ आरेखन, अक्षरजुळणी आणि दर्जेदार छपाई केली जाते.',
    milestoneEn: 'Stage 04 · Production',
    milestoneMr: 'टप्पा ०४ · मुद्रण निर्मिती',
  },
  {
    step: '05',
    label: 'PUBLISH',
    descriptionEn: 'The finished book reaches readers.',
    descriptionMr: 'तयार झालेले पुस्तक वाचकांच्या हाती पोहोचते.',
    milestoneEn: 'Stage 05 · Release',
    milestoneMr: 'टप्पा ०५ · ग्रंथ प्रकाशन',
  },
];

export const HomeView: React.FC<HomeViewProps> = React.memo(({
  books,
  authors,
  articles,
  excerpts,
  onNavigate,
  onAddToCart,
  recentlyAddedBookId,
}) => {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';
  const prefersReducedMotion = useReducedMotion();

  const heroRevealContainer = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: prefersReducedMotion ? 0 : 0.09,
        delayChildren: prefersReducedMotion ? 0 : 0.03,
      },
    },
  };

  const heroRevealItem = {
    hidden: prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 1, y: 8 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: prefersReducedMotion ? 0 : 0.45,
        ease: [0.22, 1, 0.36, 1] as const,
      },
    },
  };

  const heroHairlineItem = {
    hidden: prefersReducedMotion
      ? { opacity: 1, scaleX: 1 }
      : { opacity: 0, scaleX: 0.35 },
    visible: {
      opacity: 1,
      scaleX: 1,
      transition: {
        duration: prefersReducedMotion ? 0 : 0.45,
        ease: [0.22, 1, 0.36, 1] as const,
      },
    },
  };

  const [selectedBookId, setSelectedBookId] = useState<string>(
    books[0]?.id || 'book-scholar-juice'
  );
  const [previewBookId, setPreviewBookId] = useState<string | null>(null);
  const [showFullSpread, setShowFullSpread] = useState<boolean>(false);
  const [activeBookRailIndex, setActiveBookRailIndex] = useState<number>(0);
  const [activeCapabilityIdx, setActiveCapabilityIdx] = useState<number>(0);
  const [activeJourneyIdx, setActiveJourneyIdx] = useState<number>(0);
  const [isJourneyAuto, setIsJourneyAuto] = useState<boolean>(true);
  const [isJourneyHovered, setIsJourneyHovered] = useState<boolean>(false);
  const [isJourneyVisible, setIsJourneyVisible] = useState<boolean>(false);

  const catalogRailRef = useRef<HTMLDivElement | null>(null);
  const catalogScrollRafRef = useRef<number | null>(null);
  const journeySectionRef = useRef<HTMLElement | null>(null);

  // Pause How We Publish auto-progression when scrolled out of viewport
  useEffect(() => {
    const node = journeySectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsJourneyVisible(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.15 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (
      !isJourneyAuto ||
      isJourneyHovered ||
      !isJourneyVisible ||
      prefersReducedMotion
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveJourneyIdx((prev) => (prev + 1) % PUBLISHING_JOURNEY_STAGES.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [isJourneyAuto, isJourneyHovered, isJourneyVisible, prefersReducedMotion]);

  const handleCatalogRailScroll = () => {
    if (catalogScrollRafRef.current !== null) return;
    catalogScrollRafRef.current = window.requestAnimationFrame(() => {
      catalogScrollRafRef.current = null;
      const container = catalogRailRef.current;
      if (!container || books.length === 0) return;
      const cards = Array.from(container.children) as HTMLElement[];
      if (cards.length === 0) return;
      const scrollLeft = container.scrollLeft;
      let closestIdx = 0;
      let minDistance = Number.POSITIVE_INFINITY;
      cards.forEach((card, idx) => {
        const distance = Math.abs(card.offsetLeft - scrollLeft);
        if (distance < minDistance) {
          minDistance = distance;
          closestIdx = idx;
        }
      });
      setActiveBookRailIndex((prev) =>
        prev !== closestIdx ? closestIdx : prev
      );
    });
  };

  const scrollToBookCard = (index: number) => {
    const clampedIdx = Math.max(0, Math.min(books.length - 1, index));
    setActiveBookRailIndex(clampedIdx);
    const container = catalogRailRef.current;
    if (!container) return;
    const targetCard = container.children[clampedIdx] as
      | HTMLElement
      | undefined;
    if (targetCard) {
      container.scrollTo({
        left: targetCard.offsetLeft,
        behavior: 'smooth',
      });
    }
  };

  const activeHeroBook =
    books.find((b) => b.id === selectedBookId) || books[0];
  const activeHeroIndex = activeHeroBook
    ? Math.max(
        0,
        books.findIndex((b) => b.id === activeHeroBook.id)
      )
    : 0;
  const activeHeroAuthor = activeHeroBook
    ? authors.find((a) => a.id === activeHeroBook.authorId)
    : undefined;
  const activeHeroEnMeta = activeHeroBook
    ? BOOK_ENGLISH_META[activeHeroBook.id]
    : undefined;

  const secondaryBooks = books.filter((b) => b.id !== activeHeroBook?.id);
  const featuredExcerpt = excerpts[0];
  const featuredArticle = articles[0];
  const previewBook = previewBookId
    ? books.find((b) => b.id === previewBookId) || null
    : null;
  const previewAuthor = previewBook
    ? authors.find((a) => a.id === previewBook.authorId)
    : undefined;
  const previewExcerpt = previewBook
    ? excerpts.find(
        (e) =>
          e.id === previewBook.firstPageExcerptId || e.bookId === previewBook.id
      )
    : undefined;

  return (
    <div
      style={{
        backgroundColor: '#FBF7EE',
        overflowX: 'clip',
      }}
      className="relative text-[#1C1917] w-full max-w-[100vw] overflow-x-hidden"
    >
      {/* =====================================================================
          1. HERO — UNBOXED EDITORIAL TYPOGRAPHY IN OPEN SANDSTONE ARCHWAY SKY
          ===================================================================== */}
      <section
        data-testid="home-publishing-hero"
        className="akath-io-section is-visible relative z-10 w-full overflow-hidden border-b border-[#E4DCCB] bg-[#FAF7F0] pb-14 sm:pb-18 lg:pb-22"
      >
        {/* Full-Bleed Atmospheric Editorial Publishing Hero — Vivid Halftone Backdrop + Feather-Soft Mist Behind Crisp Centered Text + Books Below */}
        <div className="relative w-full bg-[#FAF7F0] overflow-hidden pt-11 sm:pt-14 lg:pt-16 pb-8 sm:pb-10 lg:pb-12">
          <HalftoneBackdropPlate
            scene="heritage-tram"
            priority={true}
            isMr={isMr}
            objectPosition="responsive"
            imgClassName="object-[56%_76%] sm:object-[52%_78%] lg:object-[center_82%]"
          />

          {/* Minimal Bottom Horizon Seam Feather into Featured Editions Canvas — Keeps Full Upper & Mid Artwork Vivid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 sm:h-20"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,247,240,0) 0%, rgba(250,247,240,0.82) 74%, #FAF7F0 100%)',
            }}
          />

          <div className="w-full max-w-[1120px] mx-auto px-4 sm:px-8 lg:px-12 relative z-20 min-w-0 flex flex-col items-center">
            {/* Centered Unboxed High-Contrast Publishing House Typography with Seamless Feathered Archival Mist Behind Text Only */}
            <motion.div
              data-testid="home-hero-identity-column"
              variants={heroRevealContainer}
              initial="hidden"
              animate="visible"
              className="relative isolate w-full max-w-[660px] mx-auto flex flex-col items-center text-center space-y-4 sm:space-y-5 py-3 sm:py-4"
            >
              {/* Invisible-Edge Soft Archival Mist Anchored Tightly Behind Typography — 100% Clear Text, Zero Box, Full Vivid Art Around It */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-5 sm:-inset-x-10 -inset-y-4 sm:-inset-y-6 -z-10 rounded-[48px] bg-[#FAF7F0]/92 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-2 sm:-inset-x-5 -inset-y-1 sm:-inset-y-2 -z-10 rounded-[36px] bg-[#FAF7F0]/75 blur-xl"
              />

              <motion.p
                variants={heroRevealItem}
                className="text-[11px] font-mono font-semibold uppercase tracking-[0.22em] text-[#7D3A2A]"
              >
                {isMr
                  ? 'अकथ प्रकाशन · स्वतंत्र मराठी साहित्य'
                  : 'Akath Prakashan · Marathi Literary House'}
              </motion.p>

              <h1
                data-testid="home-hero-main-headline"
                className="w-full font-serif not-italic text-[#0B1222] text-center [text-wrap:balance]"
              >
                <motion.span
                  variants={heroRevealItem}
                  className="block font-semibold text-[clamp(2rem,6vw,2.8rem)] sm:text-[clamp(2.55rem,4.4vw,3.35rem)] lg:text-[clamp(2.9rem,3.6vw,3.7rem)] leading-[1.14] text-[#0B1222]"
                >
                  {isMr ? 'शब्दांना पुस्तकाचं रूप देणारी' : 'Every story deserves'}{' '}
                </motion.span>
                <motion.span
                  variants={heroRevealItem}
                  className="block mt-1 font-bold text-[clamp(2.25rem,7.2vw,3.25rem)] sm:text-[clamp(2.95rem,5vw,3.9rem)] lg:text-[clamp(3.3rem,4.1vw,4.25rem)] leading-[1.08] text-[#14285C]"
                >
                  {isMr ? 'प्रकाशन संस्था.' : 'a place on the shelf.'}
                </motion.span>
              </h1>

              {/* Restrained 1px Editorial Brass Hairline */}
              <motion.div
                variants={heroHairlineItem}
                aria-hidden="true"
                className="pt-0.5 origin-center"
              >
                <span className="block w-14 h-px bg-[#9A7534]" />
              </motion.div>

              <motion.p
                variants={heroRevealItem}
                data-testid="home-hero-supporting-line"
                className="max-w-[46ch] mx-auto text-center text-[17px] sm:text-[18.5px] lg:text-[20px] font-serif not-italic font-semibold text-[#14285C] leading-[1.44]"
              >
                {isMr
                  ? 'नवे स्वर शोधतो. कथांना आकार देतो. पुस्तके प्रकाशित करतो.'
                  : 'Discovering voices. Shaping stories. Publishing books.'}
              </motion.p>

              <motion.p
                variants={heroRevealItem}
                className="text-[14.5px] sm:text-[15.5px] font-sans not-italic font-medium text-[#161922] leading-[1.74] max-w-[54ch] mx-auto text-center"
              >
                {isMr
                  ? 'अकथ प्रकाशनमध्ये आम्ही अर्थपूर्ण मराठी लेखनाला जिवंत रूप देतो — मूळ कथा, वैयक्तिक अनुभव आणि विचार वाचनीय, जपण्याजोग्या व इतरांपर्यंत पोहोचणाऱ्या पुस्तकांत घडवण्यासाठी लेखकांसोबत काम करतो.'
                  : 'At Akath Prakashan, we bring meaningful Marathi writing to life — working with authors to turn original stories, personal narratives and ideas into books worth reading, sharing and keeping.'}
              </motion.p>

              {/* Standard-Grade Sharp-Corner Primary & Secondary Actions */}
              <motion.div
                variants={heroRevealItem}
                className="w-full flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-1.5 max-w-sm sm:max-w-none mx-auto"
              >
                <button
                  type="button"
                  onClick={() => onNavigate('/books')}
                  className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-[4px] bg-[#14285C] hover:bg-[#0C1A3E] text-[#FFFFFF] border border-[#0B1736] font-medium text-sm tracking-[0.01em] shadow-[0_12px_24px_-10px_rgba(11,18,34,0.52)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-4 h-4 text-[#E6C36B]" />
                  <span>{isMr ? 'आमची पुस्तके पहा' : 'Explore Our Books'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/submit-manuscript')}
                  className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-[4px] bg-[#FFFFFF]/95 hover:bg-[#14285C] text-[#14285C] hover:text-[#FFFFFF] border border-[#14285C]/35 hover:border-[#14285C] font-medium text-sm tracking-[0.01em] shadow-[0_8px_20px_-10px_rgba(11,18,34,0.28)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Feather className="w-4 h-4 text-[#9E3D28]" />
                  <span>
                    {isMr ? 'आमच्यासोबत प्रकाशित करा' : 'Publish With Us'}
                  </span>
                </button>
              </motion.div>

              {/* Quiet Institutional Colophon Metadata Line */}
              <motion.div
                variants={heroRevealItem}
                className="pt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#2F2B24]"
              >
                <span>
                  {isMr ? 'नांदेड, महाराष्ट्र' : 'Nanded, Maharashtra'}
                </span>
                <span aria-hidden="true" className="text-[#8F7A56]">
                  ·
                </span>
                <span>
                  {isMr ? 'ISBN प्रमाणित आवृत्त्या' : 'ISBN Registered Editions'}
                </span>
                <span aria-hidden="true" className="text-[#8F7A56]">
                  ·
                </span>
                <span>
                  {isMr ? 'भारतभर थेट वितरण' : 'Pan-India Dispatch'}
                </span>
              </motion.div>
            </motion.div>

            {/* Centered Curated Published Books Trio Directly Underneath the Hero Typography */}
            {activeHeroBook && (
              <div className="w-full flex flex-col items-center justify-center mt-8 sm:mt-10 lg:mt-11">
                <div className="relative w-full max-w-[340px] sm:max-w-[440px] lg:max-w-[500px] h-[230px] sm:h-[275px] lg:h-[305px] flex items-end justify-center pb-5">
                  {/* Soft Ground Contact Shadow Under Book Trio */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 w-[76%] h-6 rounded-full blur-xl bg-[#0B1222]/28"
                  />

                  {/* Left Flanking Edition */}
                  {secondaryBooks[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBookId(secondaryBooks[0].id);
                        setShowFullSpread(false);
                      }}
                      aria-label={
                        isMr
                          ? secondaryBooks[0].title
                          : BOOK_ENGLISH_META[secondaryBooks[0].id]?.titleEn ||
                            secondaryBooks[0].title
                      }
                      className="group absolute left-3 sm:left-8 lg:left-10 bottom-6 z-10 w-[112px] sm:w-[136px] lg:w-[152px] -rotate-[7deg] hover:-rotate-[4deg] hover:-translate-y-2 transition-transform duration-300 cursor-pointer focus:outline-none"
                    >
                      <div className="rounded-[3px] overflow-hidden shadow-[0_18px_36px_-14px_rgba(11,18,34,0.45)] ring-1 ring-[#14285C]/15">
                        <BookCoverArt
                          book={secondaryBooks[0]}
                          author={authors.find(
                            (a) => a.id === secondaryBooks[0].authorId
                          )}
                          showSpine={true}
                          sizes="(max-width: 640px) 120px, 160px"
                        />
                      </div>
                    </button>
                  )}

                  {/* Right Flanking Edition */}
                  {secondaryBooks[1] && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBookId(secondaryBooks[1].id);
                        setShowFullSpread(false);
                      }}
                      aria-label={
                        isMr
                          ? secondaryBooks[1].title
                          : BOOK_ENGLISH_META[secondaryBooks[1].id]?.titleEn ||
                            secondaryBooks[1].title
                      }
                      className="group absolute right-3 sm:right-8 lg:right-10 bottom-6 z-10 w-[112px] sm:w-[136px] lg:w-[152px] rotate-[7deg] hover:rotate-[4deg] hover:-translate-y-2 transition-transform duration-300 cursor-pointer focus:outline-none"
                    >
                      <div className="rounded-[3px] overflow-hidden shadow-[0_18px_36px_-14px_rgba(11,18,34,0.45)] ring-1 ring-[#14285C]/15">
                        <BookCoverArt
                          book={secondaryBooks[1]}
                          author={authors.find(
                            (a) => a.id === secondaryBooks[1].authorId
                          )}
                          showSpine={true}
                          sizes="(max-width: 640px) 120px, 160px"
                        />
                      </div>
                    </button>
                  )}

                  {/* Center Lead Featured Edition */}
                  <button
                    type="button"
                    onClick={() => onNavigate(`/books/${activeHeroBook.id}`)}
                    aria-label={
                      isMr
                        ? activeHeroBook.title
                        : activeHeroEnMeta?.titleEn || activeHeroBook.title
                    }
                    className="group relative z-20 w-[138px] sm:w-[168px] lg:w-[186px] -translate-y-1 hover:-translate-y-3 transition-transform duration-300 cursor-pointer focus:outline-none"
                  >
                    <div className="rounded-[3px] overflow-hidden shadow-[0_26px_52px_-16px_rgba(11,18,34,0.52)] ring-1 ring-[#FFFFFF]/45">
                      <BookCoverArt
                        book={activeHeroBook}
                        author={activeHeroAuthor}
                        showSpine={true}
                        priority={true}
                        sizes="(max-width: 640px) 145px, 195px"
                      />
                    </div>
                  </button>
                </div>

                {/* Subtle Archival Edition Caption Centered Under Book Trio + Instant Look Inside Trigger */}
                <div className="mt-1 inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 bg-[#FAF7F0]/94 backdrop-blur-sm border-y border-[#D4C7AD] px-4 py-1.5 text-[11.5px] font-serif text-[#14285C]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7D3A2A]">
                    {isMr ? 'निवडक आवृत्ती' : 'In Print'}
                  </span>
                  <span aria-hidden="true" className="text-[#C2B394]">
                    ·
                  </span>
                  <span className="font-semibold text-[#0B1222]">
                    {isMr
                      ? activeHeroBook.title
                      : activeHeroEnMeta?.titleEn || activeHeroBook.title}
                  </span>
                  {activeHeroAuthor && (
                    <>
                      <span aria-hidden="true" className="text-[#C2B394]">
                        —
                      </span>
                      <span className="text-[#4B463E]">
                        {isMr
                          ? activeHeroAuthor.name
                          : activeHeroEnMeta?.authorEn || activeHeroAuthor.name}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-[#C2B394] hidden sm:inline">
                    |
                  </span>
                  <button
                    type="button"
                    data-testid="hero-look-inside-btn"
                    onClick={() => setPreviewBookId(activeHeroBook.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[3px] bg-[#14285C] hover:bg-[#0B1736] text-[#FFFDF7] font-sans text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    <Eye className="w-3 h-3 text-[#E6C36B]" />
                    <span>{isMr ? 'नमुना पान वाचा' : 'Look Inside'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Featured Edition Selector Tabs & Interactive 3D Book Showcase Plinth */}
        <div className="w-full max-w-[1120px] mx-auto px-4 sm:px-8 lg:px-12 relative z-20 pt-2 sm:pt-3 min-w-0 space-y-5 sm:space-y-6">
          <div className="w-full min-w-0 space-y-2.5">
            <p className="text-center text-[11px] font-mono uppercase tracking-[0.18em] text-[#5A554C]">
              {isMr ? 'निवडक प्रकाशित आवृत्त्या' : 'Featured Editions in Print'}
            </p>
            <div
              data-testid="home-hero-anchors-rail"
              className="akath-swipe-rail flex flex-nowrap items-center justify-start sm:justify-center gap-x-6 gap-y-2 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory w-full pb-1 sm:pb-0 border-b border-[#E3DAC6] max-w-2xl mx-auto"
            >
              {books.map((book, idx) => {
                const isSelected = book.id === activeHeroBook?.id;
                const enMeta = BOOK_ENGLISH_META[book.id];
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => {
                      setSelectedBookId(book.id);
                      setShowFullSpread(false);
                    }}
                    className={`snap-start shrink-0 min-h-[40px] pb-2.5 text-xs sm:text-[13.5px] font-serif transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 border-b-2 -mb-px ${
                      isSelected
                        ? 'border-[#1E357A] text-[#1E357A] font-semibold'
                        : 'border-transparent text-[#57534E] hover:text-[#181A20]'
                    }`}
                  >
                    <span className="font-mono text-[10.5px] opacity-70 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="max-w-[180px] sm:max-w-none truncate">
                      {isMr ? book.title : enMeta?.titleEn || book.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive 3D Tilt & Open-Page Folio Edition Showcase */}
          {activeHeroBook && (
            <HeroInteractiveBookPlinth
              books={books}
              authors={authors}
              activeHeroBook={activeHeroBook}
              activeHeroAuthor={activeHeroAuthor}
              activeHeroIndex={activeHeroIndex}
              activeHeroEnMeta={activeHeroEnMeta}
              secondaryBooks={secondaryBooks}
              bookEnglishMeta={BOOK_ENGLISH_META}
              isMr={isMr}
              showFullSpread={showFullSpread}
              setShowFullSpread={setShowFullSpread}
              setSelectedBookId={setSelectedBookId}
              onNavigate={onNavigate}
              onAddToCart={onAddToCart}
              recentlyAddedBookId={recentlyAddedBookId}
            />
          )}
        </div>
      </section>

      {/* =====================================================================
          2. WHAT WE DO — 2K CONNAUGHT COLONNADE ARCHITECTURAL CRAFT ATELIER
          ===================================================================== */}
      <section
        data-testid="home-what-we-do"
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden py-16 sm:py-22 lg:py-26 border-b border-[#E4DCCB] bg-[#FAF7F0]"
      >
        {/* Crisp 2K Monochrome Indigo Heritage Colonnade Backdrop (Anchored Cleanly to Prevent Vertical Stretch Blur) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[440px] sm:h-[520px] lg:h-[600px] overflow-hidden"
        >
          <HalftoneBackdropPlate
            scene="connaught-colonnade"
            isMr={isMr}
            objectPosition="center 38%"
            opacityClass="opacity-[0.34]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,247,240,0.68) 0%, rgba(250,247,240,0.44) 44%, rgba(250,247,240,0.92) 82%, #FAF7F0 100%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-4 sm:px-8 lg:px-12 space-y-8 sm:space-y-10 min-w-0">
          {/* Center-Aligned Editorial Section Header */}
          <div className="max-w-2xl mx-auto text-center space-y-3">
            <div className="flex items-center justify-center gap-3 text-[11px] font-mono font-medium uppercase tracking-[0.2em]">
              <p className="text-[#7D3A2A]">
                {isMr ? '०१ · प्रकाशन कार्यकक्षा' : '01 · WHAT WE DO'}
              </p>
              <span className="md:hidden text-[#1E357A]">
                {isMr ? 'निवडा / स्वाइप करा →' : 'Tap or Swipe →'}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif not-italic font-semibold text-[#0F1117] leading-tight">
              From Manuscript to Bookshelf.
            </h2>
            <p className="text-sm sm:text-[15.5px] font-medium text-[#2A2723] max-w-xl mx-auto leading-relaxed">
              {isMr
                ? 'हस्तलिखिताच्या पहिल्या मसुद्यापासून वाचकांच्या हातातील पुस्तकापर्यंत संपूर्ण संपादकीय आणि मुद्रण प्रक्रिया.'
                : 'Four editorial crafts guiding a writer’s raw manuscript to an enduring finished book in print.'}
            </p>
          </div>

          {/* Horizontal 4-Stage Selector -> Clean Specimen Showcase Below */}
          <div className="space-y-5 sm:space-y-6 min-w-0">
            <div
              data-testid="what-we-do-swipe-rail"
              className="akath-swipe-rail flex md:grid md:grid-cols-2 lg:grid-cols-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory gap-3 sm:gap-4 w-full max-w-full pb-1.5 md:pb-0"
            >
              {PUBLISHING_CAPABILITIES.map((item, idx) => {
                const IconComponent = item.Icon;
                const isActive = activeCapabilityIdx === idx;
                return (
                  <article
                    key={item.number}
                    data-testid={`capability-card-${item.number}`}
                    onClick={() => setActiveCapabilityIdx(idx)}
                    onMouseEnter={() => setActiveCapabilityIdx(idx)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveCapabilityIdx(idx);
                      }
                    }}
                    className={`relative snap-start shrink-0 w-[78vw] max-w-[260px] sm:w-[255px] md:w-full cursor-pointer transition-all duration-200 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between overflow-hidden ${
                      isActive
                        ? 'bg-[#FFFDF9] border-[#1E357A] shadow-[0_14px_30px_-18px_rgba(30,53,122,0.25)]'
                        : 'bg-[#FFFDF9]/85 border-[#E3DAC6] hover:bg-[#FFFDF9] hover:border-[#1E357A]/40'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="what-we-do-active-bar"
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#1E357A] via-[#D9533C] to-[#E8B84B]"
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums transition-colors ${
                          isActive ? 'text-[#1E357A]' : 'text-[#5A554C]'
                        }`}
                      >
                        {item.number}
                      </span>
                      <IconComponent
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          isActive ? 'text-[#D9533C]' : 'text-[#5A554C]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-[15.5px] sm:text-[16.5px] font-serif not-italic font-semibold leading-snug text-[#181A20]">
                        {isMr ? item.titleMr : item.titleEn}
                      </h3>
                      <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#5A554C] truncate">
                        {isMr ? item.deliverableMr : item.deliverableEn}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>

            <CapabilitySpecimenPlate
              activeIndex={activeCapabilityIdx}
              isMr={isMr}
              onSelectIndex={setActiveCapabilityIdx}
              title={
                isMr
                  ? PUBLISHING_CAPABILITIES[activeCapabilityIdx]?.titleMr || ''
                  : PUBLISHING_CAPABILITIES[activeCapabilityIdx]?.titleEn || ''
              }
              deliverable={
                isMr
                  ? PUBLISHING_CAPABILITIES[activeCapabilityIdx]
                      ?.deliverableMr || ''
                  : PUBLISHING_CAPABILITIES[activeCapabilityIdx]
                      ?.deliverableEn || ''
              }
              description={
                isMr
                  ? PUBLISHING_CAPABILITIES[activeCapabilityIdx]
                      ?.descriptionMr || ''
                  : PUBLISHING_CAPABILITIES[activeCapabilityIdx]
                      ?.descriptionEn || ''
              }
            />
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. HOW WE PUBLISH — 2K HIMALAYAN MOUNTAIN JOURNEY CHAPTER (NO MANDIR)
          ===================================================================== */}
      <section
        ref={journeySectionRef}
        data-testid="home-how-we-publish"
        onMouseEnter={() => setIsJourneyHovered(true)}
        onMouseLeave={() => setIsJourneyHovered(false)}
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden py-14 sm:py-18 lg:py-24 border-b border-white/10 bg-[#0E1838] text-[#FFFDF7]"
      >
        {/* 2K Ladakh Winding Highway & Mountain Valley Halftone Artwork — Literal Metaphor for the Publishing Journey */}
        <HalftoneBackdropPlate
          scene="ladakh-highway"
          isMr={isMr}
          opacityClass="opacity-65"
        />

        {/* Refined Midnight Indigo Contrast Scrim — High-Legibility White & Gold Typography Over Crisp Peaks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,21,48,0.84) 0%, rgba(12,21,48,0.56) 46%, rgba(12,21,48,0.88) 100%)',
          }}
        />

        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 lg:px-12 space-y-10 sm:space-y-12 relative z-10 min-w-0">
          {/* Center-Aligned Header */}
          <div className="max-w-3xl mx-auto text-center space-y-3">
            <div className="flex items-center justify-center gap-3">
              <p className="text-[11px] font-mono font-medium uppercase tracking-[0.2em] text-[#E8C56E]">
                {isMr ? '०२ · प्रकाशन प्रवास' : '02 · HOW WE PUBLISH'}
              </p>
              <span className="lg:hidden text-[10.5px] font-mono font-medium uppercase tracking-[0.14em] text-[#E8C56E]/90">
                {isMr ? 'टप्पे निवडा' : 'Tap a Stage'}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif not-italic font-semibold text-[#FFFDF7] leading-tight">
              An Idea Becomes a Book.
            </h2>
            <p className="hidden sm:block text-[11px] font-mono uppercase tracking-[0.18em] text-[#FFFDF7]/70">
              01 DISCOVER → 02 REVIEW → 03 DEVELOP → 04 PRODUCE → 05 PUBLISH
            </p>
          </div>

          <div className="relative">
            {/* Desktop Undulating Gold Ink Thread */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1000 120"
              preserveAspectRatio="none"
              className="hidden lg:block pointer-events-none absolute top-[18px] inset-x-[7%] w-[86%] h-[88px] overflow-visible z-0"
            >
              <path
                d="M 0 28 C 110 28, 140 84, 250 84 C 360 84, 390 28, 500 28 C 610 28, 640 84, 750 84 C 860 84, 890 28, 1000 28"
                fill="none"
                stroke="#FFD966"
                strokeOpacity="0.32"
                strokeWidth="1.6"
                className="akath-stage-flow-line"
              />
              <path
                d="M 0 28 C 110 28, 140 84, 250 84 C 360 84, 390 28, 500 28 C 610 28, 640 84, 750 84 C 860 84, 890 28, 1000 28"
                fill="none"
                stroke="#FFD966"
                strokeWidth="2.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="100"
                strokeDashoffset={
                  100 -
                  (activeJourneyIdx / (PUBLISHING_JOURNEY_STAGES.length - 1)) *
                    100
                }
                style={{
                  transition:
                    'stroke-dashoffset 420ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            </svg>

            {/* Mobile Vertical List (<md), Tablet 2-Col Grid (md–lg), & Desktop 5-Col Constellation Wave (lg+) */}
            <ol
              data-testid="how-we-publish-swipe-rail"
              className="relative z-10 flex flex-col gap-3 md:grid md:grid-cols-2 lg:grid-cols-5 md:gap-4 lg:gap-6 items-stretch lg:items-start w-full max-w-full"
            >
              {PUBLISHING_JOURNEY_STAGES.map((stage, idx) => {
                const isActive = idx === activeJourneyIdx;
                const isReached = idx <= activeJourneyIdx;
                const isLowerArc = idx % 2 === 1;
                const isLastOddTabletCard =
                  idx === PUBLISHING_JOURNEY_STAGES.length - 1;
                return (
                  <li
                    key={stage.step}
                    data-testid={`publishing-journey-step-${stage.step}`}
                    onClick={() => {
                      setActiveJourneyIdx(idx);
                      setIsJourneyAuto(false);
                    }}
                    onMouseEnter={() => setActiveJourneyIdx(idx)}
                    className={`relative w-full lg:w-auto flex flex-row lg:flex-col items-start lg:items-center lg:text-center gap-3.5 lg:gap-0 p-4 lg:p-0 rounded-2xl lg:rounded-none border lg:border-0 transition-colors cursor-pointer group ${
                      isLastOddTabletCard ? 'md:col-span-2 lg:col-span-1' : ''
                    } ${
                      isActive
                        ? 'bg-[#121C45]/85 lg:bg-transparent border-[#FFD966]/60'
                        : 'bg-[#121C45]/55 lg:bg-transparent border-white/15 hover:bg-[#121C45]/75 lg:hover:bg-transparent'
                    } ${isLowerArc ? 'lg:pt-14' : 'lg:pt-0'}`}
                  >
                    {/* Mobile Vertical Connector Thread */}
                    {idx < PUBLISHING_JOURNEY_STAGES.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="md:hidden absolute left-[37px] top-[58px] bottom-[-18px] w-px bg-[#FFD966]/35 pointer-events-none"
                      />
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveJourneyIdx(idx);
                        setIsJourneyAuto(false);
                      }}
                      aria-label={`${stage.step}. ${stage.label}`}
                      aria-current={isActive ? 'step' : undefined}
                      className={`relative z-10 w-11 h-11 lg:w-12 lg:h-12 shrink-0 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer border ${
                        isActive
                          ? 'bg-[#FFD966] border-[#FFD966] shadow-[0_0_24px_rgba(255,217,102,0.45)] scale-105'
                          : isReached
                          ? 'bg-[#243B8A] border-[#FFD966] text-[#FFD966]'
                          : 'bg-[#111B3E] border-[#FFFDF7]/35 group-hover:border-[#FFD966]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="akath-medallion-pulse pointer-events-none absolute -inset-1.5 rounded-full border border-[#FFD966]"
                        />
                      )}
                      <JourneyStageGlyph index={idx} isActive={isActive} />
                    </button>

                    <span
                      aria-hidden="true"
                      className={`hidden lg:block w-px h-5 my-2.5 transition-colors ${
                        isActive ? 'bg-[#FFD966]' : 'bg-[#FFFDF7]/25'
                      }`}
                    />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between lg:justify-center gap-1.5 lg:gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`font-serif text-lg lg:text-2xl font-semibold leading-none tabular-nums transition-colors ${
                              isActive ? 'text-[#FFD966]' : 'text-[#FFFDF7]/50'
                            }`}
                          >
                            {stage.step}
                          </span>
                          <h3 className="font-mono text-xs sm:text-[13px] lg:text-sm font-semibold uppercase tracking-[0.12em] text-[#FFFDF7]">
                            {stage.step}. {stage.label}
                          </h3>
                        </div>
                        <span className="lg:hidden text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#FFD966] shrink-0">
                          {isMr ? `टप्पा ${stage.step}` : `0${idx + 1}/05`}
                        </span>
                      </div>

                      <p className="text-[13px] lg:text-[13.5px] text-[#FFFDF7]/90 leading-relaxed max-w-none lg:max-w-[24ch] lg:mx-auto">
                        {isMr ? stage.descriptionMr : stage.descriptionEn}
                      </p>

                      <div className="pt-0.5 lg:pt-1 flex items-center lg:justify-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#FFD966]/95">
                        <span
                          aria-hidden="true"
                          className={`hidden sm:inline-block w-3 lg:w-4 h-px ${
                            isActive ? 'bg-[#EF6855]' : 'bg-[#FFFDF7]/35'
                          }`}
                        />
                        <span>
                          {isMr ? stage.milestoneMr : stage.milestoneEn}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Interactive Stage Stepper */}
          <div className="pt-6 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline sm:items-center gap-2.5 sm:gap-3 text-xs sm:text-sm font-serif text-[#FFFDF7]/95">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#FFD966] tabular-nums shrink-0">
                {PUBLISHING_JOURNEY_STAGES[activeJourneyIdx]?.step} / 05
              </span>
              <span aria-hidden="true" className="text-[#FFFDF7]/35 shrink-0">
                ·
              </span>
              <span>
                {isMr
                  ? PUBLISHING_JOURNEY_STAGES[activeJourneyIdx]?.descriptionMr
                  : PUBLISHING_JOURNEY_STAGES[activeJourneyIdx]?.descriptionEn}
              </span>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setIsJourneyAuto((prev) => !prev)}
                aria-label={
                  isJourneyAuto ? 'Pause publishing stages' : 'Play publishing stages'
                }
                className="w-10 h-10 rounded-full border border-[#FFFDF7]/25 hover:border-[#FFD966] text-[#FFD966] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {isJourneyAuto ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsJourneyAuto(false);
                  setActiveJourneyIdx((prev) =>
                    prev === 0
                      ? PUBLISHING_JOURNEY_STAGES.length - 1
                      : prev - 1
                  );
                }}
                className="min-h-[42px] flex-1 sm:flex-none px-4 py-2 rounded-full border border-[#FFFDF7]/25 hover:border-[#FFD966] text-[11px] font-mono uppercase tracking-[0.12em] text-[#FFFDF7] transition-colors cursor-pointer whitespace-nowrap"
              >
                {isMr ? '← मागे' : '← Prev'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsJourneyAuto(false);
                  setActiveJourneyIdx(
                    (prev) => (prev + 1) % PUBLISHING_JOURNEY_STAGES.length
                  );
                }}
                className="min-h-[42px] flex-1 sm:flex-none px-5 py-2 rounded-full bg-[#FFD966] hover:bg-[#f4c94b] text-[#111B3E] text-[11px] font-mono font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
              >
                {isMr ? 'पुढील टप्पा →' : 'Next Stage →'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. OUR BOOKS — GOLDEN FORT SUN HALFTONE GALLERY + 3D STAGE + VACHANKATTA PLATES
          ===================================================================== */}
      <section
        data-testid="home-published-books"
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden py-16 sm:py-22 lg:py-28 border-b border-[#E4DCCB] bg-[#FAF7F0]"
      >
        {/* Crisp Golden Fort & Rising Sun Halftone Backdrop Anchored Cleanly Behind the Gallery Header */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[440px] sm:h-[520px] lg:h-[580px] overflow-hidden"
        >
          <HalftoneBackdropPlate
            scene="golden-fort-sun"
            isMr={isMr}
            objectPosition="center 36%"
            opacityClass="opacity-[0.38]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,247,240,0.68) 0%, rgba(250,247,240,0.46) 44%, rgba(250,247,240,0.92) 82%, #FAF7F0 100%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-[1320px] mx-auto px-4 sm:px-8 lg:px-12 space-y-8 sm:space-y-10 min-w-0">
          {/* Center-Aligned Gallery Header */}
          <div className="max-w-3xl mx-auto text-center space-y-3">
            <div className="flex items-center justify-center gap-3 text-[11px] font-mono font-semibold uppercase tracking-[0.2em]">
              <p className="text-[#7D3A2A]">
                {isMr ? '०३ · प्रकाशित ग्रंथसूची' : '03 · OUR BOOKS'}
              </p>
              <span className="lg:hidden text-[#1E357A] tabular-nums">
                ·{' '}
                {isMr
                  ? `०${activeBookRailIndex + 1} / ०${books.length}`
                  : `0${activeBookRailIndex + 1} / 0${books.length}`}
              </span>
            </div>

            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif not-italic font-semibold text-[#0F1117] leading-tight">
              Books We Bring to Life.
            </h2>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              {/* Mobile & Tablet Snap Stepper Controls */}
              <div
                data-testid="home-books-snap-controls"
                className="lg:hidden inline-flex items-center gap-1.5"
              >
                <button
                  type="button"
                  data-testid="home-books-rail-prev"
                  onClick={() => scrollToBookCard(activeBookRailIndex - 1)}
                  disabled={activeBookRailIndex <= 0}
                  aria-label={isMr ? 'मागील पुस्तक' : 'Previous book'}
                  className="w-9 h-9 rounded-full bg-white border border-[#E4DCCB] hover:border-[#1E357A] disabled:opacity-40 text-[#141519] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#FAF7F0] border border-[#E4DCCB]">
                  {books.map((b, idx) => {
                    const isActiveSnap = idx === activeBookRailIndex;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        data-testid={`home-books-snap-dot-${idx}`}
                        onClick={() => scrollToBookCard(idx)}
                        aria-label={`${isMr ? 'पुस्तक' : 'Edition'} 0${idx + 1}`}
                        aria-current={isActiveSnap ? 'true' : undefined}
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                          isActiveSnap
                            ? 'bg-[#1E357A] text-[#FFFDF7]'
                            : 'text-[#5A554C] hover:text-[#141519]'
                        }`}
                      >
                        0{idx + 1}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="home-books-rail-next"
                  onClick={() => scrollToBookCard(activeBookRailIndex + 1)}
                  disabled={activeBookRailIndex >= books.length - 1}
                  aria-label={isMr ? 'पुढील पुस्तक' : 'Next book'}
                  className="w-9 h-9 rounded-full bg-white border border-[#E4DCCB] hover:border-[#1E357A] disabled:opacity-40 text-[#141519] flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('/books')}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1E357A] hover:bg-[#152557] text-[#FFFDF7] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Explore the Catalogue →</span>
              </button>
            </div>
          </div>

          {/* 3D Orbital Rotating Book Cards Stage (Tablet & Desktop md+) */}
          <div className="hidden md:block">
            <RotatingBookOrbitStage
              books={books}
              authors={authors}
              isMr={isMr}
              bookEnglishMeta={BOOK_ENGLISH_META}
              activeIndex={activeBookRailIndex}
              onChangeIndex={setActiveBookRailIndex}
              onNavigate={onNavigate}
              onAddToCart={onAddToCart}
              recentlyAddedBookId={recentlyAddedBookId}
            />
          </div>

          {/* Synchronized Horizontal Swipe Rail (<lg) & Gallery 3-Col Ledger (lg+) */}
          <div
            ref={catalogRailRef}
            onScroll={handleCatalogRailScroll}
            data-testid="home-catalog-horizontal-scroll"
            className="akath-swipe-rail flex lg:grid lg:grid-cols-3 overflow-x-auto lg:overflow-visible snap-x snap-mandatory gap-4 sm:gap-5 lg:gap-7 items-stretch w-full max-w-full pb-2 lg:pb-0"
          >
            {books.map((book, idx) => {
              const bookAuthor = authors.find((a) => a.id === book.authorId);
              const enMeta = BOOK_ENGLISH_META[book.id];
              const isAdded = recentlyAddedBookId === book.id;
              const isHighlighted = idx === activeBookRailIndex;

              const displayTitle = isMr
                ? book.title
                : enMeta?.titleEn || book.title;
              const displayAuthor = isMr
                ? bookAuthor?.name || ''
                : enMeta?.authorEn ||
                  bookAuthor?.transliteratedName ||
                  bookAuthor?.name ||
                  '';
              const displayCategory = isMr
                ? book.category
                : enMeta?.categoryEn || book.category;
              const displayDescription = isMr
                ? book.description
                : enMeta?.descriptionEn || book.description;

              return (
                <article
                  key={book.id}
                  data-testid={`home-book-showcase-${book.id}`}
                  onMouseEnter={() => setActiveBookRailIndex(idx)}
                  className={`snap-start shrink-0 w-[85vw] max-w-[330px] sm:w-[368px] md:w-[388px] lg:w-auto h-full rounded-2xl overflow-hidden border flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 bg-white ${
                    isHighlighted
                      ? 'border-[#1E357A]/40 shadow-[0_18px_38px_-24px_rgba(20,21,25,0.2)]'
                      : 'border-[#E4DCCB] hover:border-[#1E357A]/35'
                  }`}
                >
                  <div className="px-4 sm:px-5 py-2.5 bg-[#FAF7F0] border-b border-[#EAE3D5] flex items-center justify-between text-[10.5px] font-mono text-[#6B655D]">
                    <span className="font-bold text-[#1E357A] tabular-nums">
                      EDITION 0{idx + 1}
                    </span>
                    <span>
                      {isMr ? book.format : enMeta?.formatEn || 'Paperback'}
                    </span>
                  </div>

                  <div className="flex flex-row lg:flex-col flex-1 min-w-0">
                    <div
                      onClick={() => onNavigate(`/books/${book.slug}`)}
                      className="w-[106px] sm:w-[126px] lg:w-full lg:h-[260px] shrink-0 bg-[#F4EFE4] p-3 sm:p-4 lg:px-6 flex items-center justify-center border-r lg:border-r-0 lg:border-b border-[#EAE3D5] cursor-pointer"
                    >
                      <div className="w-full max-w-[86px] sm:max-w-[102px] lg:max-w-[152px] shadow-[0_16px_28px_-12px_rgba(20,21,25,0.3)]">
                        <BookCoverArt
                          book={book}
                          author={bookAuthor}
                          size="md"
                          onClick={() => onNavigate(`/books/${book.slug}`)}
                        />
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 lg:p-6 flex-1 min-w-0 flex flex-col justify-between space-y-3 lg:space-y-4">
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#7D3A2A] font-semibold truncate">
                          {displayCategory}
                        </p>

                        <h3
                          onClick={() => onNavigate(`/books/${book.slug}`)}
                          className="text-base sm:text-lg lg:text-xl font-serif not-italic font-semibold text-[#141519] hover:text-[#1E357A] transition-colors cursor-pointer leading-snug line-clamp-2"
                        >
                          {displayTitle}
                        </h3>

                        {bookAuthor && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/authors/${bookAuthor.slug}`)
                            }
                            className="text-xs sm:text-sm font-serif not-italic font-medium text-[#1E357A] hover:underline cursor-pointer text-left truncate block max-w-full"
                          >
                            {displayAuthor}
                          </button>
                        )}

                        <p className="text-[12px] sm:text-[13px] text-[#4A463F] leading-relaxed line-clamp-2 lg:line-clamp-3 pt-0.5">
                          {displayDescription}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#EAE3D5] flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-base sm:text-lg font-bold text-[#141519] tabular-nums">
                          ₹{book.price}
                        </span>

                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/books/${book.slug}`)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#141519] hover:text-[#1E357A] border border-[#E4DCCB] hover:border-[#1E357A] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {isMr ? 'पहा' : 'View'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToCart(book.id)}
                            className={`min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                              isAdded
                                ? 'bg-[#1E357A] text-[#FAF7F0]'
                                : 'bg-[#C84B31] hover:bg-[#A93B24] text-[#FFFDF9]'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#FFD966] shrink-0" />
                                <span>{isMr ? 'जोडले' : 'Added'}</span>
                              </>
                            ) : (
                              <>
                                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                                <span>{isMr ? 'खरेदी करा' : 'Buy Book'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Vachankatta & First Page Reader Companion Plates (Indian Halftone Editorial Prints) */}
          {(featuredExcerpt || featuredArticle) && (
            <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-7">
              {featuredExcerpt && (
                <article
                  onClick={() => onNavigate('/vachankatta/first-page')}
                  className="group cursor-pointer rounded-2xl overflow-hidden border border-[#E4DCCB] bg-[#FFFFFF] shadow-[0_14px_32px_-22px_rgba(20,21,25,0.14)] hover:border-[#1E357A]/40 transition-colors flex flex-col sm:flex-row items-stretch"
                >
                  <div className="sm:w-[42%] shrink-0">
                    <HalftonePrintCardImage
                      scene="himalayan-peaks"
                      isMr={isMr}
                      aspectClass="aspect-[16/10] sm:aspect-auto sm:h-full"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-mono uppercase tracking-[0.16em] text-[#7D3A2A] font-semibold">
                        {isMr ? 'पहिलं पान · उतारा वाचन' : 'First Page · Reading Excerpt'}
                      </p>
                      <h3 className="font-serif text-lg font-semibold text-[#141519] group-hover:text-[#1E357A] transition-colors leading-snug line-clamp-2">
                        {featuredExcerpt.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-[#4A463F] line-clamp-2 leading-relaxed">
                        {featuredExcerpt.openingHook ||
                          featuredExcerpt.excerptParagraphs?.[0] ||
                          featuredExcerpt.editorialNote}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E357A]">
                      <span>{isMr ? 'पहिलं पान वाचा' : 'Read Opening Pages'}</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </article>
              )}

              {featuredArticle && (
                <article
                  onClick={() =>
                    onNavigate(`/vachankatta/${featuredArticle.slug}`)
                  }
                  className="group cursor-pointer rounded-2xl overflow-hidden border border-[#E4DCCB] bg-[#FFFFFF] shadow-[0_14px_32px_-22px_rgba(20,21,25,0.14)] hover:border-[#1E357A]/40 transition-colors flex flex-col sm:flex-row items-stretch"
                >
                  <div className="sm:w-[42%] shrink-0">
                    <HalftonePrintCardImage
                      scene="backwaters-dusk"
                      isMr={isMr}
                      aspectClass="aspect-[16/10] sm:aspect-auto sm:h-full"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-mono uppercase tracking-[0.16em] text-[#7D3A2A] font-semibold">
                        {isMr ? 'वाचनकट्टा · संपादकीय लेख' : 'Vachankatta · Literary Essay'}
                      </p>
                      <h3 className="font-serif text-lg font-semibold text-[#141519] group-hover:text-[#1E357A] transition-colors leading-snug line-clamp-2">
                        {featuredArticle.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-[#4A463F] line-clamp-2 leading-relaxed">
                        {featuredArticle.summary}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E357A]">
                      <span>{isMr ? 'लेख वाचा' : 'Explore Vachankatta'}</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </article>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          5. FOR AUTHORS — INDIAN HERITAGE COURTYARD HALFTONE & WRITER DESK (#19)
          ===================================================================== */}
      <section
        data-testid="home-manuscript-desk"
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden pt-14 pb-24 sm:pt-18 sm:pb-32 lg:pt-22 lg:pb-36 border-b border-[#E4DCCB] bg-[#FAF7F0] text-[#141519]"
      >
        {/* Heritage Sandstone Courtyard Verandah 2K Artwork — Anchored to Natural Scenic Horizon Height so It Stays Tack-Sharp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[460px] sm:h-[540px] lg:h-[620px] overflow-hidden"
        >
          <HalftoneBackdropPlate
            scene="courtyard-writer"
            isMr={isMr}
            objectPosition="center bottom"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, #FAF7F0 0%, rgba(250,247,240,0.88) 18%, rgba(250,247,240,0.22) 54%, rgba(250,247,240,0.06) 100%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-4 sm:px-8 lg:px-12 space-y-8 sm:space-y-10 min-w-0">
          {/* Unboxed Editorial Header Directly on Pure Archival Paper */}
          <div className="max-w-2xl mx-auto text-center space-y-3">
            <p className="text-[11px] font-mono font-medium uppercase tracking-[0.2em] text-[#7D3A2A]">
              {isMr ? '०४ · लेखकांसाठी' : '04 · FOR AUTHORS'}
            </p>

            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif not-italic font-semibold text-[#141519] leading-tight">
              Have a Manuscript? Let&apos;s Talk.
            </h2>

            <p className="text-sm sm:text-base font-normal text-[#3E3A35] leading-relaxed max-w-[52ch] mx-auto">
              {isMr
                ? 'प्रत्येक पुस्तकाची सुरुवात एका कल्पनेतून होते. आपल्या संहितेला प्रकाशनाच्या दिशेने नेऊ इच्छिणाऱ्या लेखकांचे आम्ही स्वागत करतो.'
                : 'Every book begins with an idea. Explore our editorial studio guide and share your manuscript with Akath Prakashan.'}
            </p>
          </div>

          {/* Interactive Writer Studio Console */}
          <div data-testid="home-authors-pillars-rail" className="min-w-0">
            <AuthorStudioExperience isMr={isMr} onNavigate={onNavigate} />
          </div>

          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/submit-manuscript')}
              className="min-h-[46px] inline-flex items-center gap-2 px-7 py-3 rounded-full bg-[#1E357A] hover:bg-[#152557] text-[#FFFDF7] text-xs sm:text-sm font-medium shadow-[0_14px_30px_-12px_rgba(20,21,25,0.45)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Feather className="w-4 h-4 text-[#E8C56E]" />
              <span>
                {isMr ? 'संहिता पाठवा' : 'Submit Your Manuscript'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          6. ABOUT AKATH PRAKASHAN — FRAMED FINE-ART HALFTONE MONOGRAPH DIPTYCH (#05)
          ===================================================================== */}
      <section
        data-testid="home-about-akath"
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden py-16 sm:py-24 lg:py-28 bg-[#FAF7F0]"
      >
        <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-8 lg:px-12 min-w-0">
          <div className="rounded-3xl bg-[#FFFFFF] border border-[#E4DCCB] shadow-[0_24px_60px_-34px_rgba(20,21,25,0.16)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left 5 Columns: Crisp, Un-Obscured Framed Banyan Roots Lithograph Plate (#05) */}
            <div className="lg:col-span-5 relative min-h-[260px] sm:min-h-[320px] lg:min-h-full border-b lg:border-b-0 lg:border-r border-[#E4DCCB] overflow-hidden">
              <HalftoneBackdropPlate
                scene="banyan-roots"
                isMr={isMr}
                objectPosition="center center"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#141519]/55 to-transparent"
              />
              <p className="absolute left-5 bottom-4 z-10 text-[10.5px] font-mono uppercase tracking-[0.18em] text-[#FFFDF7]/90">
                {isMr ? 'अकथ प्रकाशन · नांदेड' : 'Akath Imprint · Nanded'}
              </p>
            </div>

            {/* Right 7 Columns: Pure Editorial Monograph & Tortoise Seal */}
            <div className="lg:col-span-7 px-6 py-9 sm:px-10 sm:py-12 lg:px-14 lg:py-14 flex flex-col items-center lg:items-start text-center lg:text-left justify-center space-y-5">
              <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-full bg-[#FAF7F0] border border-[#E4DCCB] flex items-center justify-center p-1.5">
                <AnimatedTortoiseEmblem
                  variant="forest"
                  animate={true}
                  hideAndSeekOnHover={true}
                  className="w-full h-full shrink-0"
                />
              </div>

              <div className="space-y-3 max-w-xl">
                <p className="text-[11px] font-mono not-italic font-medium uppercase tracking-[0.2em] text-[#7D3A2A]">
                  {isMr
                    ? '०५ · आमची ओळख · THE JOURNEY OF A STORY'
                    : '05 · ABOUT AKATH PRAKASHAN · THE JOURNEY OF A STORY'}
                </p>

                <h2 className="text-2xl sm:text-4xl font-serif not-italic font-semibold text-[#141519] leading-tight [text-wrap:balance]">
                  Rooted in Language. Driven by Stories.
                </h2>

                <p className="text-sm sm:text-[15.5px] font-sans not-italic font-normal text-[#3E3A35] leading-relaxed">
                  {isMr
                    ? 'अकथ प्रकाशन ही विचारशील लेखन, अर्थपूर्ण कथा आणि नवे आवाज मुद्रित स्वरूपात वाचकांपर्यंत आणण्यासाठी बांधिलकी जपणारी मराठी प्रकाशन संस्था आहे.'
                    : 'Akath Prakashan is a Marathi publishing initiative committed to bringing thoughtful writing, meaningful stories and new voices into print.'}
                </p>

                <p className="font-serif text-base sm:text-lg font-medium text-[#174D3A] pt-0.5">
                  {isMr
                    ? 'संथ पावले · सखोल अक्षरे · चिरंतन ग्रंथ'
                    : 'Slow steps. Deep letters. Enduring books.'}
                </p>
              </div>

              <div className="pt-2 w-full sm:w-auto flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center lg:justify-start gap-3 max-w-sm sm:max-w-none">
                <button
                  type="button"
                  data-testid="brand-film-discover-books"
                  onClick={() => onNavigate('/books')}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#C84B31] hover:bg-[#AF3E26] text-[#FFFDF7] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{isMr ? 'आमची पुस्तके पहा' : 'Discover Our Books'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/about')}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#1E357A] hover:bg-[#152557] text-[#FFFDF7] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="truncate">
                    {isMr
                      ? 'अकथ प्रकाशनविषयी · About Akath Prakashan'
                      : 'About Akath Prakashan'}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {previewBook && (
        <LookInsideModal
          book={previewBook}
          author={previewAuthor}
          excerpt={previewExcerpt}
          isOpen={Boolean(previewBook)}
          onClose={() => setPreviewBookId(null)}
          onAddToCart={(id) => onAddToCart(id)}
          onOrderNow={(id) => {
            onAddToCart(id);
            setPreviewBookId(null);
            onNavigate('/checkout');
          }}
          recentlyAdded={recentlyAddedBookId === previewBook.id}
        />
      )}
    </div>
  );
});
