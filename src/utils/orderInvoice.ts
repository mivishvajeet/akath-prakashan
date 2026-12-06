import { OrderRecord } from '../types/publishing';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a clean, XSS-safe, print-ready HTML invoice for an Akath Prakashan order
 * and triggers a local file download (zero window.open, 100% sandbox/iframe safe).
 */
export function buildOrderInvoiceHtml(
  order: OrderRecord,
  lang: 'mr' | 'en'
): string {
  const isMr = lang === 'mr';
  const orderDate = new Date(order.createdAt).toLocaleDateString(
    isMr ? 'mr-IN' : 'en-IN',
    {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }
  );

  const paymentLabel =
    order.paymentStatus === 'verified'
      ? isMr
        ? 'सत्यापित (UPI / Cashfree)'
        : 'Verified (UPI / Cashfree)'
      : order.paymentMethod === 'institutional_invoice'
      ? isMr
        ? 'संस्थात्मक बीजक (Institutional Invoice)'
        : 'Institutional Invoice'
      : isMr
      ? 'पडताळणी प्रलंबित'
      : 'Verification Pending';

  const rowsHtml = order.items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;font-family:monospace;">${idx + 1}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;">
          <strong>${escapeHtml(item.title)}</strong><br/>
          <span style="color:#5c574e;font-size:12px;">${escapeHtml(item.authorName)} · ${escapeHtml(item.format)}</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;text-align:center;font-family:monospace;">4901</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;text-align:center;font-family:monospace;">${escapeHtml(item.approvedQuantity)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;text-align:right;font-family:monospace;">₹${escapeHtml(item.unitPrice)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5dec9;text-align:right;font-family:monospace;font-weight:700;">₹${escapeHtml(item.lineTotal)}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="${isMr ? 'mr' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(order.orderNumber)} — Akath Prakashan</title>
  <style>
    body { font-family: Georgia, "Noto Serif Devanagari", serif; background:#faf7f0; color:#181a20; margin:0; padding:24px; }
    .sheet { max-width:780px; margin:0 auto; background:#ffffff; border:1px solid #d7cbb5; padding:32px; }
    .header { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #14285c; padding-bottom:18px; margin-bottom:22px; gap:16px; }
    .brand { font-size:24px; font-weight:700; color:#14285c; margin:0; }
    .meta { font-family: monospace; font-size:12px; color:#4f4a41; line-height:1.65; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:22px; font-size:13px; line-height:1.6; }
    .box { background:#faf7f0; border:1px solid #e5dec9; padding:14px; }
    table { width:100%; border-collapse:collapse; font-size:13.5px; margin-bottom:20px; }
    th { text-align:left; background:#14285c; color:#ffffff; padding:10px 8px; font-size:12px; letter-spacing:0.06em; text-transform:uppercase; font-family:sans-serif; }
    .totals { max-width:300px; margin-left:auto; font-size:14px; }
    .totals-row { display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid #ece5d4; }
    .grand { font-size:18px; font-weight:700; color:#14285c; border-bottom:2px solid #14285c; padding-top:10px; }
    .note { margin-top:24px; padding-top:14px; border-top:1px solid #e5dec9; font-size:12px; color:#5c574e; line-height:1.6; }
    @media print { body { background:#ffffff; padding:0; } .sheet { border:none; padding:12px; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="brand">${isMr ? 'अकथ प्रकाशन' : 'Akath Prakashan'}</h1>
        <div class="meta">
          ${isMr ? 'स्वतंत्र मराठी साहित्य प्रकाशन संस्था, नांदेड (महाराष्ट्र)' : 'Independent Marathi Literary Publishing House, Nanded, Maharashtra'}<br/>
          Email: akathpublication@gmail.com · Tel: +91-92702-82932
        </div>
      </div>
      <div class="meta" style="text-align:right;">
        <strong style="color:#14285c;font-size:14px;">${isMr ? 'कर-मुक्त ग्रंथ बीजक (BOOK INVOICE)' : 'BOOK ORDER INVOICE'}</strong><br/>
        Invoice No: <strong>${escapeHtml(order.orderNumber)}</strong><br/>
        Date: ${escapeHtml(orderDate)}<br/>
        HSN Code: 4901 (Printed Books — 0% GST)
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <strong style="color:#14285c;">${isMr ? 'वाचक / वितरण पत्ता (Bill & Ship To)' : 'Reader / Shipping Address'}</strong><br/>
        ${escapeHtml(order.customer.fullName)}<br/>
        ${escapeHtml(order.customer.addressLine1)}${order.customer.addressLine2 ? `, ${escapeHtml(order.customer.addressLine2)}` : ''}<br/>
        ${escapeHtml(order.customer.city)}, ${escapeHtml(order.customer.district)} — ${escapeHtml(order.customer.postalCode)}<br/>
        ${escapeHtml(order.customer.state)}<br/>
        ${escapeHtml(order.customer.email)} · ${escapeHtml(order.customer.phone)}
      </div>
      <div class="box">
        <strong style="color:#14285c;">${isMr ? 'पेमेंट व वितरण तपशील' : 'Payment & Dispatch Details'}</strong><br/>
        ${isMr ? 'पेमेंट स्थिती:' : 'Payment Status:'} <strong>${escapeHtml(paymentLabel)}</strong><br/>
        ${order.paymentReference ? `${isMr ? 'UTR / संदर्भ:' : 'Payment Ref:'} <code>${escapeHtml(order.paymentReference)}</code><br/>` : ''}
        ${order.fulfilment?.courierPartner ? `${isMr ? 'कुरिअर:' : 'Courier:'} ${escapeHtml(order.fulfilment.courierPartner)}<br/>` : ''}
        ${order.fulfilment?.trackingNumber ? `${isMr ? 'ट्रॅकिंग क्र.:' : 'Tracking ID:'} <code>${escapeHtml(order.fulfilment.trackingNumber)}</code>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>${isMr ? 'ग्रंथ तपशील' : 'Book Edition'}</th>
          <th style="text-align:center;">HSN</th>
          <th style="text-align:center;">${isMr ? 'प्रती' : 'Qty'}</th>
          <th style="text-align:right;">${isMr ? 'दर' : 'Rate'}</th>
          <th style="text-align:right;">${isMr ? 'रक्कम' : 'Amount'}</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row">
        <span>${isMr ? 'ग्रंथ उपएकूण' : 'Books Subtotal'}</span>
        <span>₹${escapeHtml(order.subtotal)}</span>
      </div>
      <div class="totals-row">
        <span>${isMr ? 'बुक-पोस्ट / वितरण शुल्क' : 'Shipping & Packing'}</span>
        <span>${order.shippingCost === 0 ? (isMr ? 'मोफत (₹०)' : 'FREE (₹0)') : `₹${escapeHtml(order.shippingCost)}`}</span>
      </div>
      <div class="totals-row">
        <span>${isMr ? 'GST (मुद्रित पुस्तके — HSN 4901)' : 'GST (Printed Books — HSN 4901)'}</span>
        <span>₹0 (0%)</span>
      </div>
      <div class="totals-row grand">
        <span>${isMr ? 'एकूण देय रक्कम' : 'Grand Total'}</span>
        <span>₹${escapeHtml(order.grandTotal)}</span>
      </div>
    </div>

    <div class="note">
      ${
        isMr
          ? 'मुद्रित पुस्तके (HSN 4901) भारतीय GST कायद्यानुसार ०% करपात्र आहेत. ही संगणकीकृत अधिकृत पावती आहे; स्वाक्षरीची आवश्यकता नाही.'
          : 'Printed books (HSN 4901) are exempt from GST (0%) under Indian GST regulations. This is a computer-generated official receipt from Akath Prakashan.'
      }
    </div>
  </div>
</body>
</html>`;
}

export function downloadOrderInvoiceHtml(
  order: OrderRecord,
  lang: 'mr' | 'en'
): void {
  const html = buildOrderInvoiceHtml(order, lang);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Akath-Invoice-${order.orderNumber.replace(/[^A-Za-z0-9_-]/g, '')}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
