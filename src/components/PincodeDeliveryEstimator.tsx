import React, { useState } from 'react';
import { Truck, MapPin, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '../i18n/translations';

export interface PincodeDeliveryEstimatorProps {
  bookPrice: number;
  quantity?: number;
}

interface DeliveryEstimate {
  pincode: string;
  zoneLabelMr: string;
  zoneLabelEn: string;
  minDays: number;
  maxDays: number;
  startDateFormatted: string;
  endDateFormatted: string;
  freeShippingEligible: boolean;
}

function addBusinessDays(base: Date, days: number): Date {
  const result = new Date(base.getTime());
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const dow = result.getDay();
    if (dow !== 0) {
      added += 1;
    }
  }
  return result;
}

function formatDeliveryDate(date: Date, isMr: boolean): string {
  return date.toLocaleDateString(isMr ? 'mr-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function computePincodeEstimate(
  pincode: string,
  orderTotal: number,
  isMr: boolean
): DeliveryEstimate {
  const prefix3 = Number(pincode.slice(0, 3));
  const prefix2 = Number(pincode.slice(0, 2));

  let zoneLabelMr = 'भारतभर ट्रॅक्ड बुक-पोस्ट व कुरिअर';
  let zoneLabelEn = 'Pan-India Tracked Book-Post & Courier';
  let minDays = 4;
  let maxDays = 7;

  if (prefix3 === 431) {
    zoneLabelMr = 'नांदेड व मराठवाडा (थेट प्रकाशन केंद्रातून)';
    zoneLabelEn = 'Nanded & Marathwada (Direct from Press)';
    minDays = 1;
    maxDays = 2;
  } else if (prefix2 >= 40 && prefix2 <= 44) {
    zoneLabelMr = 'महाराष्ट्र राज्य (पुणे, मुंबई, नागपूर व इतर शहरे)';
    zoneLabelEn = 'Maharashtra (Mumbai, Pune, Nagpur & Districts)';
    minDays = 2;
    maxDays = 4;
  } else if (
    [110, 122, 201, 500, 560, 600, 700, 380, 302].includes(prefix3)
  ) {
    zoneLabelMr = 'प्रमुख महानगर वितरण केंद्र';
    zoneLabelEn = 'Major Metro Express Hub';
    minDays = 3;
    maxDays = 5;
  } else if (prefix2 >= 78 && prefix2 <= 79) {
    zoneLabelMr = 'ईशान्य भारत व दुर्गम भाग (इंडिया पोस्ट ट्रॅक्ड)';
    zoneLabelEn = 'North-East India (India Post Tracked)';
    minDays = 6;
    maxDays = 9;
  }

  const now = new Date();
  const start = addBusinessDays(now, minDays);
  const end = addBusinessDays(now, maxDays);

  return {
    pincode,
    zoneLabelMr,
    zoneLabelEn,
    minDays,
    maxDays,
    startDateFormatted: formatDeliveryDate(start, isMr),
    endDateFormatted: formatDeliveryDate(end, isMr),
    freeShippingEligible: orderTotal >= 600,
  };
}

export const PincodeDeliveryEstimator: React.FC<PincodeDeliveryEstimatorProps> = ({
  bookPrice,
  quantity = 1,
}) => {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';
  const [pincodeInput, setPincodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<DeliveryEstimate | null>(null);

  const orderTotal = bookPrice * quantity;

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pincodeInput.replace(/\D/g, '').trim();
    if (!/^[1-9][0-9]{5}$/.test(cleaned)) {
      setEstimate(null);
      setErrorMsg(
        isMr
          ? 'कृपया वैध ६-अंकी भारतीय पिनकोड टाका (उदा. 431605 किंवा 411001).'
          : 'Please enter a valid 6-digit Indian PIN code (e.g., 431605 or 411001).'
      );
      return;
    }
    setErrorMsg(null);
    setEstimate(computePincodeEstimate(cleaned, orderTotal, isMr));
  };

  return (
    <div
      data-testid="pincode-delivery-estimator"
      className="pt-4 border-t border-[#EAE3D5] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-[#181A20]">
          <Truck className="w-4 h-4 text-[#14285C]" />
          <span>
            {isMr ? 'पिनकोडनुसार वितरण तारीख तपासा' : 'Check Delivery by PIN Code'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#6E675B]">
          {orderTotal >= 600
            ? isMr
              ? 'मोफत वितरण लागू'
              : 'Free Shipping Eligible'
            : isMr
            ? '₹६००+ वर मोफत वितरण'
            : 'Free Shipping ₹600+'}
        </span>
      </div>

      <form onSubmit={handleCheck} className="flex items-stretch gap-2">
        <div className="relative flex-1">
          <MapPin className="w-4 h-4 text-[#7D3A2A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincodeInput}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setPincodeInput(digits);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={isMr ? '६-अंकी पिनकोड (उदा. 431605)' : 'Enter 6-digit PIN (e.g. 411001)'}
            aria-label={isMr ? 'पिनकोड' : 'Delivery PIN code'}
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-[4px] bg-[#FAF7F0] border border-[#DFD5C1] text-[13.5px] font-mono text-[#181A20] focus:border-[#14285C] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#FAF7F0] hover:bg-[#14285C] text-[#14285C] hover:text-white border border-[#14285C]/30 text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          {isMr ? 'तपासा' : 'Check'}
        </button>
      </form>

      {errorMsg && (
        <p className="flex items-center gap-1.5 text-[12px] text-[#B91C1C]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </p>
      )}

      {estimate && (
        <div className="rounded-[4px] bg-[#F7F3E8] border border-[#E2D8C4] p-3 space-y-1.5 text-[12.5px]">
          <div className="flex items-center gap-1.5 font-semibold text-[#14285C]">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {isMr
                ? `अंदाजित वितरण (${estimate.pincode}): ${estimate.startDateFormatted} – ${estimate.endDateFormatted}`
                : `Estimated delivery (${estimate.pincode}): ${estimate.startDateFormatted} – ${estimate.endDateFormatted}`}
            </span>
          </div>
          <p className="text-[#4F4A41] pl-5.5">
            {isMr ? estimate.zoneLabelMr : estimate.zoneLabelEn} ·{' '}
            {orderTotal >= 600
              ? isMr
                ? 'मोफत ट्रॅक्ड वितरण (₹०)'
                : 'Complimentary Tracked Shipping (₹0)'
              : isMr
              ? 'मानक बुक-पोस्ट वितरण शुल्क ₹४५ (₹६००+ वर मोफत)'
              : 'Standard Book-Post ₹45 (Free above ₹600)'}
          </p>
        </div>
      )}
    </div>
  );
};
