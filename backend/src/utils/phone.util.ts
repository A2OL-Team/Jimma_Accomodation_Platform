/**
 * Ethiopian Phone Number Normalization & Masking Utilities
 *
 * Supports Ethiopian mobile numbers in international (+251 / 251)
 * and local (09 / 07 / 9 / 7) formats, normalizing to E.164 (+2519XXXXXXXX or +2517XXXXXXXX).
 */

const ETHIOPIAN_E164_REGEX = /^\+251[79]\d{8}$/;

/**
 * Normalizes a raw phone string to Ethiopian E.164 format (+2519XXXXXXXX or +2517XXXXXXXX).
 * Returns null if the input is missing or not a valid Ethiopian mobile number.
 */
export function normalizeEthiopianPhone(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }

  // Strip spaces, dashes, parentheses, and dots
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) {
    return null;
  }

  let normalized: string;

  if (cleaned.startsWith('+251')) {
    normalized = cleaned;
  } else if (cleaned.startsWith('00251')) {
    normalized = `+${cleaned.slice(2)}`;
  } else if (cleaned.startsWith('251')) {
    normalized = `+${cleaned}`;
  } else if (cleaned.startsWith('0') && cleaned.length === 10) {
    normalized = `+251${cleaned.slice(1)}`;
  } else if ((cleaned.startsWith('9') || cleaned.startsWith('7')) && cleaned.length === 9) {
    normalized = `+251${cleaned}`;
  } else {
    return null;
  }

  return ETHIOPIAN_E164_REGEX.test(normalized) ? normalized : null;
}

/**
 * Masks a phone number for safe logging and non-sensitive API status responses.
 * Example: "+251911223344" -> "+251****3344"
 */
export function maskPhoneNumber(phone?: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '****';
  const prefix = trimmed.startsWith('+251') ? '+251' : '';
  const tail = trimmed.slice(-4);
  return `${prefix}****${tail}`;
}
