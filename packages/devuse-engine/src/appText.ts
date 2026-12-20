/**
 * Pure text helpers shared by the App Index and App Resolver.
 * Handles Arabic, Egyptian dialect, Arabizi/Franco, transliteration,
 * repeated characters, and unified cross-script phonetic keys.
 * No I/O, no Electron, no logger: safe to import anywhere (tests, bench).
 */

const TASHKEEL_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** Words that express "do it" rather than "what". Compared after normalizeText. */
export const COMMAND_WORDS: ReadonlySet<string> = new Set([
  // Arabic (already normalized: ا for أ/إ/آ, ي for ى, ه for ة)
  'افتح',
  'افتحلي',
  'افتحي',
  'فتح',
  'شغل',
  'شغلي',
  'شغللي',
  'شغلل',
  'وريني',
  'ورني',
  'وريلي',
  'ورينا',
  'هات',
  'هاتلي',
  'طلعلي',
  'ادخل',
  'خش',
  'لو',
  'سمحت',
  'من',
  'فضلك',
  'يلا',
  'ياعم',
  'يا',
  'باشا',
  'معلم',
  'بقي',
  'ممكن',
  'عايز',
  'عاوز',
  'عايزه',
  'نفسي',
  'تطبيق',
  'برنامج',
  'موقع',
  'صفحه',
  'بتاع',
  'بتاعه',
  'لي',
  'ليا',
  'لينا',
  'علي',
  'بسرعه',
  'دلوقتي',
  'حالا',
  'برضه',
  'مش',
  'مشكله',
  'ديف',
  'ياديف',
  'هندسه',
  'غالي',
  'معلش',
  'تكرمت',
  'بقا',
  'كده',
  'شويه',
  'حاجه',
  // English
  'open',
  'launch',
  'start',
  'run',
  'show',
  'bring',
  'pull',
  'fire',
  'boot',
  'up',
  'me',
  'please',
  'pls',
  'plz',
  'the',
  'app',
  'application',
  'program',
  'site',
  'website',
  'can',
  'you',
  'could',
  'i',
  'want',
  'to',
  'now',
  'quickly',
  'asap',
  'dev',
  'bro',
  'man',
]);

/** Single-word verbs that mean "open an app". */
export const OPEN_VERBS: ReadonlySet<string> = new Set([
  'افتح',
  'افتحلي',
  'افتحي',
  'فتح',
  'شغل',
  'شغلي',
  'شغللي',
  'وريني',
  'ورني',
  'وريلي',
  'ورينا',
  'هات',
  'هاتلي',
  'طلعلي',
  'open',
  'launch',
  'start',
  'run',
  'show',
]);

/** Multi-word phrases that mean "open an app" (checked after normalizeText). */
export const OPEN_VERB_PHRASES: ReadonlyArray<string[]> = [
  ['ادخل', 'علي'],
  ['خش', 'علي'],
  ['افتح', 'لي'],
  ['شغل', 'لي'],
  ['هات', 'لي'],
  ['طلع', 'لي'],
  ['bring', 'up'],
  ['pull', 'up'],
  ['fire', 'up'],
  ['boot', 'up'],
];

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const ARABIZI_DIGIT_MAP: Record<string, string> = {
  '2': 'a',
  '3': 'a',
  '5': 'kh',
  '6': 't',
  '7': 'h',
  '8': 'gh',
  '9': 'q',
};

/**
 * Convert Arabizi digits inside Latin tokens (e.g. "7asba" -> "hasba", "3ml" -> "aml",
 * "wa2t" -> "waat") while preserving pure numbers ("360", "7", "2026", "3.11").
 */
export function convertArabiziDigits(token: string): string {
  if (!/[a-z]/i.test(token)) return token;
  return token.replace(/[2356789]/g, (d) => ARABIZI_DIGIT_MAP[d] ?? d);
}

/** Collapse 3+ consecutive identical characters down to 1 (e.g. كروووم -> كروم, chrooome -> chrome). */
export function collapseRepeated(input: string): string {
  return input.replace(/(.)\1{2,}/gu, '$1');
}

/**
 * Lowercase, strip tashkeel/tatweel, unify Arabic letter variants and digits,
 * collapse 3+ repeated chars, replace punctuation by spaces and collapse whitespace.
 */
export function normalizeText(input: string): string {
  if (typeof input !== 'string') return '';
  const step1 = input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGITS[d] ?? d)
    .replace(TASHKEEL_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  return collapseRepeated(step1)
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize Franco/Arabizi spelling in a single already-normalized token
 * (e.g. "7asba" -> "hasba", "kroom" -> "krom").
 */
export function normalizeArabiziToken(token: string): string {
  const withDigits = convertArabiziDigits(token);
  return withDigits.replace(/([aeiou])\1+/g, '$1');
}

/** Strip the Arabic definite article "ال" from a single normalized token. */
export function stripDefiniteArticle(token: string): string {
  if (token.length > 3 && token.startsWith('ال')) {
    return token.slice(2);
  }
  return token;
}

export function tokenize(normalized: string): string[] {
  return normalized.split(' ').filter((t) => t.length > 0);
}

/**
 * Normalize a user utterance into an app-name query:
 * normalizeText + drop command words + drop Arabic definite article + Arabizi digit normalization.
 */
export function normalizeQuery(input: string): string {
  const tokens = tokenize(normalizeText(input));
  const kept: string[] = [];
  for (const token of tokens) {
    const arabizi = convertArabiziDigits(token);
    if (COMMAND_WORDS.has(token) || COMMAND_WORDS.has(arabizi)) continue;
    kept.push(stripDefiniteArticle(arabizi));
  }
  if (kept.length === 0) {
    return tokens.map((t) => stripDefiniteArticle(convertArabiziDigits(t))).join(' ');
  }
  return kept.join(' ');
}

const AR_PHONETIC: Record<string, string> = {
  ب: 'b',
  ت: 't',
  ث: 's',
  ج: 'j',
  ح: 'h',
  خ: 'k',
  د: 'd',
  ذ: 's',
  ر: 'r',
  ز: 's',
  س: 's',
  ش: 'X',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 's',
  ع: '',
  غ: 'j',
  ف: 'f',
  ق: 'k',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: '',
  و: '',
  ي: '',
  ا: '',
  ء: '',
  پ: 'b',
  چ: 'X',
  ڤ: 'f',
  گ: 'j',
};

/**
 * Unified consonant skeleton across Arabic, Arabizi/Franco, and English:
 * كيرسر == cursor == kerser -> "krsr"
 * كروم == chrome == kroom -> "krm"
 * واتساب == whatsapp == watsab -> "tsb"
 * فيجوال ستوديو == visual studio -> "fslstd"
 */
export function phoneticKey(input: string): string {
  const raw = normalizeText(input)
    .split(' ')
    .map((t) => normalizeArabiziToken(t))
    .join('');
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1] ?? '';
    if (ch in AR_PHONETIC) {
      if (ch === 'ت' && next === 'ش') {
        out += 'X';
        i += 1;
        continue;
      }
      out += AR_PHONETIC[ch];
      continue;
    }
    switch (ch) {
      case 'c':
        if (next === 'h' || next === 'k') {
          out += 'k';
          i += 1;
        } else if ('eiy'.includes(next) && next !== '') {
          out += 's';
        } else {
          out += 'k';
        }
        break;
      case 's':
        if (next === 'h') {
          out += 'X';
          i += 1;
        } else {
          out += 's';
        }
        break;
      case 't':
        out += 't';
        if (next === 'h') i += 1;
        break;
      case 'p':
        out += next === 'h' ? 'f' : 'b';
        if (next === 'h') i += 1;
        break;
      case 'q':
      case 'k':
        if (next === 'h') i += 1;
        out += 'k';
        break;
      case 'x':
        out += 'ks';
        break;
      case 'g':
        if (next === 'h') i += 1;
        out += 'j';
        break;
      case 'j':
        out += 'j';
        break;
      case 'v':
      case 'f':
        out += 'f';
        break;
      case 'z':
        out += 's';
        break;
      case 'b':
      case 'd':
      case 'l':
      case 'm':
      case 'n':
      case 'r':
        out += ch;
        break;
      default:
        if (/[0-9]/.test(ch)) out += ch;
        break;
    }
  }
  return out.replace(/(.)\1+/g, '$1');
}

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 0 || b.length === 0) return 0;
  const matchDistance = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i += 1) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, b.length);
    for (let j = start; j < end; j += 1) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches += 1;
      break;
    }
  }
  if (matches === 0) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k += 1;
    if (a[i] !== b[k]) transpositions += 1;
    k += 1;
  }
  const m = matches;
  const jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length); i += 1) {
    if (a[i] === b[i]) prefix += 1;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

/** Escape a string so it can be embedded literally in a regular expression. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripVersion(displayName: string): string {
  return displayName
    .replace(/\((?:x64|x86|64-bit|32-bit|beta|preview)\)/gi, ' ')
    .replace(/\s+v?\d+(?:\.\d+){0,3}\s*$/i, ' ');
}

function stripPublisher(name: string): string {
  return name.replace(
    /^(microsoft|google|adobe|mozilla|apple|the|jetbrains|oracle|valve|windows)\s+/i,
    '',
  );
}

/** Stable key used to merge the same app coming from different sources. */
export function canonicalName(displayName: string): string {
  return normalizeText(stripPublisher(stripVersion(displayName)));
}

const EN_WORD_TO_AR: Record<string, string[]> = {
  cursor: ['كيرسر', 'كيرسور', 'كورسر', 'كرسر'],
  chrome: ['كروم', 'كرووم'],
  edge: ['ايدج', 'ادج'],
  firefox: ['فايرفوكس', 'فاير فوكس'],
  brave: ['بريف'],
  code: ['كود'],
  visual: ['فيجوال', 'فيجول'],
  studio: ['ستوديو', 'استوديو'],
  android: ['اندرويد'],
  antigravity: ['انتيجرافيتي', 'انتي جرافيتي'],
  whatsapp: ['واتساب', 'واتس اب', 'واتس'],
  telegram: ['تيليجرام', 'تليجرام', 'تيلجرام'],
  discord: ['ديسكورد'],
  spotify: ['سبوتيفاي', 'سبوتفاي'],
  terminal: ['تيرمنال', 'ترمنال'],
  powershell: ['بوويرشيل', 'باورشيل'],
  calculator: ['كالكيوليتر', 'الحاسبه'],
  notepad: ['نوتباد', 'نوت باد'],
  explorer: ['اكسبلورر'],
  settings: ['سيتنجز', 'الاعدادات'],
  word: ['ورد', 'وورد'],
  excel: ['اكسل', 'اكسيل'],
  powerpoint: ['باوربوينت', 'بوربوينت'],
  outlook: ['اوتلوك'],
  postman: ['بوستمان'],
  docker: ['دوكر'],
  figma: ['فيجما'],
  photoshop: ['فوتوشوب'],
  illustrator: ['اليستريتور'],
  premiere: ['بريمير'],
  steam: ['ستيم'],
  notion: ['نوشن'],
  slack: ['سلاك'],
  teams: ['تيمز'],
  zoom: ['زوم'],
  github: ['جيت هب', 'جيتهااب'],
  claude: ['كلود'],
  chatgpt: ['شات جي بي تي'],
  gemini: ['جيميناي', 'جيميني'],
  youtube: ['يوتيوب'],
  instagram: ['انستجرام', 'انستغرام'],
  facebook: ['فيسبوك', 'فيس بوك'],
  tiktok: ['تيك توك', 'تيكتوك'],
  paint: ['بينت'],
  snipping: ['سنيبنج'],
};

function transliterateWordToArabic(word: string): string {
  const mapped = EN_WORD_TO_AR[word];
  if (mapped) return mapped[0];
  let out = '';
  for (let i = 0; i < word.length; i += 1) {
    const ch = word[i];
    const next = word[i + 1] ?? '';
    if (ch === 's' && next === 'h') { out += 'ش'; i += 1; continue; }
    if (ch === 'c' && next === 'h') { out += 'تش'; i += 1; continue; }
    if (ch === 't' && next === 'h') { out += 'ث'; i += 1; continue; }
    if (ch === 'p' && next === 'h') { out += 'ف'; i += 1; continue; }
    if (ch === 'o' && next === 'o') { out += 'و'; i += 1; continue; }
    if (ch === 'e' && next === 'e') { out += 'ي'; i += 1; continue; }
    if (ch === 'c') { out += 'eiy'.includes(next) && next ? 'س' : 'ك'; continue; }
    const map: Record<string, string> = {
      a: i === 0 ? 'ا' : '',
      b: 'ب', d: 'د', e: i === 0 ? 'ا' : '', f: 'ف', g: 'ج', h: 'ه',
      i: 'ي', j: 'ج', k: 'ك', l: 'ل', m: 'م', n: 'ن', o: 'و', p: 'ب',
      q: 'ك', r: 'ر', s: 'س', t: 'ت', u: 'و', v: 'ف', w: 'و', x: 'كس',
      y: 'ي', z: 'ز',
    };
    out += map[ch] ?? (/[0-9]/.test(ch) ? ch : '');
  }
  return out.replace(/(.)\1+/gu, '$1');
}

/**
 * Automatically generate plausible Arabic transliterations for an English app name
 * (e.g. "Cursor" -> ["كرسر", "كيرسر", "كيرسور", "كورسر"]).
 */
export function generateArabicTransliterations(displayName: string): string[] {
  const norm = normalizeText(stripPublisher(stripVersion(displayName)));
  if (!norm || !/[a-z]/.test(norm)) return [];
  const words = tokenize(norm);
  if (words.length === 0 || words.length > 4) return [];

  const out = new Set<string>();
  const joined = words.map((w) => transliterateWordToArabic(w)).filter(Boolean).join(' ');
  if (joined) out.add(joined);
  if (words.length === 1 && EN_WORD_TO_AR[words[0]]) {
    for (const v of EN_WORD_TO_AR[words[0]]) out.add(v);
  }
  return [...out];
}

/**
 * Build the list of normalized name variants for one app:
 * full name, without version/arch suffix, without publisher prefix,
 * without spaces, extra hints, plus automatic Arabic transliterations.
 */
export function buildNameVariants(displayName: string, extras: string[] = []): string[] {
  const out = new Set<string>();
  const add = (raw: string) => {
    const n = normalizeText(raw);
    if (n) out.add(n);
  };
  const base = stripVersion(displayName);
  add(displayName);
  add(base);
  const publisherless = stripPublisher(base);
  add(publisherless);
  add(publisherless.replace(/\s+/g, ''));
  for (const ar of generateArabicTransliterations(displayName)) {
    add(ar);
  }
  for (const extra of extras) {
    add(extra.replace(/\.(exe|lnk|cmd|bat)$/i, ''));
  }
  return [...out];
}
