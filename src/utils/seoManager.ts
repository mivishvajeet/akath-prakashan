import { BookRecord, AuthorRecord, EditorialArticle } from '../types/publishing';
import { resolvePublicAssetUrl } from './githubPagesAdapter';

interface SeoContextInput {
  path: string;
  books: BookRecord[];
  authors: AuthorRecord[];
  articles: EditorialArticle[];
  lang: 'mr' | 'en';
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(id: string, payload: Record<string, unknown> | null) {
  const existing = document.getElementById(id);
  if (!payload) {
    if (existing) existing.remove();
    return;
  }
  let script = existing as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

function toAbsoluteUrl(relativeOrAbsolute?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://akathpublication.arthsankalp.com';
  if (!relativeOrAbsolute) {
    return `${origin}/assets/akath/akath-logo.png`;
  }
  if (/^https?:\/\//i.test(relativeOrAbsolute)) {
    return relativeOrAbsolute;
  }
  const clean = resolvePublicAssetUrl(relativeOrAbsolute) || relativeOrAbsolute;
  if (/^https?:\/\//i.test(clean)) return clean;
  return `${origin}/${clean.replace(/^\.?\//, '')}`;
}

/**
 * Synchronizes document title, meta description, canonical URL, OpenGraph & Twitter share cards,
 * and Schema.org JSON-LD (Book, Article, Person, ItemList) for the active route.
 */
export function syncRouteSeoMetadata({
  path,
  books,
  authors,
  articles,
  lang,
}: SeoContextInput): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const isMr = lang === 'mr';
  const cleanPath = (path || '/').split('?')[0] || '/';
  const canonicalUrl = `${window.location.origin}${cleanPath === '/' ? '/' : cleanPath}`;
  const defaultImage = toAbsoluteUrl('/assets/halftone/heritage-tram-960w.webp');

  let title = isMr
    ? 'अकथ प्रकाशन | स्वतंत्र मराठी साहित्य प्रकाशन संस्था'
    : 'Akath Prakashan – Independent Marathi Literary Publishing House';
  let description = isMr
    ? 'अकथ प्रकाशन, नांदेड — निवडक मराठी पुस्तके, वाचनकट्टा संपादकीय लेख, पहिलं पान उतारा वाचन आणि भारतभर थेट ग्रंथ वितरण.'
    : 'Discover curated Marathi literature, read sample pages, and order archival editions directly from Akath Prakashan, Nanded with pan-India delivery.';
  let ogType = 'website';
  let ogImage = defaultImage;
  let jsonLd: Record<string, unknown> | null = null;

  // 1. Individual Book Page -> Schema.org Book + Offer JSON-LD
  if (cleanPath.startsWith('/books/')) {
    const slug = cleanPath.replace('/books/', '').trim();
    const book = books.find((b) => b.slug === slug || b.id === slug);
    if (book) {
      const author = authors.find((a) => a.id === book.authorId);
      const authorLabel = author ? author.name : book.publisher;
      title = `${book.title} — ${authorLabel} | ${isMr ? 'अकथ प्रकाशन' : 'Akath Prakashan'}`;
      description = `${book.title} (${book.category}) by ${authorLabel}. ₹${book.price} INR — ${book.description.slice(0, 125)}`;
      ogType = 'book';
      ogImage = toAbsoluteUrl(book.coverImageUrl || book.coverSpreadUrl);

      const availabilityUrl =
        book.availability === 'out_of_stock' || book.stock <= 0
          ? 'https://schema.org/OutOfStock'
          : book.stock <= 5
          ? 'https://schema.org/LimitedAvailability'
          : 'https://schema.org/InStock';

      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Book',
        name: book.title,
        alternateName: book.transliteratedTitle,
        description: book.description,
        url: canonicalUrl,
        image: ogImage,
        inLanguage: 'mr',
        bookFormat: 'https://schema.org/Paperback',
        bookEdition: book.edition,
        ...(book.isbn ? { isbn: book.isbn } : {}),
        ...(book.pageCount ? { numberOfPages: book.pageCount } : {}),
        datePublished: book.publicationDate,
        author: {
          '@type': 'Person',
          name: author ? `${author.name} (${author.transliteratedName})` : book.publisher,
        },
        publisher: {
          '@type': 'Organization',
          name: 'अकथ प्रकाशन (Akath Prakashan)',
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'INR',
          price: String(book.price),
          availability: availabilityUrl,
          seller: {
            '@type': 'Organization',
            name: 'अकथ प्रकाशन (Akath Prakashan)',
          },
        },
      };
    }
  } else if (cleanPath === '/books') {
    title = isMr
      ? 'पुस्तकपेढी (Bookstore) | अकथ प्रकाशन'
      : 'Published Marathi Books & Editions | Akath Prakashan';
    description = isMr
      ? 'अकथ प्रकाशनाची सर्व प्रकाशित मराठी पुस्तके — दीर्घकथा, प्रवासवर्णन आणि वैचारिक ग्रंथ. ₹५००+ वर मोफत ट्रॅक्ड वितरण.'
      : 'Browse all published Marathi books from Akath Prakashan with sample previews, ISBN editions, Cashfree UPI checkout, and tracked India shipping.';
    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      url: canonicalUrl,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: books.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${window.location.origin}/books/${b.slug}`,
          name: b.title,
        })),
      },
    };
  } else if (cleanPath.startsWith('/authors/')) {
    const slug = cleanPath.replace('/authors/', '').trim();
    const author = authors.find((a) => a.slug === slug || a.id === slug);
    if (author) {
      title = `${author.name} (${author.transliteratedName}) | ${isMr ? 'अकथ प्रकाशन' : 'Akath Prakashan'}`;
      description = author.biography.slice(0, 155);
      ogType = 'profile';
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: author.name,
        alternateName: author.transliteratedName,
        description: author.biography,
        url: canonicalUrl,
      };
    }
  } else if (cleanPath.startsWith('/vachankatta/')) {
    const sub = cleanPath.replace('/vachankatta/', '').trim();
    const article = articles.find((a) => a.slug === sub || a.id === sub);
    if (article) {
      title =
        article.seoTitle ||
        `${article.title} | ${isMr ? 'वाचनकट्टा · अकथ प्रकाशन' : 'Vachankatta · Akath Prakashan'}`;
      description = (article.seoDescription || article.summary || article.subtitle).slice(0, 155);
      ogType = 'article';
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: article.title,
        description: article.summary || article.subtitle,
        datePublished: article.publishedAt,
        inLanguage: 'mr',
        author: {
          '@type': 'Person',
          name: article.contributorName,
        },
        publisher: {
          '@type': 'Organization',
          name: 'अकथ प्रकाशन (Akath Prakashan)',
        },
        mainEntityOfPage: canonicalUrl,
      };
    }
  } else if (cleanPath === '/submit-manuscript') {
    title = isMr
      ? 'हस्तलिखित पाठवा | अकथ प्रकाशन'
      : 'Submit Your Marathi Manuscript | Akath Prakashan';
    description = isMr
      ? 'अकथ प्रकाशनाकडे तुमचे मराठी हस्तलिखित पाठवा — पारदर्शक संपादकीय परीक्षण, ग्रंथ आरेखन आणि ISBN प्रकाशन प्रक्रिया.'
      : 'Submit original Marathi fiction, poetry, essays, or non-fiction manuscripts to Akath Prakashan for editorial review and ISBN publication.';
  } else if (cleanPath === '/' || cleanPath === '') {
    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BookStore',
      name: 'अकथ प्रकाशन (Akath Prakashan)',
      url: canonicalUrl,
      image: defaultImage,
      description,
      telephone: '+91-92702-82932',
      email: 'akathpublication@gmail.com',
      priceRange: '₹₹',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Nanded',
        addressRegion: 'Maharashtra',
        addressCountry: 'IN',
      },
    };
  }

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertCanonical(canonicalUrl);
  upsertMeta('property', 'og:type', ogType);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', ogImage);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', ogImage);
  upsertJsonLd('akath-dynamic-jsonld', jsonLd);
}
