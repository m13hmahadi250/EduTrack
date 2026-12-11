export const DISPOSABLE_EMAIL_ERROR_EN =
  'Temporary or disposable email addresses are not allowed. Please use a permanent personal, academic, or institutional email address.';

export const DISPOSABLE_EMAIL_ERROR_BN =
  'অস্থায়ী বা ডিসপোজেবল ইমেইল ঠিকানা ব্যবহার করা যাবে না। অনুগ্রহ করে আপনার স্থায়ী ব্যক্তিগত বা প্রাতিষ্ঠানিক ইমেইল ব্যবহার করুন।';

export const DISPOSABLE_EMAIL_ERROR_BILINGUAL = `${DISPOSABLE_EMAIL_ERROR_EN} (${DISPOSABLE_EMAIL_ERROR_BN})`;

/**
 * Known legitimate personal, institutional, and educational email providers/suffixes
 * that must never be mistakenly blocked by heuristics.
 */
export const TRUSTED_EMAIL_DOMAINS = new Set<string>([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'aol.com',
  'gmx.com',
]);

export const TRUSTED_INSTITUTIONAL_SUFFIXES = [
  '.edu',
  '.edu.bd',
  '.ac.bd',
  '.gov.bd',
  '.org.bd',
  '.mil.bd',
  '.ac.uk',
  '.edu.au',
  '.ac.in',
  '.edu.sg',
];

/**
 * Maintainable curated set of known disposable / temporary / burner email domains.
 */
export const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minutemail.co.uk',
  '10mail.org',
  '20minutemail.com',
  '20email.eu',
  '33mail.com',
  '0-mail.com',
  'anonbox.net',
  'anonymbox.com',
  'antichef.com',
  'antichef.net',
  'armyspy.com',
  'binkmail.com',
  'bio-muesli.net',
  'bobmail.info',
  'bofthew.com',
  'brefmail.com',
  'bsnow.net',
  'bugmenot.com',
  'bumpymail.com',
  'burnermail.io',
  'chammy.info',
  'cheatmail.de',
  'crazymailing.com',
  'cubiclink.com',
  'curryworld.de',
  'cust.in',
  'cuvox.de',
  'dacoolest.com',
  'dandikmail.com',
  'dayrep.com',
  'dcemail.com',
  'deadaddress.com',
  'despam.it',
  'devnullmail.com',
  'dfgh.net',
  'digitalsanctuary.com',
  'discard.email',
  'discardmail.com',
  'discardmail.de',
  'disposableaddress.com',
  'disposableemailaddresses.com',
  'disposableinbox.com',
  'disposeamail.com',
  'disposemail.com',
  'dispostable.com',
  'dm.w3internet.co.uk',
  'dodgeit.com',
  'dodgit.com',
  'donemail.ru',
  'dontreg.com',
  'dontsendmespam.de',
  'dropmail.me',
  'drdrb.net',
  'dump-email.info',
  'dumpandjunk.com',
  'dumpmail.de',
  'e4ward.com',
  'einrot.com',
  'email60.com',
  'emaildienst.de',
  'emailfake.com',
  'emailgo.de',
  'emailias.com',
  'emailinfive.com',
  'emailmiser.com',
  'emailondeck.com',
  'emailsensei.com',
  'emailtemporanea.com',
  'emailtemporar.ro',
  'emailthe.net',
  'emailtmp.com',
  'emailwarden.com',
  'emailx.at.hm',
  'emailxfer.com',
  'emz.net',
  'enterto.com',
  'ephemail.net',
  'etranquil.com',
  'etranquil.net',
  'etranquil.org',
  'explodemail.com',
  'fake-box.com',
  'fakeinbox.com',
  'fakeinformation.com',
  'fakemail.fr',
  'fakemail.net',
  'fakemailgenerator.com',
  'fastacura.com',
  'filzmail.com',
  'fizmail.com',
  'fleckens.hu',
  'fr33mail.info',
  'frapmail.com',
  'front14.org',
  'fux0ringduh.com',
  'garbagemail.org',
  'generator.email',
  'get-mail.cf',
  'get-mail.ga',
  'get-mail.ml',
  'get-mail.tk',
  'getairmail.com',
  'getmails.eu',
  'getnada.com',
  'getonemail.com',
  'gishpuppy.com',
  'great-host.in',
  'greensloth.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'gustr.com',
  'haltospam.com',
  'harakirimail.com',
  'hatespam.org',
  'hidemail.de',
  'hochsitze.com',
  'hotpop.com',
  'ieh-mail.de',
  'imails.info',
  'inboxalias.com',
  'inboxbear.com',
  'inboxclean.com',
  'inboxclean.org',
  'incognitomail.com',
  'incognitomail.net',
  'incognitomail.org',
  'insorg-mail.info',
  'instant-mail.de',
  'instantemailaddress.com',
  'irish2me.com',
  'jetable.com',
  'jetable.fr.nf',
  'jetable.net',
  'jetable.org',
  'jnxjn.com',
  'jourrapide.com',
  'kasmail.com',
  'kaspop.com',
  'keepmymail.com',
  'killmail.com',
  'killmail.net',
  'klassmaster.com',
  'klzlk.com',
  'koszmail.pl',
  'kurzepost.de',
  'lawlita.com',
  'letthemeatspam.com',
  'lhsdv.com',
  'lifebyfood.com',
  'link2mail.net',
  'litedrop.com',
  'lol.ovpn.to',
  'lookugly.com',
  'lopl.co.cc',
  'lortemail.dk',
  'luxusmail.org',
  'm4ilweb.info',
  'mail-temporaire.fr',
  'mail.by',
  'mail.mezimages.net',
  'mail4trash.com',
  'mailbidon.com',
  'mailcatch.com',
  'maildrop.cc',
  'maileater.com',
  'mailexpire.com',
  'mailfa.tk',
  'mailforspam.com',
  'mailfreeonline.com',
  'mailguard.me',
  'mailin8r.com',
  'mailinater.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mailincubator.com',
  'mailismagic.com',
  'mailme.lv',
  'mailmetrash.com',
  'mailmoat.com',
  'mailnesia.com',
  'mailnull.com',
  'mailorg.org',
  'mailpick.biz',
  'mailpoof.com',
  'mailproxsy.com',
  'mailquack.com',
  'mailrock.biz',
  'mailsac.com',
  'mailscrap.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailslite.com',
  'mailtemp.info',
  'mailtemp.net',
  'mailtothis.com',
  'mailtrash.net',
  'mailzilla.com',
  'makemetheking.com',
  'mbx.cc',
  'mega.zik.dj',
  'meinspamschutz.de',
  'meltmail.com',
  'messagebeamer.de',
  'mierdamail.com',
  'mintemail.com',
  'mjukglass.nu',
  'moakt.com',
  'moakt.ws',
  'mohmal.com',
  'mohmal.im',
  'mohmal.in',
  'moncourrier.fr.nf',
  'monemail.fr.nf',
  'monmail.fr.nf',
  'mt2009.com',
  'mt2014.com',
  'mx0.wwwnew.eu',
  'my10minutemail.com',
  'mytemp.email',
  'mytrashmail.com',
  'nada.email',
  'neomailbox.com',
  'nepwk.com',
  'nervmich.net',
  'nervtmich.net',
  'netmails.com',
  'netmails.net',
  'neverbox.com',
  'no-spam.ws',
  'nobulk.com',
  'noclickemail.com',
  'nogmailspam.info',
  'nomail.xl.cx',
  'nomail2me.com',
  'nomorespamemails.com',
  'nospam.ze.tc',
  'nospam4.us',
  'nospamfor.us',
  'nospamthanks.info',
  'notmailinator.com',
  'nowmymail.com',
  'nurfuerspam.de',
  'objectmail.com',
  'obobbo.com',
  'oneoffemail.com',
  'onewaymail.com',
  'online.ms',
  'oopi.org',
  'ordinaryamerican.net',
  'otherinbox.com',
  'owlpic.com',
  'pancakemail.com',
  'pookmail.com',
  'privacy.net',
  'proxymail.eu',
  'prtnx.com',
  'punkass.com',
  'putthisinyourspamdatabase.com',
  'quickinbox.com',
  'rcpt.at',
  'recode.me',
  'recursor.net',
  'regbypass.com',
  'rhyta.com',
  'rmqkr.net',
  'rppkn.com',
  'rtrtr.com',
  's0ny.net',
  'safe-mail.net',
  'safersignup.de',
  'safetymail.info',
  'safetypost.de',
  'sandelf.de',
  'saynotospams.com',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'sharklasers.com',
  'shiftmail.com',
  'shitmail.me',
  'shortmail.net',
  'sibmail.com',
  'skeefmail.com',
  'slaskpost.se',
  'slopsbox.com',
  'smellfear.com',
  'snakemail.com',
  'sneakemail.com',
  'snkmail.com',
  'sogetthis.com',
  'soodonims.com',
  'spam.la',
  'spam.su',
  'spam4.me',
  'spamavert.com',
  'spambob.com',
  'spambob.net',
  'spambob.org',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'spambox.us',
  'spamcannon.com',
  'spamcannon.net',
  'spamcero.com',
  'spamcon.org',
  'spamcorptastic.com',
  'spamcowboy.com',
  'spamcowboy.net',
  'spamcowboy.org',
  'spamday.com',
  'spamex.com',
  'spamfree24.com',
  'spamfree24.de',
  'spamfree24.eu',
  'spamfree24.info',
  'spamfree24.net',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhereplease.com',
  'spamhole.com',
  'spamify.com',
  'spaminator.de',
  'spamkill.info',
  'spaml.com',
  'spaml.de',
  'spammotel.com',
  'spamobox.com',
  'spamslicer.com',
  'spamspot.com',
  'spamthis.co.uk',
  'spamthisplease.com',
  'speed.1s.fr',
  'supergreatmail.com',
  'supermailer.jp',
  'suremail.info',
  'tagyourself.com',
  'teewars.org',
  'teleworm.com',
  'teleworm.us',
  'temp-mail.com',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempalias.com',
  'tempe-mail.com',
  'tempemail.biz',
  'tempemail.co.za',
  'tempemail.com',
  'tempemail.net',
  'tempinbox.co.uk',
  'tempinbox.com',
  'tempmail.co',
  'tempmail.com',
  'tempmail.de',
  'tempmail.eu',
  'tempmail.it',
  'tempmail.net',
  'tempmail.org',
  'tempmail.us',
  'tempmail2.com',
  'tempmailaddress.com',
  'tempmailer.com',
  'tempmailer.de',
  'tempmailo.com',
  'tempomail.fr',
  'temporaryemail.net',
  'temporaryinbox.com',
  'thanksnospam.info',
  'thankyou2010.com',
  'thisisnotmyrealemail.com',
  'throwam.com',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tilien.com',
  'tmail.ws',
  'tmailinator.com',
  'tmpmail.net',
  'tmpmail.org',
  'tradermail.info',
  'trash-mail.at',
  'trash-mail.com',
  'trash-mail.de',
  'trash2009.com',
  'trashemail.de',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'trashymail.com',
  'trashymail.net',
  'tyldd.com',
  'uggsrock.com',
  'upliftnow.com',
  'uplipht.com',
  'venompen.com',
  'veryrealemail.com',
  'viditag.com',
  'viewcastmedia.com',
  'webm4il.info',
  'wegwerfemail.de',
  'wh4f.org',
  'whyspam.me',
  'willselfdestruct.com',
  'winemaven.info',
  'wronghead.com',
  'wuzup.net',
  'xoxy.net',
  'yogamaven.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'yopmail.org',
  'yuurok.com',
  'zehnminutenmail.de',
  'zippymail.info',
  'zoemail.org',
]);

export interface EmailValidationOptions {
  /** Admin-approved exception domains (allowlist) */
  allowedDomains?: string[];
  /** Optional extra disposable domains added by Admin */
  extraBlockedDomains?: string[];
}

export interface EmailValidationResult {
  valid: boolean;
  normalizedEmail: string;
  domain: string;
  code?: 'EMAIL_REQUIRED' | 'EMAIL_INVALID' | 'DISPOSABLE_EMAIL_BLOCKED';
  error?: string;
  isDisposable?: boolean;
}

export function normalizeEmailDomain(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\.+$/, '');
}

function matchesDomainOrSubdomain(domain: string, list: Iterable<string>): boolean {
  for (const candidateRaw of list) {
    const candidate = normalizeEmailDomain(candidateRaw);
    if (!candidate) continue;
    if (domain === candidate || domain.endsWith(`.${candidate}`)) {
      return true;
    }
  }
  return false;
}

export function isTrustedInstitutionalOrMajorDomain(domain: string): boolean {
  const clean = normalizeEmailDomain(domain);
  if (!clean) return false;
  if (TRUSTED_EMAIL_DOMAINS.has(clean)) return true;
  return TRUSTED_INSTITUTIONAL_SUFFIXES.some((suffix) => clean.endsWith(suffix));
}

/**
 * Validates email format and checks against known disposable/temporary email providers.
 * - Never blocks unusual/random/numeric local parts.
 * - Never blocks institutional (.edu, .ac.bd, .edu.bd, .gov.bd, .org.bd), major providers, or custom corporate domains.
 * - Respects Admin domain exception allowlist.
 */
export function validateEmailAddress(
  rawEmail: string,
  options?: EmailValidationOptions
): EmailValidationResult {
  const normalizedEmail = String(rawEmail || '').trim().toLowerCase();
  if (!normalizedEmail) {
    return {
      valid: false,
      normalizedEmail: '',
      domain: '',
      code: 'EMAIL_REQUIRED',
      error: 'Email address is required.',
    };
  }

  // RFC-compatible basic syntax check without rejecting numeric/unusual local-parts
  if (
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail) ||
    normalizedEmail.includes('..')
  ) {
    return {
      valid: false,
      normalizedEmail,
      domain: '',
      code: 'EMAIL_INVALID',
      error: 'Please enter a valid email address.',
    };
  }

  const atIndex = normalizedEmail.lastIndexOf('@');
  const localPart = normalizedEmail.slice(0, atIndex);
  const domain = normalizeEmailDomain(normalizedEmail.slice(atIndex + 1));

  if (!localPart || !domain || domain.startsWith('-') || domain.endsWith('-')) {
    return {
      valid: false,
      normalizedEmail,
      domain,
      code: 'EMAIL_INVALID',
      error: 'Please enter a valid email address.',
    };
  }

  // 1. Admin exception allowlist takes priority
  const allowedList = (options?.allowedDomains || []).map(normalizeEmailDomain).filter(Boolean);
  if (allowedList.length > 0 && matchesDomainOrSubdomain(domain, allowedList)) {
    return {
      valid: true,
      normalizedEmail,
      domain,
    };
  }

  // 2. Trusted major providers & educational/institutional TLDs
  if (isTrustedInstitutionalOrMajorDomain(domain)) {
    return {
      valid: true,
      normalizedEmail,
      domain,
    };
  }

  // 3. Check built-in disposable domains & Admin extra blocked domains (exact or subdomain)
  const parts = domain.split('.');
  let isBuiltInDisposable = DISPOSABLE_EMAIL_DOMAINS.has(domain);
  if (!isBuiltInDisposable && parts.length > 2) {
    for (let i = 1; i <= parts.length - 2; i++) {
      const parent = parts.slice(i).join('.');
      if (DISPOSABLE_EMAIL_DOMAINS.has(parent)) {
        isBuiltInDisposable = true;
        break;
      }
    }
  }

  const extraBlocked = (options?.extraBlockedDomains || []).map(normalizeEmailDomain).filter(Boolean);
  const isExtraBlocked = extraBlocked.length > 0 && matchesDomainOrSubdomain(domain, extraBlocked);

  if (isBuiltInDisposable || isExtraBlocked) {
    return {
      valid: false,
      normalizedEmail,
      domain,
      code: 'DISPOSABLE_EMAIL_BLOCKED',
      isDisposable: true,
      error: DISPOSABLE_EMAIL_ERROR_BILINGUAL,
    };
  }

  return {
    valid: true,
    normalizedEmail,
    domain,
  };
}
