import React from 'react';
import { motion } from 'motion/react';
import { BookRecord, AuthorRecord } from '../types/publishing';
import { BookCoverArt } from './BookCoverArt';
import { useLanguage } from '../i18n/translations';
import { Check, ShoppingBag, BookOpen, ArrowUpRight } from 'lucide-react';

interface BookCardProps {
  book: BookRecord;
  author?: AuthorRecord;
  onSelectBook: (slug: string) => void;
  onSelectAuthor?: (slug: string) => void;
  onAddToCart: (bookId: string) => void;
  onOpenExcerpt?: (excerptId: string) => void;
  justAdded?: boolean;
}

export const BookCard: React.FC<BookCardProps> = ({
  book,
  author,
  onSelectBook,
  onSelectAuthor,
  onAddToCart,
  onOpenExcerpt,
  justAdded = false,
}) => {
  const { lang, t } = useLanguage();
  const isAvailable = book.availability !== 'out_of_stock' && book.stock > 0;

  const availabilityLabel =
    book.availability === 'out_of_stock' || book.stock <= 0
      ? t.book.outOfStock
      : book.availability === 'limited_stock' || book.stock <= 5
      ? `${t.book.limitedStock} (${book.stock})`
      : t.book.inStock;

  return (
    <motion.article
      whileHover={{ y: -3 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="group relative bg-[#FFFFFF] rounded-2xl border border-[#E4DCCB] p-4 sm:p-5 flex flex-col justify-between transition-all hover:border-[#1E357A]/40 hover:shadow-[0_20px_40px_-22px_rgba(20,21,25,0.16)]"
    >
      <div>
        {/* Top Metadata Row */}
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-[0.1em] text-[#6B655D] mb-3 px-0.5">
          <span className="font-semibold text-[#7D3A2A] truncate">
            {book.category}
          </span>
          <span
            className={`shrink-0 ${
              !isAvailable
                ? 'text-[#B42318] font-medium'
                : book.stock <= 5
                ? 'text-[#C84B31] font-semibold'
                : 'text-[#174D3A] font-medium'
            }`}
          >
            {availabilityLabel}
          </span>
        </div>

        {/* Clean Matte Archival Pedestal for 3D Book Cover */}
        <div className="relative bg-[#F4EFE4] rounded-xl py-6 px-5 mb-4 flex items-center justify-center border border-[#EAE3D5] overflow-hidden">
          <div className="w-[74%] max-w-[168px] relative z-10 drop-shadow-[0_14px_22px_rgba(20,21,25,0.2)]">
            <BookCoverArt
              book={book}
              author={author}
              size="md"
              onClick={() => onSelectBook(book.slug)}
            />
          </div>
        </div>

        {/* Book Title & Author */}
        <div className="px-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="type-book-title text-[#141519] group-hover:text-[#1E357A] transition-colors">
              <button
                type="button"
                onClick={() => onSelectBook(book.slug)}
                className="text-left focus:outline-none cursor-pointer"
              >
                {book.title}
              </button>
            </h3>
            <button
              type="button"
              onClick={() => onSelectBook(book.slug)}
              aria-label={book.title}
              className="p-1 text-[#6B655D] group-hover:text-[#1E357A] transition-colors shrink-0 cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          {author && (
            <div className="mt-0.5">
              {onSelectAuthor ? (
                <button
                  type="button"
                  onClick={() => onSelectAuthor(author.slug)}
                  className="text-[13px] font-medium text-[#1E357A] hover:underline transition-colors text-left cursor-pointer"
                >
                  {lang === 'mr'
                    ? author.name
                    : `${author.name} (${author.transliteratedName})`}
                </button>
              ) : (
                <span className="text-[13px] text-[#6B655D]">{author.name}</span>
              )}
            </div>
          )}

          <p className="mt-2 text-[13.5px] text-[#4A463F] line-clamp-2 leading-[1.6]">
            {book.description}
          </p>
        </div>
      </div>

      {/* Bottom Dock Bar inside Card */}
      <div className="mt-4 pt-3.5 border-t border-[#EAE3D5] flex items-center justify-between gap-2 px-0.5">
        <div>
          <span className="text-[18.5px] font-bold text-[#141519] tabular-nums">
            ₹{book.price}
          </span>
          <span className="block text-[11px] text-[#6B655D] truncate max-w-[105px]">
            {book.format.split('(')[0]}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {book.firstPageExcerptId && onOpenExcerpt && (
            <button
              type="button"
              onClick={() => onOpenExcerpt(book.firstPageExcerptId!)}
              className="p-2.5 rounded-xl text-[13px] font-medium text-[#141519] hover:text-[#1E357A] hover:bg-[#F4EFE4] border border-[#E4DCCB] bg-[#FAF7F0] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              title={t.book.readExcerpt}
              aria-label={`${t.book.readExcerpt} — ${book.title}`}
            >
              <BookOpen className="w-4 h-4 text-[#1E357A]" />
            </button>
          )}

          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => onAddToCart(book.id)}
            className={`px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              !isAvailable
                ? 'bg-[#F4EFE4] text-[#6B655D]/60 cursor-not-allowed'
                : justAdded
                ? 'bg-[#1E357A] text-[#FAF7F0]'
                : 'bg-[#C84B31] hover:bg-[#A93B24] text-[#FFFDF9]'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-4 h-4 text-[#FFD966]" />
                <span>{t.book.addedToCart}</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>{isAvailable ? t.book.addToCart : t.book.outOfStock}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </motion.article>
  );
};
