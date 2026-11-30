import { Locale } from '@prisma/client';

export type NotificationEventType =
  | 'RESERVATION_SUBMITTED'
  | 'RESERVATION_CONFIRMED'
  | 'PAYMENT_PROOF_SUBMITTED'
  | 'PAYMENT_APPROVED'
  | 'PAYMENT_REJECTED'
  | 'RESERVATION_CANCELLED'
  | 'RESERVATION_STATUS_CHANGED'
  | 'BOOKING_UPDATE';

export interface NotificationTemplateParams {
  bookingRef: string;
  hotelName?: string | null;
  accommodationAmount?: number | string | null;
  currency?: string | null;
  newStatus?: string | null;
  reason?: string | null;
  updateNote?: string | null;
}

export interface RenderedNotificationContent {
  title: string;
  message: string;
  smsBody: string;
}

type SupportedLocale = 'en' | 'am' | 'or';

function normalizeLocale(locale?: Locale | string | null): SupportedLocale {
  if (locale === 'am' || locale === 'or' || locale === 'en') {
    return locale;
  }
  return 'en';
}

function formatAmount(amount?: number | string | null, currency?: string | null): string {
  if (amount === undefined || amount === null) return '';
  const num = Number(amount);
  const curr = currency || 'ETB';
  if (!Number.isFinite(num)) return '';
  return `${num.toLocaleString('en-US')} ${curr}`;
}

export function renderNotificationTemplate(
  eventType: NotificationEventType,
  localeInput: Locale | string | null | undefined,
  params: NotificationTemplateParams
): RenderedNotificationContent {
  const locale = normalizeLocale(localeInput);
  const hotel = params.hotelName?.trim() || 'Hotel';
  const ref = params.bookingRef;
  const amountText = formatAmount(params.accommodationAmount, params.currency);

  const templates: Record<SupportedLocale, Record<NotificationEventType, RenderedNotificationContent>> = {
    en: {
      RESERVATION_SUBMITTED: {
        title: `Reservation Submitted (${ref})`,
        message: `Your reservation ${ref} at ${hotel} has been submitted.${amountText ? ` Accommodation payable to hotel: ${amountText}.` : ''} Please submit payment proof before the hold expires.`,
        smsBody: `Jimma Stay: Reservation ${ref} at ${hotel} submitted.${amountText ? ` Pay hotel ${amountText}.` : ''} Upload payment proof before hold expires.`,
      },
      RESERVATION_CONFIRMED: {
        title: `Reservation Confirmed (${ref})`,
        message: `Your reservation ${ref} at ${hotel} is now confirmed. We look forward to welcoming you.`,
        smsBody: `Jimma Stay: Your reservation ${ref} at ${hotel} is CONFIRMED.`,
      },
      PAYMENT_PROOF_SUBMITTED: {
        title: `Payment Proof Received (${ref})`,
        message: `Your payment proof for reservation ${ref} at ${hotel} has been received and is awaiting hotel verification.`,
        smsBody: `Jimma Stay: Payment proof for ${ref} at ${hotel} received. Awaiting hotel verification.`,
      },
      PAYMENT_APPROVED: {
        title: `Payment Approved & Booking Confirmed (${ref})`,
        message: `Your payment for reservation ${ref} at ${hotel} has been verified and your booking is confirmed.`,
        smsBody: `Jimma Stay: Payment APPROVED for ${ref} at ${hotel}. Your reservation is CONFIRMED.`,
      },
      PAYMENT_REJECTED: {
        title: `Payment Rejected (${ref})`,
        message: `Your payment proof for reservation ${ref} at ${hotel} was rejected.${params.reason ? ` Reason: ${params.reason}` : ''} Please contact the hotel for assistance.`,
        smsBody: `Jimma Stay: Payment for ${ref} at ${hotel} was REJECTED.${params.reason ? ` Reason: ${params.reason}` : ''}`,
      },
      RESERVATION_CANCELLED: {
        title: `Reservation Cancelled (${ref})`,
        message: `Your reservation ${ref} at ${hotel} has been cancelled.${params.reason ? ` Reason: ${params.reason}` : ''}`,
        smsBody: `Jimma Stay: Reservation ${ref} at ${hotel} has been CANCELLED.`,
      },
      RESERVATION_STATUS_CHANGED: {
        title: `Reservation Status Updated (${ref})`,
        message: `The status of your reservation ${ref} at ${hotel} has changed to ${params.newStatus || 'updated'}.`,
        smsBody: `Jimma Stay: Reservation ${ref} at ${hotel} status is now ${params.newStatus || 'updated'}.`,
      },
      BOOKING_UPDATE: {
        title: `Booking Update (${ref})`,
        message: params.updateNote?.trim() || `There is an update regarding your reservation ${ref} at ${hotel}.`,
        smsBody: `Jimma Stay: Update for ${ref} at ${hotel}: ${params.updateNote?.trim() || 'Please check your booking details.'}`,
      },
    },
    am: {
      RESERVATION_SUBMITTED: {
        title: `ማስያዣ ቀርቧል (${ref})`,
        message: `በ${hotel} ያደረጉት ማስያዣ ${ref} ቀርቧል።${amountText ? ` ለሆቴሉ የሚከፈል: ${amountText}።` : ''} እባክዎ ጊዜው ከማለቁ በፊት የክፍያ ደረሰኝ ያስገቡ።`,
        smsBody: `Jimma Stay: ማስያዣ ${ref} በ${hotel} ቀርቧል።${amountText ? ` ለሆቴሉ ${amountText} ይክፈሉ።` : ''} ጊዜው ከማለቁ በፊት ደረሰኝ ያስገቡ።`,
      },
      RESERVATION_CONFIRMED: {
        title: `ማስያዣ ተረጋግጧል (${ref})`,
        message: `በ${hotel} ያደረጉት ማስያዣ ${ref} ተረጋግጧል። እንኳን ደህና መጡ።`,
        smsBody: `Jimma Stay: በ${hotel} ያደረጉት ማስያዣ ${ref} ተረጋግጧል።`,
      },
      PAYMENT_PROOF_SUBMITTED: {
        title: `የክፍያ ደረሰኝ ደርሷል (${ref})`,
        message: `ለማስያዣ ${ref} (${hotel}) ያስገቡት የክፍያ ደረሰኝ ደርሷል፤ በሆቴሉ ማረጋገጫ በመጠባበቅ ላይ ነው።`,
        smsBody: `Jimma Stay: ለ${ref} (${hotel}) የክፍያ ደረሰኝ ደርሷል። የሆቴል ማረጋገጫ በመጠበቅ ላይ ነው።`,
      },
      PAYMENT_APPROVED: {
        title: `ክፍያ ጸድቋል እና ማስያዣ ተረጋግጧል (${ref})`,
        message: `ለማስያዣ ${ref} (${hotel}) የፈጸሙት ክፍያ ተረጋግጧል እና ማስያዣዎ ጸድቋል።`,
        smsBody: `Jimma Stay: ለ${ref} (${hotel}) ክፍያዎ ጸድቋል። ማስያዣዎ ተረጋግጧል።`,
      },
      PAYMENT_REJECTED: {
        title: `ክፍያ ውድቅ ተደርጓል (${ref})`,
        message: `ለማስያዣ ${ref} (${hotel}) የቀረበው የክፍያ ደረሰኝ ውድቅ ተደርጓል።${params.reason ? ` ምክንያት: ${params.reason}` : ''} እባክዎ ሆቴሉን ያነጋግሩ።`,
        smsBody: `Jimma Stay: ለ${ref} (${hotel}) የቀረበው ክፍያ ውድቅ ተደርጓል።${params.reason ? ` ምክንያት: ${params.reason}` : ''}`,
      },
      RESERVATION_CANCELLED: {
        title: `ማስያዣ ተሰርዟል (${ref})`,
        message: `በ${hotel} የነበረው ማስያዣ ${ref} ተሰርዟል።${params.reason ? ` ምክንያት: ${params.reason}` : ''}`,
        smsBody: `Jimma Stay: ማስያዣ ${ref} (${hotel}) ተሰርዟል።`,
      },
      RESERVATION_STATUS_CHANGED: {
        title: `የማስያዣ ሁኔታ ተቀይሯል (${ref})`,
        message: `በ${hotel} የነበረው የማስያዣ ${ref} ሁኔታ ወደ ${params.newStatus || 'አዲስ ሁኔታ'} ተቀይሯል።`,
        smsBody: `Jimma Stay: የማስያዣ ${ref} (${hotel}) ሁኔታ ወደ ${params.newStatus || 'ተቀይሯል'} ተቀይሯል።`,
      },
      BOOKING_UPDATE: {
        title: `የማስያዣ መረጃ (${ref})`,
        message: params.updateNote?.trim() || `ስለ ማስያዣ ${ref} (${hotel}) አዲስ መረጃ አለ።`,
        smsBody: `Jimma Stay: ስለ ${ref} (${hotel}): ${params.updateNote?.trim() || 'እባክዎ የማስያዣ ዝርዝርዎን ይመልከቱ።'}`,
      },
    },
    or: {
      RESERVATION_SUBMITTED: {
        title: `Qabsiisni Ergameera (${ref})`,
        message: `Qabsiisni keessan ${ref} hoteela ${hotel} keessatti ergameera.${amountText ? ` Kaffaltiin hoteelaaf: ${amountText}.` : ''} Maaloo yeroon osoo hin xumuramin nagahee kaffaltii ergaa.`,
        smsBody: `Jimma Stay: Qabsiisni ${ref} (${hotel}) ergameera.${amountText ? ` Hoteelaaf ${amountText} kaffalaa.` : ''} Yeroon osoo hin darbin nagahee ergaa.`,
      },
      RESERVATION_CONFIRMED: {
        title: `Qabsiisni Mirkaneeffameera (${ref})`,
        message: `Qabsiisni keessan ${ref} hoteela ${hotel} keessatti mirkaneeffameera. Baga nagaan dhuftan.`,
        smsBody: `Jimma Stay: Qabsiisni keessan ${ref} (${hotel}) MIRKANEEFFAMEERA.`,
      },
      PAYMENT_PROOF_SUBMITTED: {
        title: `Nagaheen Kaffaltii Fudhatameera (${ref})`,
        message: `Nagaheen kaffaltii qabsiisa ${ref} (${hotel}) fudhatameera; mirkaneessa hoteelaa eegaa jira.`,
        smsBody: `Jimma Stay: Nagaheen kaffaltii ${ref} (${hotel}) fudhatameera. Mirkaneessa hoteelaa eegaa jira.`,
      },
      PAYMENT_APPROVED: {
        title: `Kaffaltiin Fudhatamee Qabsiisni Mirkaneeffameera (${ref})`,
        message: `Kaffaltiin qabsiisa ${ref} (${hotel}) mirkaneeffameera, qabsiisni keessanis ragga'eera.`,
        smsBody: `Jimma Stay: Kaffaltiin ${ref} (${hotel}) FUDHATAMEERA. Qabsiisni keessan mirkaneeffameera.`,
      },
      PAYMENT_REJECTED: {
        title: `Kaffaltiin Kufaa Ta'eera (${ref})`,
        message: `Nagaheen kaffaltii qabsiisa ${ref} (${hotel}) kufaa ta'eera.${params.reason ? ` Sababa: ${params.reason}` : ''} Maaloo hoteela qunnamaa.`,
        smsBody: `Jimma Stay: Kaffaltiin ${ref} (${hotel}) KUFAA TA'EERA.${params.reason ? ` Sababa: ${params.reason}` : ''}`,
      },
      RESERVATION_CANCELLED: {
        title: `Qabsiisni Haqameera (${ref})`,
        message: `Qabsiisni keessan ${ref} (${hotel}) haqameera.${params.reason ? ` Sababa: ${params.reason}` : ''}`,
        smsBody: `Jimma Stay: Qabsiisni ${ref} (${hotel}) HAQAMEERA.`,
      },
      RESERVATION_STATUS_CHANGED: {
        title: `Haalli Qabsiisaa Jijjiirameera (${ref})`,
        message: `Haalli qabsiisa keessan ${ref} (${hotel}) gara ${params.newStatus || 'haaraa'}tti jijjiirameera.`,
        smsBody: `Jimma Stay: Haalli qabsiisa ${ref} (${hotel}) gara ${params.newStatus || 'haaraa'}tti jijjiirameera.`,
      },
      BOOKING_UPDATE: {
        title: `Odeeffannoo Qabsiisaa (${ref})`,
        message: params.updateNote?.trim() || `Odeeffannoon haaraan waa'ee qabsiisa ${ref} (${hotel}) jira.`,
        smsBody: `Jimma Stay: Odeeffannoo ${ref} (${hotel}): ${params.updateNote?.trim() || 'Bal’ina qabsiisaa keessanii ilaalaa.'}`,
      },
    },
  };

  return templates[locale][eventType] ?? templates.en[eventType];
}
