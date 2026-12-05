import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  ArrowRight,
  Truck,
  BookOpen,
} from 'lucide-react';
import { BookRecord, CartItemInput, CartQuoteResponse } from '../types/publishing';
import { BookCoverArt } from './BookCoverArt';
import { useLanguage } from '../i18n/translations';

interface MiniCartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItemInput[];
  cartQuote: CartQuoteResponse | null;
  books: BookRecord[];
  onUpdateQuantity: (bookId: string, quantity: number) => void;
  onRemoveItem: (bookId: string) => void;
  onNavigate: (path: string) => void;
}

const FREE_SHIPPING_THRESHOLD = 600;

export const MiniCartDrawer: React.FC<MiniCartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  cartQuote,
  books,
  onUpdateQuantity,
  onRemoveItem,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 60);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const resolvedLines = cartItems
    .map((item) => {
      const book = books.find((b) => b.id === item.bookId);
      if (!book) return null;
      return {
        book,
        quantity: item.quantity,
        lineTotal: book.price * item.quantity,
      };
    })
    .filter((line): line is { book: BookRecord; quantity: number; lineTotal: number } =>
      Boolean(line)
    );

  const subtotal =
    cartQuote?.subtotal ??
    resolvedLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const totalCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const shippingProgress = Math.min(
    100,
    Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100)
  );

  const goTo = (path: string) => {
    onClose();
    onNavigate(path);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[110] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={isMr ? 'तुमची पुस्तक पिशवी' : 'Your Book Bag'}
          data-testid="mini-cart-drawer"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0E172E]/55 backdrop-blur-[2px]"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.9 }}
            className="relative z-10 w-full max-w-[420px] h-full bg-[#FBF7EE] text-[#1C1917] shadow-[-16px_0_48px_rgba(15,24,48,0.28)] border-l border-[#E6DCC8] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6DCC8] bg-[#FAF4E8]">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#172C68] text-[#E8C56E]">
                  <ShoppingBag className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-serif text-[17px] font-bold text-[#141519] leading-tight">
                    {isMr ? 'पुस्तक पिशवी' : 'Your Book Bag'}
                  </h2>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#5F5A52]">
                    {isMr ? `${totalCount} पुस्तके निवडली` : `${totalCount} item${totalCount === 1 ? '' : 's'} selected`}
                  </p>
                </div>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label={isMr ? 'पिशवी बंद करा' : 'Close book bag'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#DFD5C2] bg-white/80 hover:bg-[#172C68] hover:text-white text-[#1C1917] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Free Shipping Progress Strip */}
            {resolvedLines.length > 0 && (
              <div className="px-5 py-3 bg-[#F3EBDC] border-b border-[#E6DCC8]">
                <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[#172C68]">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#A63A24] shrink-0" />
                    {remainingForFreeShipping === 0
                      ? isMr
                        ? 'मोफत इंडिया पोस्ट वितरण लागू झाले!'
                        : 'Free India Post shipping unlocked!'
                      : isMr
                      ? `मोफत वितरणासाठी अजून ₹${remainingForFreeShipping} जोडा`
                      : `Add ₹${remainingForFreeShipping} more for free shipping`}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#5F5A52]">
                    {shippingProgress}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-[#DFD5C2] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      remainingForFreeShipping === 0 ? 'bg-[#1F6F50]' : 'bg-[#172C68]'
                    }`}
                    style={{ width: `${shippingProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Cart Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
              {resolvedLines.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#EFE6D5] border border-[#E0D4BE] flex items-center justify-center mb-4 text-[#172C68]">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <p className="font-serif text-[19px] font-bold text-[#141519]">
                    {isMr ? 'तुमची पुस्तक पिशवी रिकामी आहे' : 'Your book bag is empty'}
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#5F5A52] max-w-[260px]">
                    {isMr
                      ? 'अकथ प्रकाशनाची निवडक मराठी पुस्तके पाहा आणि तुमच्या वाचनसंग्रहात जोडा.'
                      : 'Explore curated Marathi literature from Akath Prakashan and add editions to your bag.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => goTo('/books')}
                    className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#172C68] hover:bg-[#0F1E4A] text-[#FFFDF7] text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    <span>{isMr ? 'पुस्तके पाहा' : 'Browse Books'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                resolvedLines.map(({ book, quantity, lineTotal }) => (
                  <div
                    key={book.id}
                    className="flex gap-3.5 p-3 rounded-2xl bg-white border border-[#E6DCC8] shadow-[0_2px_10px_rgba(20,21,25,0.04)]"
                  >
                    <button
                      type="button"
                      onClick={() => goTo(`/books/${book.slug}`)}
                      className="w-[62px] h-[90px] rounded-lg overflow-hidden shrink-0 border border-[#E6DCC8] bg-[#F3EBDC] cursor-pointer"
                      aria-label={book.title}
                    >
                      <BookCoverArt
                        book={book}
                        className="w-full h-full object-cover"
                        sizes="64px"
                      />
                    </button>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => goTo(`/books/${book.slug}`)}
                            className="text-left font-serif text-[15px] font-bold text-[#141519] hover:text-[#172C68] leading-snug line-clamp-2 cursor-pointer"
                          >
                            {book.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(book.id)}
                            aria-label={
                              isMr ? `${book.title} काढा` : `Remove ${book.title}`
                            }
                            className="p-1 rounded-md text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="mt-0.5 text-[12px] text-[#5F5A52]">
                          ₹{book.price} {isMr ? 'प्रति प्रत' : 'per copy'}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-full border border-[#DCD0B8] bg-[#FAF7F0]">
                          <button
                            type="button"
                            onClick={() =>
                              quantity <= 1
                                ? onRemoveItem(book.id)
                                : onUpdateQuantity(book.id, quantity - 1)
                            }
                            aria-label={isMr ? 'संख्या कमी करा' : 'Decrease quantity'}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-l-full hover:bg-[#EFE6D5] text-[#141519] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 font-mono text-[12px] font-semibold tabular-nums text-[#141519]">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQuantity(
                                book.id,
                                Math.min(Math.min(book.stock, 20), quantity + 1)
                              )
                            }
                            disabled={quantity >= Math.min(book.stock, 20)}
                            aria-label={isMr ? 'संख्या वाढवा' : 'Increase quantity'}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-r-full hover:bg-[#EFE6D5] disabled:opacity-40 text-[#141519] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-mono text-[14px] font-bold tabular-nums text-[#172C68]">
                          ₹{lineTotal}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Totals & CTAs */}
            {resolvedLines.length > 0 && (
              <div className="px-5 py-4 border-t border-[#E6DCC8] bg-[#FAF4E8] space-y-3">
                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-[#5F5A52] font-medium">
                    {isMr ? 'अंदाजित एकूण' : 'Estimated Subtotal'}
                  </span>
                  <span className="font-mono text-[18px] font-bold tabular-nums text-[#141519]">
                    ₹{subtotal}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => goTo('/cart')}
                    className="py-2.5 px-3 rounded-xl border border-[#172C68]/25 bg-white hover:bg-[#F3EBDC] text-[#172C68] text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    {isMr ? 'पूर्ण पिशवी' : 'Full Bag'}
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo('/checkout')}
                    className="py-2.5 px-3 rounded-xl bg-[#172C68] hover:bg-[#0F1E4A] text-[#FFFDF7] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{isMr ? 'ऑर्डर करा' : 'Checkout'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
