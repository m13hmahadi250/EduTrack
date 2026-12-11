export interface NormalizedBdPhoneResult {
  valid: boolean;
  /** Canonical 11-digit local BD format, e.g. "01712345678" */
  local11: string;
  /** Canonical E.164 BD format, e.g. "+8801712345678" */
  e164: string;
  /** Canonical Firestore document ID for /phone_registry/{key}, e.g. "8801712345678" */
  registryKey: string;
  /** Legacy / format variants to query against existing user records */
  queryVariants: string[];
  error?: string;
}

export const PHONE_CONFLICT_ERROR_MESSAGE =
  'This phone number is already registered with another EduTrack account. Please use a different mobile number or contact support for account recovery.';

const BANGLA_DIGITS_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function replaceBanglaDigits(input: string): string {
  return String(input || '').replace(/[০-৯]/g, (ch) => BANGLA_DIGITS_MAP[ch] ?? ch);
}

/**
 * Normalizes Bangladeshi mobile numbers across formats:
 * - "01712345678"
 * - "+8801712345678"
 * - "8801712345678"
 * - "008801712345678"
 * - "+880 1712-345678"
 */
export function normalizeBdPhoneDetails(raw: string | undefined | null): NormalizedBdPhoneResult {
  const input = replaceBanglaDigits(String(raw || '').trim());
  if (!input) {
    return {
      valid: false,
      local11: '',
      e164: '',
      registryKey: '',
      queryVariants: [],
      error: 'Mobile number is required.',
    };
  }

  let cleaned = input.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('00880')) {
    cleaned = '0' + cleaned.slice(5);
  } else if (cleaned.startsWith('+880')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (cleaned.startsWith('880') && cleaned.length === 13) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('+88') && cleaned.length === 14 && cleaned[3] === '0') {
    cleaned = cleaned.slice(3);
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!/^01[3-9]\d{8}$/.test(digits)) {
    return {
      valid: false,
      local11: digits,
      e164: '',
      registryKey: '',
      queryVariants: digits ? [digits] : [],
      error: 'Please enter a valid 11-digit Bangladeshi mobile number (e.g. 017XXXXXXXX or +88017XXXXXXXX).',
    };
  }

  const registryKey = `88${digits}`; // 8801XXXXXXXXX (13 digits, safe doc ID)
  const e164 = `+${registryKey}`; // +8801XXXXXXXXX

  return {
    valid: true,
    local11: digits,
    e164,
    registryKey,
    queryVariants: [digits, e164, registryKey],
  };
}

export function normalizeBdPhone(raw: string | undefined | null): string {
  const details = normalizeBdPhoneDetails(raw);
  return details.local11;
}

export function isValidBdPhone(raw: string | undefined | null): boolean {
  return normalizeBdPhoneDetails(raw).valid;
}

export function getBdPhoneRegistryKey(raw: string | undefined | null): string {
  const details = normalizeBdPhoneDetails(raw);
  return details.valid ? details.registryKey : '';
}
