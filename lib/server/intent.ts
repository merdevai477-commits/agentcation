import { createHash } from 'node:crypto'

/**
 * Customers ask the same thing a dozen ways. "بكام", "سعرها كام" and
 * "قد اي السعر" are one question, so they must collapse to one key before the
 * answer bank can recognise a repeat.
 *
 * Matching is deliberately isolated here: swapping the lexicons for embeddings
 * later means rewriting `detectIntent` and nothing else.
 */

export type IntentId =
  | 'price'
  | 'hours'
  | 'location'
  | 'delivery'
  | 'payment'
  | 'contact'
  | 'availability'

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g
const TATWEEL = /\u0640/g
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g
/** Everything that is not an Arabic letter, a latin letter, a digit or a space. */
const NOISE = /[^\u0621-\u064A\u0671-\u06D3a-z0-9\s]/g

/** Words that carry no meaning for matching, so they must not split a group. */
const STOPWORDS = new Set([
  'من', 'في', 'على', 'عن', 'الى', 'ال', 'ده', 'دي', 'دا', 'هو', 'هي', 'انا', 'انت',
  'يا', 'لو', 'ممكن', 'لوسمحت', 'بليز', 'حضرتك', 'عندكم', 'عندك', 'فيه', 'في',
  'هل', 'ايه', 'اي', 'قد', 'و', 'ب', 'ل', 'يعني', 'طيب', 'تمام', 'شكرا',
  'the', 'a', 'an', 'is', 'are', 'do', 'you', 'your', 'i', 'me', 'my', 'please',
  'can', 'could', 'would', 'to', 'of', 'for', 'and', 'it', 'this', 'that',
])

/**
 * Egyptian typing is loose: diacritics come and go, hamza forms are
 * interchangeable, and letters get stretched for emphasis (كاااام).
 */
export function normalizeArabic(input: string) {
  return input
    .toLowerCase()
    .replace(TASHKEEL, '')
    .replace(TATWEEL, '')
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ى]/g, 'ي')
    .replace(/[ة]/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .replace(NOISE, ' ')
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * "السعر" and "سعر" are the same word to a customer. The length guard keeps
 * short words that merely start with those letters intact, such as "الو".
 */
function stripAl(token: string) {
  return token.startsWith('ال') && token.length >= 5 ? token.slice(2) : token
}

export function contentTokens(input: string) {
  return normalizeArabic(input)
    .split(' ')
    .map(stripAl)
    .filter((token) => token.length > 0 && !STOPWORDS.has(token))
}

/**
 * Phrases are checked against the normalized text, so every entry here must
 * already be written the way `normalizeArabic` would leave it.
 */
const INTENTS: { id: IntentId; phrases: string[] }[] = [
  {
    id: 'price',
    phrases: [
      'بكام', 'كام', 'سعر', 'سعرها', 'سعره', 'اسعار', 'الاسعار', 'تسعير',
      'تمن', 'ثمن', 'يكلف', 'تكلفه', 'كلفه', 'حسابها', 'فلوس',
      'price', 'prices', 'pricing', 'cost', 'how much', 'rate',
    ],
  },
  {
    id: 'hours',
    phrases: [
      'مواعيد', 'معاد', 'ميعاد', 'ساعات العمل', 'بتفتحوا', 'بتقفلوا', 'فاتحين',
      'مفتوح', 'بتشتغلوا', 'الشغل امتي',
      'hours', 'open', 'opening', 'close', 'closing', 'working time',
    ],
  },
  {
    id: 'location',
    phrases: [
      'فين', 'مكانكم', 'العنوان', 'عنوان', 'لوكيشن', 'الفرع', 'فروع',
      'address', 'location', 'where are you', 'branch',
    ],
  },
  {
    id: 'delivery',
    phrases: [
      'توصيل', 'شحن', 'دليفري', 'يوصل', 'التوصيل', 'الشحن', 'بتوصلوا',
      'delivery', 'shipping', 'ship', 'deliver',
    ],
  },
  {
    id: 'payment',
    phrases: [
      'الدفع', 'دفع', 'فيزا', 'كاش', 'تحويل', 'انستا باي', 'فودافون كاش', 'تقسيط',
      'payment', 'pay', 'installment', 'visa', 'cash',
    ],
  },
  {
    id: 'contact',
    phrases: [
      'رقمكم', 'رقم', 'تليفون', 'موبايل', 'اتصل', 'نتواصل', 'التواصل',
      'phone', 'number', 'contact', 'call you',
    ],
  },
  {
    id: 'availability',
    phrases: [
      'متوفر', 'موجود', 'متاح', 'في منه', 'عندكم منه', 'خلص',
      'available', 'in stock', 'stock',
    ],
  },
]

export type IntentMatch = { intent: IntentId; matched: string }

/**
 * A single lexicon hit is enough: these words are specific to their intent, and
 * the message was already stripped of filler.
 */
export function detectIntent(input: string): IntentMatch | null {
  const text = normalizeArabic(input)
  if (!text) return null

  const words = text.split(' ')
  const tokens = new Set([...words, ...words.map(stripAl)])
  for (const intent of INTENTS) {
    for (const phrase of intent.phrases) {
      const hit = phrase.includes(' ')
        ? text.includes(phrase)
        : tokens.has(phrase)
      if (hit) return { intent: intent.id, matched: phrase }
    }
  }
  return null
}

/**
 * Fallback key for questions outside the lexicons. Sorting the tokens makes
 * "عندكم شحن لاسكندريه" and "لاسكندريه شحن عندكم" the same question.
 */
export function fingerprint(input: string) {
  const tokens = contentTokens(input).sort()
  if (!tokens.length) return null
  return createHash('sha1').update(tokens.join(' ')).digest('hex').slice(0, 24)
}

/** The stable per-organization key an answer is stored under. */
export function answerKey(input: string): { key: string; intent: string } | null {
  const match = detectIntent(input)
  if (match) return { key: match.intent, intent: match.intent }
  const fp = fingerprint(input)
  if (!fp) return null
  return { key: `custom:${fp}`, intent: 'custom' }
}
