import React, { useState, memo } from 'react';
import { resolvePublicAssetUrl } from '../utils/githubPagesAdapter';
import { HALFTONE_LQIP } from '../data/halftoneLqip';

export type HalftoneSceneId =
  | 'hero-archway'
  | 'connaught-colonnade'
  | 'ladakh-highway'
  | 'courtyard-writer'
  | 'banyan-roots'
  | 'himalayan-peaks'
  | 'backwaters-dusk'
  | 'heritage-tram'
  | 'sandstone-horizon'
  | 'peacock-cream'
  | 'monsoon-ridge-hut'
  | 'mountain-river-valley'
  | 'misty-hills-village'
  | 'spiti-valley-pass'
  | 'golden-fort-sun'
  | 'kerala-lagoon'
  | 'jatayu-hills'
  | 'ranthambore-tiger'
  | 'deccan-night-footer'
  | 'sahyadri-twilight';

interface HalftoneSceneMeta {
  baseName: string;
  altEn: string;
  altMr: string;
  fallbackGradient: string;
  objectPosition: string;
}

export const HALFTONE_SCENES: Record<HalftoneSceneId, HalftoneSceneMeta> = {
  'hero-archway': {
    baseName: 'hero-archway',
    altEn:
      'Indian halftone print of carved sandstone arches and a chhatri pavilion against a warm parchment sky',
    altMr:
      'कोरीव वाळूच्या दगडाच्या कमानी आणि छत्रीच्या शिखराचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #FAF7F0 0%, #F4DFC8 60%, #E4B28B 100%)',
    objectPosition: 'center bottom',
  },
  'connaught-colonnade': {
    baseName: 'connaught-colonnade',
    altEn:
      'Monochrome indigo Indian halftone print of classic white heritage colonnade arches and tree-lined avenue',
    altMr:
      'ऐतिहासिक पांढऱ्या कमानदार स्तंभांचे निळ्या रंगातील भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #FAF7F0 0%, #ECE9E2 60%, #C5CCD8 100%)',
    objectPosition: 'center center',
  },
  'ladakh-highway': {
    baseName: 'ladakh-highway',
    altEn:
      'Indian halftone print of a winding Himalayan mountain highway, sunlit cliffs, and river valley under a deep indigo sky',
    altMr:
      'हिमालयातील वळणदार डोंगरी रस्ता, सुवर्ण दरी आणि निळ्या आकाशाचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #0E1838 0%, #1E357A 52%, #9A6438 100%)',
    objectPosition: 'center 58%',
  },
  'courtyard-writer': {
    baseName: 'courtyard-writer',
    altEn:
      'Indian halftone print of a heritage sandstone courtyard verandah framed by bougainvillea',
    altMr:
      'पारंपरिक भारतीय वाड्याच्या कोरीव अंगणातील शांत हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #FAF7F0 0%, #EFE0CC 60%, #D99B72 100%)',
    objectPosition: 'center bottom',
  },
  'banyan-roots': {
    baseName: 'banyan-roots',
    altEn:
      'Indian halftone print of an ancient living banyan root bridge arching over a misty forest stream',
    altMr:
      'प्राचीन वडाच्या पारंब्यांचा पूल आणि धुक्याच्छादित डोंगररांगांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #EFECE2 0%, #B8C4B0 55%, #2D4A3A 100%)',
    objectPosition: 'center 55%',
  },
  'himalayan-peaks': {
    baseName: 'himalayan-peaks',
    altEn:
      'Indian halftone print of snow-capped Himalayan peaks, stone mountain dwellings, and fluttering prayer flags',
    altMr:
      'हिमालयीन हिमाच्छादित शिखरे आणि पर्वतरांगांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #1D4476 0%, #6A90B8 55%, #DFC8A2 100%)',
    objectPosition: 'center center',
  },
  'backwaters-dusk': {
    baseName: 'backwaters-dusk',
    altEn:
      'Indian halftone print of tranquil golden backwaters, swaying palms, and a traditional wooden houseboat',
    altMr:
      'शांत पाण्यातील पारंपरिक नाव आणि नारळाच्या झाडांचे संध्याकाळचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #E8B878 0%, #869B74 52%, #294D46 100%)',
    objectPosition: 'center 58%',
  },
  'heritage-tram': {
    baseName: 'heritage-tram',
    altEn:
      'Indian halftone print of a heritage domed library boulevard, vintage street tram, and spring blossoms',
    altMr:
      'ऐतिहासिक घुमट, फुललेले वृक्ष आणि पारंपरिक ट्रॅमचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #FAF7F0 0%, #EEDAC0 55%, #3A5A96 100%)',
    objectPosition: 'center bottom',
  },
  'sandstone-horizon': {
    baseName: 'sandstone-horizon',
    altEn:
      'Indian halftone print of a carved sandstone arch overlooking a golden fort horizon at sunset',
    altMr:
      'कोरीव दगडी कमानीतून दिसणारी सुवर्ण संध्याकाळ आणि किल्ल्याचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #F6E2BE 0%, #E7A76B 55%, #8D3E2D 100%)',
    objectPosition: 'center center',
  },
  'peacock-cream': {
    baseName: 'peacock-cream',
    altEn:
      'Indian halftone lithograph of a peacock displaying its feathers against warm cotton rag paper',
    altMr:
      'पिसारा फुलवलेल्या मोराचे पारंपरिक भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(135deg, #FAF7F0 0%, #EFE8D8 55%, #1E357A 100%)',
    objectPosition: 'right center',
  },
  'monsoon-ridge-hut': {
    baseName: 'monsoon-ridge-hut',
    altEn:
      'Indian halftone print of a serene hillside timber cabin overlooking misty emerald mountain ridges under a coral dawn sky',
    altMr:
      'धुक्याच्छादित हिरव्या डोंगररांगा आणि पहाटेच्या गुलाबी आकाशाचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #E8967B 0%, #B8C4B0 52%, #244A39 100%)',
    objectPosition: 'center center',
  },
  'mountain-river-valley': {
    baseName: 'mountain-river-valley',
    altEn:
      'Indian halftone print of a tranquil mountain river winding through pine forests, wildflowers, and distant snow peaks',
    altMr:
      'डोंगरी नदी, रानफुले आणि हिमाच्छादित पर्वतांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #27507C 0%, #8CA7BD 52%, #39553B 100%)',
    objectPosition: 'center center',
  },
  'misty-hills-village': {
    baseName: 'misty-hills-village',
    altEn:
      'Indian halftone print of traditional hillside houses, handwoven textile motifs, and layered blue mountain ranges',
    altMr:
      'पारंपरिक विणकाम, डोंगरी गाव आणि निळ्या पर्वतरांगांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #C86042 0%, #5B738F 55%, #2B3942 100%)',
    objectPosition: 'right center',
  },
  'spiti-valley-pass': {
    baseName: 'spiti-valley-pass',
    altEn:
      'Indian halftone print of a high-altitude mountain valley, sunlit stone terraces, and crisp indigo sky',
    altMr:
      'उंच डोंगरी दरी आणि निळ्या आकाशाचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #1E4474 0%, #869EB8 55%, #BA8F5E 100%)',
    objectPosition: 'right center',
  },
  'golden-fort-sun': {
    baseName: 'golden-fort-sun',
    altEn:
      'Indian halftone print of a hilltop sandstone fort glowing beneath a large golden rising sun',
    altMr:
      'उगवत्या सुवर्ण सूर्याखालील ऐतिहासिक गडकिल्ल्याचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #F6E4C4 0%, #E7A95A 55%, #8D3E2D 100%)',
    objectPosition: 'center 42%',
  },
  'kerala-lagoon': {
    baseName: 'kerala-lagoon',
    altEn:
      'Indian halftone print of a serene coastal lagoon with coconut palms, hibiscus blossoms, and a wooden boat',
    altMr:
      'नारळाच्या बागा, जास्वंदीची फुले आणि शांत खाडीतील नावेचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #2B7A88 0%, #A9CEBF 55%, #1E4B45 100%)',
    objectPosition: 'right center',
  },
  'jatayu-hills': {
    baseName: 'jatayu-hills',
    altEn:
      'Indian halftone print of a monumental rock-carved eagle sculpture perched atop lush green hills',
    altMr:
      'हिरव्या डोंगरमाथ्यावरील भव्य शिल्पाचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #629392 0%, #B4C8B4 55%, #2D533C 100%)',
    objectPosition: 'right center',
  },
  'ranthambore-tiger': {
    baseName: 'ranthambore-tiger',
    altEn:
      'Indian halftone print of a Bengal tiger standing amid ancient stone fort ruins and lush forest foliage',
    altMr:
      'प्राचीन गड-अवशेष आणि अरण्यातील वाघाचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #DCE0C8 0%, #879E74 55%, #284632 100%)',
    objectPosition: 'right center',
  },
  'deccan-night-footer': {
    baseName: 'deccan-night-footer',
    altEn:
      'Indian halftone nocturnal panorama of a spreading banyan silhouette, starry midnight-indigo Deccan sky, crescent moon, and glowing lanterns along a quiet river shore',
    altMr:
      'चांदण्या रात्रीतील वडाचे झाड, अर्धचंद्र आणि शांत किनाऱ्यावरील दिव्यांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #0C152C 0%, #132247 52%, #1D3162 100%)',
    objectPosition: 'center bottom',
  },
  'sahyadri-twilight': {
    baseName: 'sahyadri-twilight',
    altEn:
      'Indian halftone print of Maharashtra Sahyadri Western Ghats mountain ridges and stone fort ramparts glowing at twilight',
    altMr:
      'संध्याकाळच्या निळ्या आकाशाखालील सह्याद्रीच्या डोंगररांगा आणि गडकिल्ल्यांचे भारतीय हाफटोन चित्र',
    fallbackGradient:
      'linear-gradient(180deg, #0D1633 0%, #1C2F63 54%, #5B3B2B 100%)',
    objectPosition: 'center 54%',
  },
};

function buildHalftoneUrls(baseName: string) {
  const resolve = (rel: string) => resolvePublicAssetUrl(rel) || rel;
  const avif480 = resolve(`/assets/halftone/${baseName}-480w.avif`);
  const avif960 = resolve(`/assets/halftone/${baseName}-960w.avif`);
  const avif1440 = resolve(`/assets/halftone/${baseName}.avif`);
  const webp480 = resolve(`/assets/halftone/${baseName}-480w.webp`);
  const webp960 = resolve(`/assets/halftone/${baseName}-960w.webp`);
  const webp1440 = resolve(`/assets/halftone/${baseName}.webp`);
  return {
    avifSrcSet: `${avif480} 480w, ${avif960} 960w, ${avif1440} 1440w`,
    webpSrcSet: `${webp480} 480w, ${webp960} 960w, ${webp1440} 1440w`,
    fallbackSrc: webp960,
  };
}

interface HalftoneBackdropPlateProps {
  scene: HalftoneSceneId;
  priority?: boolean;
  isMr?: boolean;
  className?: string;
  imgClassName?: string;
  objectPosition?: string;
  opacityClass?: string;
  sizes?: string;
}

/**
 * 3-tier responsive AVIF + WebP Indian halftone backdrop plate (480w / 960w / 1440w)
 * with 0ms inline LQIP blur-up placeholder and silky opacity reveal.
 */
export const HalftoneBackdropPlate: React.FC<HalftoneBackdropPlateProps> = memo(({
  scene,
  priority = false,
  isMr = false,
  className = '',
  imgClassName = '',
  objectPosition,
  opacityClass = 'opacity-100',
  sizes = '(max-width: 520px) 480px, (max-width: 1024px) 960px, 100vw',
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(priority);
  const meta = HALFTONE_SCENES[scene];
  const urls = buildHalftoneUrls(meta.baseName);
  const lqip = HALFTONE_LQIP[meta.baseName];
  const resolvedPos = objectPosition || meta.objectPosition;
  const resolveUrl = (rel: string) => resolvePublicAssetUrl(rel) || rel;
  const crispAvifSrc = resolveUrl(`/assets/halftone/${meta.baseName}.avif`);
  const crispWebpSrc = resolveUrl(`/assets/halftone/${meta.baseName}.webp`);
  const effectiveSizes = priority ? '100vw' : sizes;
  const effectiveAvifSet = priority ? `${crispAvifSrc} 1440w` : urls.avifSrcSet;
  const effectiveWebpSet = priority ? `${crispWebpSrc} 1440w` : urls.webpSrcSet;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      style={{
        background: failed || !loaded ? meta.fallbackGradient : 'transparent',
      }}
    >
      {/* 0ms Inline LQIP Blur-Up Underlay (Only for deferred off-screen plates) */}
      {!priority && lqip && !loaded && (
        <div
          className={`absolute inset-0 scale-105 bg-cover bg-no-repeat ${opacityClass}`}
          style={{
            backgroundImage: `url("${lqip}")`,
            backgroundPosition: resolvedPos,
            filter: 'blur(8px)',
          }}
        />
      )}

      {!failed && (
        <picture className="block w-full h-full">
          <source type="image/avif" srcSet={effectiveAvifSet} sizes={effectiveSizes} />
          <source type="image/webp" srcSet={effectiveWebpSet} sizes={effectiveSizes} />
          <img
            src={priority ? crispWebpSrc : urls.fallbackSrc}
            alt={isMr ? meta.altMr : meta.altEn}
            width={1440}
            height={810}
            loading={priority ? 'eager' : 'lazy'}
            decoding={priority ? 'sync' : 'async'}
            fetchPriority={priority ? 'high' : 'low'}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            style={
              objectPosition === 'responsive'
                ? undefined
                : {
                    objectPosition: resolvedPos,
                  }
            }
            className={`w-full h-full object-cover transition-opacity duration-300 ease-out ${
              loaded ? opacityClass : 'opacity-0'
            } ${imgClassName}`}
          />
        </picture>
      )}
    </div>
  );
});

interface HalftonePrintCardImageProps {
  scene: HalftoneSceneId;
  isMr?: boolean;
  className?: string;
  aspectClass?: string;
  objectPosition?: string;
  sizes?: string;
}

/**
 * Gallery-framed 3-tier responsive AVIF + WebP editorial print plate with 0ms LQIP blur-up.
 */
export const HalftonePrintCardImage: React.FC<HalftonePrintCardImageProps> = memo(({
  scene,
  isMr = false,
  className = '',
  aspectClass = 'aspect-[16/10]',
  objectPosition,
  sizes = '(max-width: 640px) 480px, (max-width: 1024px) 50vw, 600px',
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const meta = HALFTONE_SCENES[scene];
  const urls = buildHalftoneUrls(meta.baseName);
  const lqip = HALFTONE_LQIP[meta.baseName];
  const resolvedPos = objectPosition || meta.objectPosition;

  return (
    <div
      className={`relative overflow-hidden ${aspectClass} ${className}`}
      style={{ background: meta.fallbackGradient }}
    >
      {lqip && !loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-105 bg-cover bg-no-repeat"
          style={{
            backgroundImage: `url("${lqip}")`,
            backgroundPosition: resolvedPos,
            filter: 'blur(8px)',
          }}
        />
      )}

      {!failed && (
        <picture className="block w-full h-full">
          <source type="image/avif" srcSet={urls.avifSrcSet} sizes={sizes} />
          <source type="image/webp" srcSet={urls.webpSrcSet} sizes={sizes} />
          <img
            src={urls.fallbackSrc}
            alt={isMr ? meta.altMr : meta.altEn}
            width={1440}
            height={810}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            style={{
              objectPosition: resolvedPos,
            }}
            className={`w-full h-full object-cover transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.025] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </picture>
      )}
    </div>
  );
});

interface HalftoneMastheadShellProps {
  scene: HalftoneSceneId;
  tone?: 'light' | 'dark';
  children: React.ReactNode;
  className?: string;
}

/**
 * Museum-grade split-edge editorial masthead.
 */
export const HalftoneMastheadShell: React.FC<HalftoneMastheadShellProps> = memo(({
  scene,
  tone = 'light',
  children,
  className = '',
}) => {
  const isDark = tone === 'dark';

  return (
    <section
      className={`relative overflow-hidden border-b ${
        isDark
          ? 'bg-[#0F1838] border-white/10 text-[#FFFDF7]'
          : 'bg-[#FAF7F0] border-[#E4DCCB] text-[#141519]'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-[54%] lg:w-[48%] overflow-hidden"
      >
        <HalftoneBackdropPlate
          scene={scene}
          sizes="(max-width: 520px) 480px, (max-width: 1024px) 60vw, 50vw"
          opacityClass={isDark ? 'opacity-65 md:opacity-90' : 'opacity-20 md:opacity-100'}
        />
        <div
          className="absolute inset-0 hidden md:block"
          style={
            isDark
              ? {
                  background:
                    'linear-gradient(90deg, #0F1838 0%, rgba(15,24,56,0.88) 18%, rgba(15,24,56,0.22) 50%, rgba(15,24,56,0.04) 100%)',
                }
              : {
                  background:
                    'linear-gradient(90deg, #FAF7F0 0%, rgba(250,247,240,0.94) 18%, rgba(250,247,240,0.22) 48%, rgba(250,247,240,0) 72%)',
                }
          }
        />
        <div
          className="absolute inset-0 md:hidden"
          style={{
            background: isDark
              ? 'rgba(15,24,56,0.74)'
              : 'rgba(250,247,240,0.82)',
          }}
        />
      </div>

      <div className="relative z-10">{children}</div>
    </section>
  );
});
