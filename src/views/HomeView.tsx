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
} from 'lucide-react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import {
  BookRecord,
  AuthorRecord,
  EditorialArticle,
  FirstPageExcerpt,
} from '../types/publishing';
import { BookCoverArt } from '../components/BookCoverArt';
import { AnimatedTortoiseEmblem } from '../components/SarvamIllustrations';
import {
  CapabilitySpecimenPlate,
  JourneyStageGlyph,
} from '../components/PublishingCraftVisuals';
import { RotatingBookOrbitStage } from '../components/AtmosphericOrbitBackdrop';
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

  const [selectedBookId, setSelectedBookId] = useState<string>(
    books[0]?.id || 'book-scholar-juice'
  );
  const [previewBookId, setPreviewBookId] = useState<string | null>(null);
  const [activeBookRailIndex, setActiveBookRailIndex] = useState<number>(0);
  const [activeCapabilityIdx, setActiveCapabilityIdx] = useState<number>(0);
  const [activeJourneyIdx, setActiveJourneyIdx] = useState<number>(0);
  const [isJourneyAuto, setIsJourneyAuto] = useState<boolean>(true);
  const [isJourneyHovered, setIsJourneyHovered] = useState<boolean>(false);
  const [isJourneyVisible, setIsJourneyVisible] = useState<boolean>(false);
  const [isHeroVisible, setIsHeroVisible] = useState<boolean>(true);
  const [isHeroStageHovered, setIsHeroStageHovered] = useState<boolean>(false);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const catalogRailRef = useRef<HTMLDivElement | null>(null);
  const catalogScrollRafRef = useRef<number | null>(null);
  const journeySectionRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroSectionRef,
    offset: ['start start', 'end start'],
  });
  const heroBgParallaxY = useTransform(
    heroScrollProgress,
    [0, 1],
    prefersReducedMotion ? [0, 0] : [0, 22]
  );
  const heroBooksParallaxY = useTransform(
    heroScrollProgress,
    [0, 1],
    prefersReducedMotion ? [0, 0] : [0, -10]
  );

  useEffect(() => {
    const heroNode = heroSectionRef.current;
    if (!heroNode || typeof IntersectionObserver === 'undefined') return;
    const heroObserver = new IntersectionObserver(
      (entries) => {
        setIsHeroVisible(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.05 }
    );
    heroObserver.observe(heroNode);
    return () => heroObserver.disconnect();
  }, []);

  // Gentle auto-cycling of the 3-book stage while visible and not hovered
  useEffect(() => {
    if (
      !isHeroVisible ||
      isHeroStageHovered ||
      prefersReducedMotion ||
      books.length < 2
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSelectedBookId((prev) => {
        const idx = books.findIndex((b) => b.id === prev);
        const nextIdx = (idx + 1 + books.length) % books.length;
        return books[nextIdx]?.id || prev;
      });
    }, 5500);
    return () => window.clearInterval(timer);
  }, [isHeroVisible, isHeroStageHovered, prefersReducedMotion, books]);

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
          1. HERO — INSTITUTIONAL PUBLISHING HOUSE EDITION + ANIMATED STAGE
          ===================================================================== */}
      <section
        ref={heroSectionRef}
        data-testid="home-publishing-hero"
        className="akath-io-section is-visible relative z-10 w-full overflow-hidden border-b border-[#E4DCCB] bg-[#FAF7F0] pb-14 sm:pb-16 lg:pb-20"
      >
        {/* Full-Bleed Royal Heritage Halftone Hero Canvas (Mahal Archway & Chhatri Dome) */}
        <div className="relative w-full overflow-hidden bg-[#FAF7F0]">
          {/* Razor-Sharp 1440w Mahal Halftone Print (Zero Blur, Full Vivid Architectural Detail) */}
          <motion.div
            aria-hidden="true"
            style={{ y: heroBgParallaxY }}
            className="pointer-events-none absolute -top-2 -bottom-2 inset-x-0 z-0"
          >
            <HalftoneBackdropPlate
              scene="hero-archway"
              priority={true}
              isMr={isMr}
              objectPosition="responsive"
              imgClassName="object-[center_44%] sm:object-[center_48%] lg:object-[center_52%]"
              opacityClass="opacity-100"
            />
            {/* Unblurred Natural Parchment Sky Illumination Behind Text + Crisp Ground Merge */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 84% 52% at 50% 27%, rgba(250,247,240,0.92) 0%, rgba(250,247,240,0.78) 46%, rgba(250,247,240,0.22) 76%, rgba(250,247,240,0) 100%), linear-gradient(180deg, rgba(250,247,240,0) 76%, rgba(250,247,240,0.88) 93%, #FAF7F0 100%)',
              }}
            />
          </motion.div>

          {/* Centered Royal Upright Typography Directly Over Mahal Halftone Sky (No Boxes, No Blur, Quiet-Luxury Editorial Polish) */}
          <div className="relative z-10 w-full max-w-[1120px] mx-auto px-4 sm:px-8 lg:px-10 pt-12 sm:pt-16 lg:pt-20 pb-10 sm:pb-12">
            <motion.div
              data-testid="home-hero-identity-column"
              variants={heroRevealContainer}
              initial="hidden"
              animate="visible"
              className="w-full max-w-[780px] mx-auto flex flex-col items-center text-center space-y-4 sm:space-y-5"
            >
              <motion.p
                variants={heroRevealItem}
                className="text-[10.5px] sm:text-[11px] font-mono not-italic font-bold uppercase tracking-[0.26em] text-[#8A3B28]"
                style={{
                  textShadow: '0 1px 12px rgba(250,247,240,0.95)',
                }}
              >
                {isMr
                  ? 'मराठी साहित्य · नवे आवाज · दीर्घ संवाद'
                  : 'Marathi Literature · New Voices · Enduring Print'}
              </motion.p>

              <h1
                data-testid="home-hero-main-headline"
                className="w-full font-serif not-italic text-[#0B1325] text-center [text-wrap:balance]"
                style={{
                  textShadow:
                    '0 1px 0 rgba(255,255,255,0.75), 0 2px 18px rgba(250,247,240,0.96)',
                }}
              >
                <motion.span
                  initial={
                    prefersReducedMotion
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 18 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.65,
                    delay: 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="block not-italic font-semibold text-[clamp(2.25rem,6.4vw,3.15rem)] sm:text-[clamp(3rem,4.9vw,3.95rem)] lg:text-[clamp(3.45rem,4.7vw,4.65rem)] leading-[1.08] tracking-[-0.025em] text-[#0B1325]"
                >
                  {isMr ? 'शब्दांना पुस्तकाचं रूप देणारी' : 'Every story deserves'}
                </motion.span>
                <motion.span
                  initial={
                    prefersReducedMotion
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 20 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.7,
                    delay: 0.18,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="block mt-1 not-italic font-bold text-[clamp(2.45rem,7.2vw,3.5rem)] sm:text-[clamp(3.25rem,5.3vw,4.35rem)] lg:text-[clamp(3.75rem,5vw,5rem)] leading-[1.03] tracking-[-0.028em] text-[#102254]"
                >
                  {isMr ? 'प्रकाशन संस्था.' : 'a place on the shelf.'}
                </motion.span>
              </h1>

              <motion.p
                initial={
                  prefersReducedMotion
                    ? { opacity: 1, y: 0 }
                    : { opacity: 0, y: 14 }
                }
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.6,
                  delay: 0.28,
                  ease: [0.16, 1, 0.3, 1],
                }}
                data-testid="home-hero-supporting-line"
                className="max-w-[46ch] mx-auto text-center text-[17px] sm:text-[19.5px] font-serif not-italic font-medium text-[#161E2E] leading-[1.42]"
                style={{
                  textShadow: '0 1px 16px rgba(250,247,240,0.96)',
                }}
              >
                {isMr
                  ? 'नवे स्वर शोधतो. कथांना आकार देतो. पुस्तके प्रकाशित करतो.'
                  : 'Discovering voices. Shaping stories. Publishing books.'}
              </motion.p>

              <motion.p
                initial={
                  prefersReducedMotion
                    ? { opacity: 1, y: 0 }
                    : { opacity: 0, y: 14 }
                }
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.6,
                  delay: 0.35,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="text-[14.5px] sm:text-[15.5px] font-sans not-italic font-medium text-[#2A251E] leading-[1.72] max-w-[52ch] mx-auto text-center"
                style={{
                  textShadow: '0 1px 16px rgba(250,247,240,0.98)',
                }}
              >
                {isMr
                  ? 'अकथ प्रकाशनमध्ये आम्ही अर्थपूर्ण मराठी लेखनाला जिवंत रूप देतो — मूळ कथा, वैयक्तिक अनुभव आणि विचार वाचनीय, जपण्याजोग्या पुस्तकांत घडवण्यासाठी लेखकांसोबत काम करतो.'
                  : 'At Akath Prakashan, we partner with Marathi writers to turn original stories, travelogues, and ideas into finely printed books worth reading, sharing, and keeping.'}
              </motion.p>

              <motion.div
                initial={
                  prefersReducedMotion
                    ? { opacity: 1, y: 0 }
                    : { opacity: 0, y: 14 }
                }
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.6,
                  delay: 0.42,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="w-full flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3.5 pt-2.5 max-w-sm sm:max-w-none mx-auto"
              >
                <button
                  type="button"
                  onClick={() => onNavigate('/books')}
                  className="group w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-[3px] bg-[#102254] hover:bg-[#091538] hover:-translate-y-0.5 text-[#FFFDF7] border border-[#102254] shadow-[0_18px_36px_-14px_rgba(16,34,84,0.52)] font-sans not-italic font-semibold text-sm tracking-[0.025em] transition-all duration-300 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-4 h-4 text-[#F6D782]" />
                  <span>
                    {isMr ? 'आमची पुस्तके पहा' : 'Explore Our Books'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#F6D782] transition-transform duration-200 group-hover:translate-x-1" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/submit-manuscript')}
                  className="group w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-[3px] bg-[#FFFDF7]/95 hover:bg-[#FFFFFF] hover:-translate-y-0.5 text-[#0B1325] border border-[#102254]/25 hover:border-[#102254]/60 shadow-[0_12px_28px_-14px_rgba(11,19,37,0.22)] font-sans not-italic font-semibold text-sm tracking-[0.025em] transition-all duration-300 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Feather className="w-4 h-4 text-[#8A3B28]" />
                  <span>
                    {isMr ? 'आमच्यासोबत प्रकाशित करा' : 'Publish With Us'}
                  </span>
                </button>
              </motion.div>
            </motion.div>

            {/* Centered Interactive Spatial 3-Book Orbital Stage Underneath */}
            {activeHeroBook && (
              <motion.div
                style={{ y: heroBooksParallaxY }}
                onMouseEnter={() => setIsHeroStageHovered(true)}
                onMouseLeave={() => setIsHeroStageHovered(false)}
                className="mt-10 sm:mt-14 flex flex-col items-center relative"
              >
                <div className="relative w-full max-w-[350px] sm:max-w-[500px] lg:max-w-[580px] h-[220px] sm:h-[270px] lg:h-[310px] flex items-end justify-center">
                  {/* Royal Flanking Controls */}
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (activeHeroIndex - 1 + books.length) % books.length;
                      if (books[prevIdx]) {
                        setSelectedBookId(books[prevIdx].id);
                      }
                    }}
                    aria-label={isMr ? 'मागील पुस्तक' : 'Previous book'}
                    className="hidden sm:flex absolute -left-2 lg:-left-8 bottom-24 z-30 w-10 h-10 rounded-[3px] bg-[#FFFDF9]/95 hover:bg-[#102254] text-[#102254] hover:text-[#F6D782] border border-[#C89B3C]/65 shadow-[0_10px_24px_-8px_rgba(11,19,37,0.3)] items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (activeHeroIndex + 1) % books.length;
                      if (books[nextIdx]) {
                        setSelectedBookId(books[nextIdx].id);
                      }
                    }}
                    aria-label={isMr ? 'पुढील पुस्तक' : 'Next book'}
                    className="hidden sm:flex absolute -right-2 lg:-right-8 bottom-24 z-30 w-10 h-10 rounded-[3px] bg-[#FFFDF9]/95 hover:bg-[#102254] text-[#102254] hover:text-[#F6D782] border border-[#C89B3C]/65 shadow-[0_10px_24px_-8px_rgba(11,19,37,0.3)] items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  {/* Soft Unblurred Radial Grounding Shadow Under Spotlight */}
                  <motion.div
                    aria-hidden="true"
                    animate={
                      !prefersReducedMotion && isHeroVisible
                        ? { scaleX: [0.96, 1.04, 0.96], opacity: [0.75, 0.95, 0.75] }
                        : { scaleX: 1, opacity: 0.8 }
                    }
                    transition={
                      !prefersReducedMotion && isHeroVisible
                        ? { duration: 4.8, repeat: Infinity, ease: 'easeInOut' }
                        : { duration: 0.2 }
                    }
                    style={{
                      background:
                        'radial-gradient(ellipse at center, rgba(11,19,37,0.34) 0%, rgba(11,19,37,0.12) 48%, transparent 74%)',
                    }}
                    className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 w-[78%] h-7"
                  />

                  {/* Spatial Orbit: Each Book Smoothly Glides Between Left (-1), Center (0), Right (+1) */}
                  {books.map((book, idx) => {
                    const total = books.length;
                    let relOffset = (idx - activeHeroIndex + total) % total;
                    if (relOffset > Math.floor(total / 2)) {
                      relOffset -= total;
                    }
                    if (Math.abs(relOffset) > 1 && total > 3) return null;

                    const isCenter = relOffset === 0;
                    const slotX =
                      relOffset === -1 ? -96 : relOffset === 1 ? 96 : 0;
                    const slotRotate =
                      relOffset === -1 ? -8 : relOffset === 1 ? 8 : 0;
                    const slotScale = isCenter ? 1 : 0.78;
                    const slotY = isCenter ? 0 : 10;
                    const bookAuthor = authors.find((a) => a.id === book.authorId);
                    const enMeta = BOOK_ENGLISH_META[book.id];

                    return (
                      <motion.button
                        key={book.id}
                        type="button"
                        initial={false}
                        animate={{
                          x: slotX,
                          y:
                            isCenter &&
                            !prefersReducedMotion &&
                            isHeroVisible &&
                            !isHeroStageHovered
                              ? [0, -7, 0]
                              : slotY,
                          rotate: slotRotate,
                          scale: slotScale,
                          opacity: isCenter ? 1 : 0.94,
                        }}
                        whileHover={
                          prefersReducedMotion
                            ? undefined
                            : {
                                y: isCenter ? -14 : -4,
                                scale: isCenter ? 1.04 : 0.84,
                                rotate: isCenter ? 0 : slotRotate * 0.55,
                              }
                        }
                        transition={{
                          x: { type: 'spring', stiffness: 210, damping: 24, mass: 0.9 },
                          rotate: { type: 'spring', stiffness: 210, damping: 24 },
                          scale: { type: 'spring', stiffness: 220, damping: 24 },
                          y:
                            isCenter &&
                            !prefersReducedMotion &&
                            isHeroVisible &&
                            !isHeroStageHovered
                              ? { duration: 4.8, repeat: Infinity, ease: 'easeInOut' }
                              : { type: 'spring', stiffness: 220, damping: 24 },
                        }}
                        style={{ zIndex: isCenter ? 25 : 15 }}
                        onClick={() => {
                          if (isCenter) {
                            onNavigate(`/books/${book.slug}`);
                          } else {
                            setSelectedBookId(book.id);
                          }
                        }}
                        aria-label={
                          isMr ? book.title : enMeta?.titleEn || book.title
                        }
                        className="group absolute bottom-2 w-[134px] sm:w-[168px] lg:w-[190px] cursor-pointer focus:outline-none will-change-transform origin-bottom"
                      >
                        <div
                          className={`rounded-[2px] overflow-hidden transition-shadow duration-300 ${
                            isCenter
                              ? 'shadow-[0_32px_62px_-14px_rgba(11,19,37,0.68)] ring-1 ring-[#C89B3C]/85'
                              : 'shadow-[0_18px_36px_-12px_rgba(11,19,37,0.52)] ring-1 ring-[#0B1325]/20 group-hover:ring-[#C89B3C]/70'
                          }`}
                        >
                          <BookCoverArt
                            book={book}
                            author={bookAuthor}
                            showSpine={true}
                            priority={isCenter}
                            sizes="(max-width: 640px) 140px, 198px"
                          />
                        </div>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Royal Brass & Indigo Folio Stage Indicators */}
                <div className="mt-4 flex items-center justify-center gap-2.5 z-30">
                  {books.map((book, idx) => {
                    const active = idx === activeHeroIndex;
                    return (
                      <button
                        key={`dot-${book.id}`}
                        type="button"
                        aria-label={
                          isMr
                            ? `${book.title} निवडा`
                            : `Select ${
                                BOOK_ENGLISH_META[book.id]?.titleEn || book.title
                              }`
                        }
                        onClick={() => {
                          setSelectedBookId(book.id);
                        }}
                        className={`h-[3px] rounded-[1px] transition-all duration-300 cursor-pointer ${
                          active
                            ? 'w-9 bg-[#102254]'
                            : 'w-3 bg-[#9E7324]/45 hover:bg-[#9E7324]/85'
                        }`}
                      />
                    );
                  })}
                </div>
              </motion.div>
            )}
          </div>
        </div>

        <div className="w-full max-w-[1120px] mx-auto px-4 sm:px-8 lg:px-10">
          {activeHeroBook && (
            <div className="border-t border-b border-[#D4C3A3] py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs not-italic">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-serif not-italic text-[#091020]">
                <span className="font-mono text-[10px] tabular-nums font-bold tracking-[0.16em] text-[#9E7324]">
                  {isMr
                    ? `०${activeHeroIndex + 1} / ०${books.length}`
                    : `0${activeHeroIndex + 1} / 0${books.length}`}
                </span>
                <span aria-hidden="true" className="text-[#C2B394]">
                  ·
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#7E2417] font-bold">
                  {isMr ? 'निवडक आवृत्ती' : 'Selected Edition'}
                </span>
                <span aria-hidden="true" className="text-[#C2B394]">
                  ·
                </span>
                <span className="font-semibold">
                  {isMr
                    ? activeHeroBook.title
                    : activeHeroEnMeta?.titleEn || activeHeroBook.title}
                </span>
                {activeHeroAuthor && (
                  <span className="text-[#534D43]">
                    —{' '}
                    {isMr
                      ? activeHeroAuthor.name
                      : activeHeroEnMeta?.authorEn || activeHeroAuthor.name}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => onNavigate(`/books/${activeHeroBook.slug}`)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] border border-[#D4C3A3] hover:border-[#9E7324] bg-transparent hover:bg-[#F3ECE0] text-[#102254] font-sans not-italic text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>{isMr ? 'सविस्तर पहा' : 'View Edition'}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewBookId(activeHeroBook.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] bg-[#102254] hover:bg-[#091538] text-[#FFFDF7] border border-[#C89B3C]/60 font-sans not-italic text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#F6D782]" />
                  <span>{isMr ? 'नमुना पान वाचा' : 'Look Inside'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Institutional Publishing Ledger Strip (Big-Press Standard) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#E3DAC6] bg-[#FAF7F0] text-left">
            <div className="py-3 pr-3 lg:px-4 lg:pl-0">
              <p className="text-[9.5px] font-mono not-italic uppercase tracking-[0.16em] text-[#8A3B28] font-semibold">
                {isMr ? 'प्रकाशन मानक · ०१' : '01 · Curated Imprint'}
              </p>
              <p className="mt-0.5 text-xs font-serif not-italic font-semibold text-[#0B1325]">
                {isMr
                  ? 'मराठी कथा, प्रवासवर्णन व विचारग्रंथ'
                  : 'Literary Fiction, Travel & Ideas'}
              </p>
            </div>
            <div className="py-3 pl-3 lg:px-4 border-l border-[#E3DAC6]">
              <p className="text-[9.5px] font-mono not-italic uppercase tracking-[0.16em] text-[#8A3B28] font-semibold">
                {isMr ? 'संपादन · ०२' : '02 · Editorial Craft'}
              </p>
              <p className="mt-0.5 text-xs font-serif not-italic font-semibold text-[#0B1325]">
                {isMr
                  ? 'सखोल संपादन व प्रमाणित अक्षरजुळणी'
                  : 'Archival Typography & Binding'}
              </p>
            </div>
            <div className="py-3 pr-3 lg:px-4 border-t lg:border-t-0 lg:border-l border-[#E3DAC6]">
              <p className="text-[9.5px] font-mono not-italic uppercase tracking-[0.16em] text-[#8A3B28] font-semibold">
                {isMr ? 'अधिकृत नोंदणी · ०३' : '03 · Verified Press'}
              </p>
              <p className="mt-0.5 text-xs font-serif not-italic font-semibold text-[#0B1325]">
                {isMr
                  ? 'राजा राममोहन रॉय ISBN-13 नोंदणीकृत'
                  : 'Official Government ISBN-13 Editions'}
              </p>
            </div>
            <div className="py-3 pl-3 lg:px-4 lg:pr-0 border-t lg:border-t-0 border-l border-[#E3DAC6]">
              <p className="text-[9.5px] font-mono not-italic uppercase tracking-[0.16em] text-[#8A3B28] font-semibold">
                {isMr ? 'वाचक सेवा · ०४' : '04 · Direct Dispatch'}
              </p>
              <p className="mt-0.5 text-xs font-serif not-italic font-semibold text-[#0B1325]">
                {isMr
                  ? 'संपूर्ण भारतभर सुरक्षित टपाल वितरण'
                  : 'Tracked Pan-India Reader Delivery'}
              </p>
            </div>
          </div>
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
        className="akath-io-section akath-cv-section is-visible relative z-10 w-full overflow-hidden pt-16 pb-24 sm:pt-20 sm:pb-28 lg:pt-24 lg:pb-32 border-b border-[#E4DCCB] bg-[#FAF7F0] text-[#141519]"
      >
        {/* Heritage Sandstone Courtyard Verandah 2K Artwork — Anchored to Natural Scenic Horizon Height so It Stays Tack-Sharp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[420px] sm:h-[480px] lg:h-[540px] overflow-hidden"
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
                'linear-gradient(180deg, #FAF7F0 0%, rgba(250,247,240,0.92) 34%, rgba(250,247,240,0.72) 60%, rgba(250,247,240,0.18) 100%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-4 sm:px-8 lg:px-12 space-y-6 sm:space-y-8 min-w-0">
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
                : 'Every book begins with an idea. Share your manuscript with Akath Prakashan and bring meaningful Marathi writing into finely crafted print.'}
            </p>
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
