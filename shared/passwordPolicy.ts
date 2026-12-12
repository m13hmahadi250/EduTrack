export const MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;

export type PasswordStrengthTier =
  | 'empty'
  | 'too_short'
  | 'too_long'
  | 'compromised'
  | 'weak'
  | 'fair'
  | 'strong'
  | 'very_strong';

export interface PasswordUserContext {
  email?: string;
  name?: string;
  phone?: string;
}

export interface PasswordEvaluationResult {
  valid: boolean;
  code?:
    | 'PASSWORD_REQUIRED'
    | 'PASSWORD_TOO_SHORT'
    | 'PASSWORD_TOO_LONG'
    | 'PASSWORD_COMMON_OR_WEAK';
  error?: string;
  score: number; // 0 to 4
  percentage: number; // 0 to 100
  tier: PasswordStrengthTier;
  label: string;
  labelBn: string;
  isPassphrase: boolean;
  checks: {
    lengthInRange: boolean;
    minLength: boolean;
    maxLength: boolean;
    hasLower: boolean;
    hasUpper: boolean;
    hasDigit: boolean;
    hasSpecial: boolean;
    notCommonOrPredictable: boolean;
  };
}

/**
 * Curated list of common, predictable, and compromised passwords (including 15+ char stems)
 * explicitly rejected on both frontend and backend.
 */
const COMPROMISED_EXACT_SET = new Set<string>([
  'abcd1234',
  '1234abcd',
  'abc12345',
  'abcd12345',
  '12345678',
  '123456789',
  '1234567890',
  '123456789012345',
  '012345678901234',
  '01234567',
  '012345678',
  '0123456789',
  '87654321',
  '987654321',
  '00000000',
  '11111111',
  '22222222',
  '33333333',
  '44444444',
  '55555555',
  '66666666',
  '77777777',
  '88888888',
  '99999999',
  'aaaaaaaa',
  'abcdefgh',
  'abcdefg1',
  'abcdefgh1',
  'abcdefghijklmno',
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'password1234567',
  'password12345678',
  'password@1',
  'password@123',
  'password@123456',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'p@ssword1',
  'p@ssword123',
  'qwerty12',
  'qwerty123',
  'qwerty1234',
  'qwertyui',
  'qwertyuiop',
  'qwertyuiop12345',
  'asdfghjk',
  'asdfghjkl',
  'asdfghjkl123456',
  'asdf1234',
  'zxcvbnm1',
  'zxcvbnm123',
  '1q2w3e4r',
  '1q2w3e4r5t',
  '1q2w3e4r5t6y7u8i',
  '1qaz2wsx',
  'zaq12wsx',
  'qazwsxedc',
  'letmein1',
  'letmein123',
  'letmein12345678',
  'welcome1',
  'welcome12',
  'welcome123',
  'welcome12345678',
  'iloveyou',
  'iloveyou1',
  'iloveyou123',
  'iloveyou1234567',
  'sunshine',
  'sunshine1',
  'princess',
  'monkey12',
  'monkey123',
  'dragon12',
  'dragon123',
  'baseball',
  'football',
  'cricket1',
  'cricket123',
  'superman',
  'batman12',
  'master12',
  'trustno1',
  'shadow12',
  'computer',
  'internet',
  'admin123',
  'admin1234',
  'admin@123',
  'administrator',
  'administrator123',
  'root1234',
  'user1234',
  'test1234',
  'guest123',
  'bangladesh',
  'bangladesh1',
  'bangladesh123',
  'bangladesh12345',
  'bangladesh123456',
  'bangladesh@1234',
  'dhaka123',
  'dhaka1234',
  'dhaka@123',
  'dhaka1234567890',
  'edutrack',
  'edutrack1',
  'edutrack123',
  'edutrackbd',
  'edutrackbd12345',
  'edutrack@123456',
  'student123',
  'tutor123',
  'teacher123',
  'guardian123',
  'allahuakbar',
  'bismillah',
  'bismillah1',
  'bismillah123',
  'inshallah',
]);

const COMPROMISED_ROOT_WORDS = [
  'password',
  'passw0rd',
  'qwerty',
  'asdfgh',
  'zxcvbn',
  'abcdef',
  'abcd1234',
  'letmein',
  'welcome',
  'iloveyou',
  'bangladesh',
  'edutrack',
  'edutrackbd',
  'admin123',
  'administrator',
  'test123',
  'dhaka123',
  'student123',
  'tutor123',
];

const KEYBOARD_WALK_SEQUENCES = [
  'qwertyuiop',
  'poiuytrewq',
  'asdfghjkl',
  'lkjhgfdsa',
  'zxcvbnm',
  'mnbvcxz',
  '1qaz2wsx3edc',
  '1q2w3e4r5t6y',
];

function hasSequentialAsciiRun(input: string, minRun = 4): boolean {
  if (input.length < minRun) return false;
  const lower = input.toLowerCase();
  let ascRun = 1;
  let descRun = 1;

  for (let i = 1; i < lower.length; i++) {
    const prev = lower.charCodeAt(i - 1);
    const curr = lower.charCodeAt(i);
    const isAlnumPrev = (prev >= 48 && prev <= 57) || (prev >= 97 && prev <= 122);
    const isAlnumCurr = (curr >= 48 && curr <= 57) || (curr >= 97 && curr <= 122);

    if (isAlnumPrev && isAlnumCurr && curr - prev === 1) {
      ascRun++;
      if (ascRun >= minRun) return true;
    } else {
      ascRun = 1;
    }

    if (isAlnumPrev && isAlnumCurr && prev - curr === 1) {
      descRun++;
      if (descRun >= minRun) return true;
    } else {
      descRun = 1;
    }
  }
  return false;
}

function hasKeyboardWalk(input: string, minRun = 4): boolean {
  const lower = input.toLowerCase();
  for (const seq of KEYBOARD_WALK_SEQUENCES) {
    for (let i = 0; i <= seq.length - minRun; i++) {
      const slice = seq.slice(i, i + minRun);
      if (lower.includes(slice)) return true;
    }
  }
  return false;
}

function isRepeatedPattern(input: string): boolean {
  if (!input) return false;
  // Same char 4+ times (e.g. aaaa1111, aaaaaaaaaaaaaaa)
  if (/(.)\1{3,}/.test(input)) return true;
  // Short repeating motif (e.g. abababab, 12121212, abcabcab)
  for (let period = 1; period <= Math.floor(input.length / 2); period++) {
    if (period > 5) break;
    const motif = input.slice(0, period);
    const repeated = motif.repeat(Math.ceil(input.length / period)).slice(0, input.length);
    if (repeated.toLowerCase() === input.toLowerCase()) return true;
  }
  return false;
}

function matchesUserContext(password: string, context?: PasswordUserContext): boolean {
  if (!context) return false;
  const lower = password.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]/g, '');

  if (context.email) {
    const local = String(context.email).trim().toLowerCase().split('@')[0] || '';
    const cleanLocal = local.replace(/[^a-z0-9]/g, '');
    if (cleanLocal.length >= 4 && (lower.includes(cleanLocal) || compact === cleanLocal)) {
      return true;
    }
  }

  if (context.name) {
    const parts = String(context.name)
      .toLowerCase()
      .split(/\s+/)
      .map((p) => p.replace(/[^a-z0-9]/g, ''))
      .filter((p) => p.length >= 4);
    for (const part of parts) {
      // Reject if password is just the user's name or name + simple digits/symbols
      const stripped = compact.replace(/[0-9]+$/g, '');
      if (compact === part || stripped === part) {
        return true;
      }
    }
  }

  if (context.phone) {
    const digits = String(context.phone).replace(/\D/g, '');
    if (digits.length >= 6) {
      const tail6 = digits.slice(-6);
      const tail8 = digits.slice(-8);
      if (lower.includes(tail6) || (tail8.length >= 8 && lower.includes(tail8))) {
        return true;
      }
    }
  }

  return false;
}

function isPredictableOrCompromised(password: string, context?: PasswordUserContext): {
  bad: boolean;
  reason?: string;
} {
  const lower = password.toLowerCase();
  const trimmedLower = lower.trim();
  const alphaNumCore = lower.replace(/[^a-z0-9]/g, '');

  if (COMPROMISED_EXACT_SET.has(lower) || COMPROMISED_EXACT_SET.has(trimmedLower)) {
    return {
      bad: true,
      reason: 'This password is too common and easily guessed. Please choose a stronger password or passphrase.',
    };
  }

  if (COMPROMISED_EXACT_SET.has(alphaNumCore)) {
    return {
      bad: true,
      reason: 'This password is based on a commonly compromised pattern. Please choose a more unique combination.',
    };
  }

  // Root word + trivial numeric suffix/prefix (e.g. "password123456!", "bangladesh2026!")
  const withoutTrailingDigitsOrSymbols = lower.replace(/[^a-z]+$/g, '');
  if (
    withoutTrailingDigitsOrSymbols.length >= 5 &&
    COMPROMISED_ROOT_WORDS.includes(withoutTrailingDigitsOrSymbols)
  ) {
    return {
      bad: true,
      reason: 'Avoid common words like "password", "qwerty", or "bangladesh" with simple numbers.',
    };
  }

  if (isRepeatedPattern(password)) {
    return {
      bad: true,
      reason: 'Avoid repeated characters or repeating patterns (e.g., "aaaa..." or "121212...").',
    };
  }

  if (hasKeyboardWalk(password, 4)) {
    return {
      bad: true,
      reason: 'Avoid predictable keyboard patterns like "qwerty" or "asdf".',
    };
  }

  if (hasSequentialAsciiRun(password, 4)) {
    return {
      bad: true,
      reason: 'Avoid sequential characters or numbers like "abcd" or "1234".',
    };
  }

  if (matchesUserContext(password, context)) {
    return {
      bad: true,
      reason: 'Do not use your name, email address, or phone number inside your password.',
    };
  }

  return { bad: false };
}

/**
 * Evaluates password strength against EduTrack Bangladesh's strong password & passphrase policy.
 * Minimum 15 characters for password-based accounts; supports multi-word passphrases up to 128 characters.
 * IMPORTANT: Never .trim() passwords — preserves exact characters including intentional whitespace.
 */
export function evaluatePasswordStrength(
  password: string,
  context?: PasswordUserContext
): PasswordEvaluationResult {
  const raw = typeof password === 'string' ? password : '';

  const hasLower = /[a-z]/.test(raw);
  const hasUpper = /[A-Z]/.test(raw);
  const hasDigit = /[0-9]/.test(raw);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(raw);
  const hasSpace = /\s/.test(raw);

  // Detect passphrases: 3+ distinct words separated by spaces/separators, or 2+ words at >= 15 chars
  const wordTokens = raw
    .trim()
    .split(/[\s\-_.!@#$%^&*]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
  const isPassphrase =
    (wordTokens.length >= 3 && (hasSpace || wordTokens.length >= 4)) ||
    (wordTokens.length >= 2 && hasSpace && raw.length >= MIN_PASSWORD_LENGTH);

  const minLength = raw.length >= MIN_PASSWORD_LENGTH;
  const maxLength = raw.length <= MAX_PASSWORD_LENGTH;
  const lengthInRange = minLength && maxLength;

  if (!raw) {
    return {
      valid: false,
      code: 'PASSWORD_REQUIRED',
      error: 'Password is required.',
      score: 0,
      percentage: 0,
      tier: 'empty',
      label: 'Enter Password',
      labelBn: 'পাসওয়ার্ড লিখুন',
      isPassphrase: false,
      checks: {
        lengthInRange: false,
        minLength: false,
        maxLength: true,
        hasLower: false,
        hasUpper: false,
        hasDigit: false,
        hasSpecial: false,
        notCommonOrPredictable: true,
      },
    };
  }

  if (!minLength) {
    return {
      valid: false,
      code: 'PASSWORD_TOO_SHORT',
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long (strong password or multi-word passphrase).`,
      score: 1,
      percentage: Math.min(35, Math.max(10, Math.round((raw.length / MIN_PASSWORD_LENGTH) * 35))),
      tier: 'too_short',
      label: `Too Short (Min ${MIN_PASSWORD_LENGTH})`,
      labelBn: `খুব ছোট (কমপক্ষে ${MIN_PASSWORD_LENGTH} অক্ষর)`,
      isPassphrase,
      checks: {
        lengthInRange: false,
        minLength: false,
        maxLength: true,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: !isPredictableOrCompromised(raw, context).bad,
      },
    };
  }

  if (!maxLength) {
    return {
      valid: false,
      code: 'PASSWORD_TOO_LONG',
      error: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters (currently ${raw.length}).`,
      score: 1,
      percentage: 25,
      tier: 'too_long',
      label: `Too Long (Max ${MAX_PASSWORD_LENGTH})`,
      labelBn: `খুব বড় (সর্বোচ্চ ${MAX_PASSWORD_LENGTH} অক্ষর)`,
      isPassphrase,
      checks: {
        lengthInRange: false,
        minLength: true,
        maxLength: false,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: false,
      },
    };
  }

  const predictability = isPredictableOrCompromised(raw, context);
  const notCommonOrPredictable = !predictability.bad;

  const uniqueChars = new Set(raw.split('')).size;
  const classCount = [hasLower, hasUpper, hasDigit, hasSpecial || hasSpace].filter(Boolean).length;

  if (!notCommonOrPredictable) {
    return {
      valid: false,
      code: 'PASSWORD_COMMON_OR_WEAK',
      error: predictability.reason || 'This password is too predictable. Please choose a stronger password or passphrase.',
      score: 1,
      percentage: 20,
      tier: 'compromised',
      label: 'Predictable / Blocked',
      labelBn: 'সহজ বা অনিরাপদ পাসওয়ার্ড',
      isPassphrase,
      checks: {
        lengthInRange: true,
        minLength: true,
        maxLength: true,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: false,
      },
    };
  }

  // Require sufficient entropy & diversity:
  // - Multi-word passphrase (>= 15 chars, >= 3 distinct words or 2+ words with spaces, >= 8 unique chars)
  // - Or strong password (>= 15 chars, >= 3 character classes & >= 7 unique chars, OR >= 20 chars with >= 2 classes & >= 8 unique chars)
  const meetsComplexity =
    (isPassphrase && uniqueChars >= 8 && wordTokens.join('').length >= 10) ||
    (classCount >= 3 && uniqueChars >= 7) ||
    (raw.length >= 20 && classCount >= 2 && uniqueChars >= 8);

  if (!meetsComplexity || uniqueChars < 6) {
    return {
      valid: false,
      code: 'PASSWORD_COMMON_OR_WEAK',
      error:
        `Password is too weak. Use at least ${MIN_PASSWORD_LENGTH} characters combining uppercase & lowercase letters, numbers, symbols, or a multi-word passphrase.`,
      score: 1,
      percentage: 35,
      tier: 'weak',
      label: 'Weak',
      labelBn: 'দুর্বল',
      isPassphrase,
      checks: {
        lengthInRange: true,
        minLength: true,
        maxLength: true,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: true,
      },
    };
  }

  // Calculate polished score (2..4) for valid strong 15+ char passwords & passphrases
  let points = 0;
  if (raw.length >= 16) points += 1;
  if (raw.length >= 20) points += 1;
  if (classCount >= 3) points += 1;
  if (classCount >= 4 || (isPassphrase && uniqueChars >= 10)) points += 1;
  if (uniqueChars >= 11) points += 1;

  if (points <= 1) {
    return {
      valid: true,
      score: 2,
      percentage: 65,
      tier: 'fair',
      label: isPassphrase ? 'Fair Passphrase' : 'Fair',
      labelBn: 'মোটামুটি শক্তিশালী',
      isPassphrase,
      checks: {
        lengthInRange: true,
        minLength: true,
        maxLength: true,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: true,
      },
    };
  }

  if (points <= 3) {
    return {
      valid: true,
      score: 3,
      percentage: 82,
      tier: 'strong',
      label: isPassphrase ? 'Strong Passphrase' : 'Strong',
      labelBn: 'শক্তিশালী',
      isPassphrase,
      checks: {
        lengthInRange: true,
        minLength: true,
        maxLength: true,
        hasLower,
        hasUpper,
        hasDigit,
        hasSpecial,
        notCommonOrPredictable: true,
      },
    };
  }

  return {
    valid: true,
    score: 4,
    percentage: 100,
    tier: 'very_strong',
    label: isPassphrase ? 'Very Strong Passphrase' : 'Very Strong',
    labelBn: 'অত্যন্ত শক্তিশালী',
    isPassphrase,
    checks: {
      lengthInRange: true,
      minLength: true,
      maxLength: true,
      hasLower,
      hasUpper,
      hasDigit,
      hasSpecial,
      notCommonOrPredictable: true,
    },
  };
}
