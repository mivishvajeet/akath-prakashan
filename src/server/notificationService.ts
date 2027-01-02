import crypto from 'node:crypto';
import { getAdminFirestore } from './firestoreAdmin';
import { FirestoreNotificationsRepository } from './firestoreCommerce';

async function syncNotificationToFirestore(record: NotificationOutboxRecord): Promise<void> {
  const db = getAdminFirestore();
  if (!db) return;
  const repo = new FirestoreNotificationsRepository(db);
  await repo.saveNotification(record);
}

export type NotificationEventType =
  | 'order_created'
  | 'payment_success'
  | 'order_shipped'
  | 'order_delivered'
  | 'manuscript_received'
  | 'manuscript_status_updated'
  | 'author_application_decided';

export type NotificationChannel = 'email' | 'whatsapp';
export type NotificationStatus = 'queued' | 'sent' | 'failed';

export interface NotificationOutboxRecord {
  id: string;
  userId?: string;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  recipientMasked: string;
  recipientEmail?: string;
  recipientPhone?: string;
  subject?: string;
  status: NotificationStatus;
  retryCount: number;
  failureReason?: string;
  payloadSummary: string;
  whatsappFallbackUrl?: string;
  createdAt: string;
  deliveredAt?: string;
}

export const notificationsOutboxStore: NotificationOutboxRecord[] = [];

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 4) return '******';
  return `${digits.slice(0, 2)}******${digits.slice(-2)}`;
}

function buildBilingualMessage(
  eventType: NotificationEventType,
  data: Record<string, string | number | undefined>
): { subject: string; bodyText: string; summary: string } {
  switch (eventType) {
    case 'order_created': {
      const num = data.orderNumber || '';
      const total = data.grandTotal || 0;
      return {
        subject: `अकथ प्रकाशन — ऑर्डर ${num} नोंदवला गेला | Order ${num} Created`,
        bodyText: `नमस्कार ${data.name || 'वाचक'}, तुमचा ऑर्डर ${num} (₹${total}) अकथ प्रकाशन येथे नोंदवला गेला आहे.\nHello ${data.name || 'Reader'}, your order ${num} (₹${total}) has been created at Akath Prakashan.`,
        summary: `Order ${num} created (₹${total})`,
      };
    }
    case 'payment_success': {
      const num = data.orderNumber || '';
      const total = data.grandTotal || 0;
      return {
        subject: `अकथ प्रकाशन — UPI पेमेंट यशस्वी (${num}) | Payment Confirmed`,
        bodyText: `नमस्कार ${data.name || 'वाचक'}, ऑर्डर ${num} साठी ₹${total} चे UPI पेमेंट यशस्वीरित्या सत्यापित झाले आहे. लवकरच पुस्तके पाठवली जातील.\nHello ${data.name || 'Reader'}, your UPI payment of ₹${total} for order ${num} is confirmed.`,
        summary: `Cashfree UPI payment confirmed for ${num} (₹${total})`,
      };
    }
    case 'order_shipped': {
      const num = data.orderNumber || '';
      const courier = data.courierPartner || 'India Post';
      const tracking = data.trackingNumber || 'Pending';
      return {
        subject: `अकथ प्रकाशन — ऑर्डर ${num} पाठवला गेला | Order Shipped`,
        bodyText: `तुमचा ऑर्डर ${num} ${courier} द्वारे रवाना झाला आहे. ट्रॅकिंग क्रमांक: ${tracking}.\nYour order ${num} has been shipped via ${courier}. Tracking ID: ${tracking}.`,
        summary: `Order ${num} shipped via ${courier} (${tracking})`,
      };
    }
    case 'order_delivered': {
      const num = data.orderNumber || '';
      return {
        subject: `अकथ प्रकाशन — ऑर्डर ${num} पोहोचला | Order Delivered`,
        bodyText: `तुमचा ऑर्डर ${num} यशस्वीरित्या पोहोचला आहे. वाचनाचा आनंद घ्या आणि पुस्तक अभिप्राय नक्की नोंदवा!\nYour order ${num} has been delivered. Happy reading from Akath Prakashan!`,
        summary: `Order ${num} delivered`,
      };
    }
    case 'manuscript_received': {
      const ref = data.referenceCode || '';
      return {
        subject: `अकथ प्रकाशन — हस्तलिखित ${ref} प्राप्त झाले | Manuscript Received`,
        bodyText: `नमस्कार ${data.name || 'लेखक'}, तुमचे हस्तलिखित "${data.title || ''}" संदर्भ क्रमांक ${ref} सह संपादकीय विभागाकडे प्राप्त झाले आहे.\nHello ${data.name || 'Author'}, your manuscript "${data.title || ''}" has been received under reference ${ref}.`,
        summary: `Manuscript ${ref} received (${data.title || ''})`,
      };
    }
    case 'manuscript_status_updated': {
      const ref = data.referenceCode || '';
      const st = data.status || 'editorial_review';
      return {
        subject: `अकथ प्रकाशन — हस्तलिखित ${ref} स्थिती अद्यतन | Manuscript Update`,
        bodyText: `तुमच्या हस्तलिखित ${ref} ची स्थिती आता "${st}" अशी अद्ययावत झाली आहे.\nYour manuscript ${ref} status is now: ${st}.`,
        summary: `Manuscript ${ref} updated to ${st}`,
      };
    }
    case 'author_application_decided': {
      const decision = data.status || 'approved';
      return {
        subject: `अकथ प्रकाशन — लेखक अर्ज निर्णय (${decision}) | Author Application Update`,
        bodyText: `नमस्कार ${data.name || 'लेखक'}, तुमच्या अकथ प्रकाशन लेखक अर्जावर निर्णय नोंदवला गेला आहे: ${decision}.\nHello ${data.name || 'Author'}, your Akath Prakashan author application decision is: ${decision}.`,
        summary: `Author application ${decision} for ${data.name || 'Applicant'}`,
      };
    }
  }
}

async function sendViaResend(to: string, subject: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY not configured' };
  const from = (process.env.EMAIL_FROM || 'Akath Prakashan <no-reply@akathpublication.in>').trim();
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      return { ok: false, error: `Resend HTTP ${res.status}: ${errBody.slice(0, 180)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Email network error' };
  }
}

export async function sendTransactionalAuthEmail(input: {
  to: string;
  purpose: 'email_verification' | 'password_reset';
  token: string;
  name?: string;
  appBaseUrl?: string;
}): Promise<{ delivered: boolean; channel: 'resend' | 'outbox'; error?: string }> {
  const baseUrl = (
    input.appBaseUrl ||
    process.env.APP_BASE_URL ||
    (process.env.VERCEL ? 'https://akath-prakashan-one.vercel.app' : 'http://localhost:3000')
  )
    .trim()
    .replace(/\/+$/, '');

  const isReset = input.purpose === 'password_reset';
  const actionUrl = `${baseUrl}/${isReset ? 'reset-password' : 'verify-email'}?token=${encodeURIComponent(
    input.token
  )}`;
  const recipientName = (input.name || '').trim() || 'वाचक / Reader';

  const subject = isReset
    ? 'अकथ प्रकाशन — पासवर्ड रीसेट लिंक | Password Reset'
    : 'अकथ प्रकाशन — ईमेल पडताळणी | Verify Your Email';

  const bodyText = isReset
    ? `नमस्कार ${recipientName},\n\nपासवर्ड बदलण्यासाठी खालील लिंक उघडा किंवा एकदाच वापरता येणारे टोकन प्रविष्ट करा (३० मिनिटांसाठी वैध):\n${actionUrl}\n\nटोकन: ${input.token}\n\nजर तुम्ही ही विनंती केली नसेल, तर कृपया हा ईमेल दुर्लक्षित करा.\n\n—\nHello ${recipientName},\nOpen the link below or paste the single-use token to reset your Akath Prakashan password (valid for 30 minutes):\n${actionUrl}\n\nToken: ${input.token}\n\nIf you did not request this, you can safely ignore this email.`
    : `नमस्कार ${recipientName},\n\nअकथ प्रकाशन खात्याची ईमेल पडताळणी पूर्ण करण्यासाठी खालील लिंक उघडा किंवा टोकन प्रविष्ट करा (२४ तासांसाठी वैध):\n${actionUrl}\n\nटोकन: ${input.token}\n\n—\nHello ${recipientName},\nPlease verify your Akath Prakashan account email using the link below or the single-use token (valid for 24 hours):\n${actionUrl}\n\nToken: ${input.token}`;

  const emailProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const hasResend = Boolean((process.env.RESEND_API_KEY || '').trim());
  const shouldUseResend =
    emailProvider === 'resend' || (emailProvider !== 'smtp' && emailProvider !== 'outbox' && hasResend);

  if (shouldUseResend && hasResend) {
    const result = await sendViaResend(input.to, subject, bodyText);
    return {
      delivered: result.ok,
      channel: 'resend',
      ...(result.ok ? {} : { error: result.error }),
    };
  }

  return {
    delivered: false,
    channel: 'outbox',
    error: 'RESEND_API_KEY not configured (email recorded in outbox fallback).',
  };
}

async function sendViaWhatsAppCloudApi(phone10: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
  if (!phoneNumberId || !accessToken) {
    return { ok: false, error: 'WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN not configured' };
  }
  const normalizedPhone = `91${phone10.replace(/\D/g, '').slice(-10)}`;
  try {
    const res = await fetch(
      `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      }
    );
    if (!res.ok) {
      const errBody = await res.text();
      return { ok: false, error: `WhatsApp HTTP ${res.status}: ${errBody.slice(0, 180)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'WhatsApp network error' };
  }
}

export async function dispatchBilingualNotifications(input: {
  eventType: NotificationEventType;
  userId?: string;
  email?: string;
  phone?: string;
  templateData: Record<string, string | number | undefined>;
}): Promise<NotificationOutboxRecord[]> {
  const created: NotificationOutboxRecord[] = [];
  const { subject, bodyText, summary } = buildBilingualMessage(
    input.eventType,
    input.templateData
  );
  const nowIso = new Date().toISOString();

  // 1. Email Channel
  if (input.email && input.email.includes('@')) {
    const emailRec: NotificationOutboxRecord = {
      id: `notif-${crypto.randomBytes(5).toString('hex')}`,
      userId: input.userId,
      eventType: input.eventType,
      channel: 'email',
      recipientMasked: maskEmail(input.email),
      recipientEmail: input.email,
      subject,
      status: 'queued',
      retryCount: 0,
      payloadSummary: summary,
      createdAt: nowIso,
    };
    const emailProvider = (process.env.EMAIL_PROVIDER || 'outbox').toLowerCase();
    if (emailProvider === 'resend' && process.env.RESEND_API_KEY) {
      const res = await sendViaResend(input.email, subject, bodyText);
      if (res.ok) {
        emailRec.status = 'sent';
        emailRec.deliveredAt = new Date().toISOString();
      } else {
        emailRec.status = 'failed';
        emailRec.failureReason = res.error;
      }
    } else {
      emailRec.status = 'queued';
      emailRec.failureReason = 'Email provider credentials not configured — queued in Admin Outbox.';
    }
    notificationsOutboxStore.unshift(emailRec);
    await syncNotificationToFirestore(emailRec);
    created.push(emailRec);
  }

  // 2. WhatsApp Channel (with 1-Click Administrative WhatsApp Fallback Link)
  const cleanPhone = (input.phone || '').replace(/\D/g, '').slice(-10);
  if (/^[6-9][0-9]{9}$/.test(cleanPhone)) {
    const waFallbackUrl = `https://api.whatsapp.com/send/?phone=91${cleanPhone}&text=${encodeURIComponent(bodyText)}&type=phone_number&app_absent=0`;
    const waRec: NotificationOutboxRecord = {
      id: `notif-${crypto.randomBytes(5).toString('hex')}`,
      userId: input.userId,
      eventType: input.eventType,
      channel: 'whatsapp',
      recipientMasked: maskPhone(cleanPhone),
      recipientPhone: cleanPhone,
      status: 'queued',
      retryCount: 0,
      payloadSummary: summary,
      whatsappFallbackUrl: waFallbackUrl,
      createdAt: nowIso,
    };
    if (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
      const res = await sendViaWhatsAppCloudApi(cleanPhone, bodyText);
      if (res.ok) {
        waRec.status = 'sent';
        waRec.deliveredAt = new Date().toISOString();
      } else {
        waRec.status = 'failed';
        waRec.failureReason = res.error;
      }
    } else {
      waRec.status = 'queued';
      waRec.failureReason = 'WhatsApp Cloud API not configured — use 1-click fallback link.';
    }
    notificationsOutboxStore.unshift(waRec);
    await syncNotificationToFirestore(waRec);
    created.push(waRec);
  }

  return created;
}

export async function retryNotificationById(
  notificationId: string
): Promise<NotificationOutboxRecord | null> {
  const rec = notificationsOutboxStore.find((n) => n.id === notificationId);
  if (!rec) return null;
  rec.retryCount += 1;

  if (rec.channel === 'email' && rec.recipientEmail) {
    if (process.env.RESEND_API_KEY) {
      const res = await sendViaResend(
        rec.recipientEmail,
        rec.subject || 'Akath Prakashan Notification',
        rec.payloadSummary
      );
      if (res.ok) {
        rec.status = 'sent';
        rec.deliveredAt = new Date().toISOString();
        rec.failureReason = undefined;
      } else {
        rec.status = 'failed';
        rec.failureReason = res.error;
      }
    } else {
      rec.status = 'queued';
      rec.failureReason = 'Awaiting RESEND_API_KEY / SMTP configuration.';
    }
  } else if (rec.channel === 'whatsapp' && rec.recipientPhone) {
    if (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
      const res = await sendViaWhatsAppCloudApi(rec.recipientPhone, rec.payloadSummary);
      if (res.ok) {
        rec.status = 'sent';
        rec.deliveredAt = new Date().toISOString();
        rec.failureReason = undefined;
      } else {
        rec.status = 'failed';
        rec.failureReason = res.error;
      }
    } else {
      rec.status = 'queued';
      rec.failureReason = 'Awaiting Meta WhatsApp Cloud API credentials — use fallback link.';
    }
  }
  await syncNotificationToFirestore(rec);
  return rec;
}

export function exportNotificationsDurableState(): NotificationOutboxRecord[] {
  return notificationsOutboxStore.slice(0, 1000);
}

export function hydrateNotificationsDurableState(
  records?: NotificationOutboxRecord[]
): void {
  if (!Array.isArray(records)) return;
  for (const r of records) {
    if (r && typeof r.id === 'string' && !notificationsOutboxStore.some((x) => x.id === r.id)) {
      notificationsOutboxStore.push(r);
    }
  }
}
