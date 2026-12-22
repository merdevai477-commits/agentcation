/**
 * Devuse v0.2 — Colloquial Click & Action Language Normalizer.
 *
 * Maps Arabic (Fusha & Egyptian), Arabized, Arabizi/Franco, English, and common typos
 * into a structured click action (`single` | `double` | `right` | `long`) + target phrase.
 * Default is ALWAYS `single`; `double` is used only when explicitly requested OR when
 * opening a file/folder/desktop icon.
 */

export type ClickKind = 'single' | 'double' | 'right' | 'long';

export interface ParsedClickAction {
  kind: ClickKind;
  target: string;
  confidence: number;
  reason: string;
}

const LONG_RE =
  /(?:ضغط[ةه]\s+(?:مطول[ةه]|طويل[ةه])|دوس[ةه]\s+(?:مطول[ةه]|طويل[ةه])|نقر[ةه]\s+(?:مطول[ةه]|طويل[ةه])|خليك\s+دايس|امسك(?:\s+على|\s+علي)?|long\s*press|press\s+and\s+hold|hold\s+(?:on\s+)?|daghta\s+tawila|dosa\s+tawila)/i;

const RIGHT_RE =
  /(?:كليك\s+يمين|كلك\s+يمين|ضغط[ةه]\s+يمين|دوس[ةه]\s+يمين|نقر[ةه]\s+يمين|زر\s+يمين|بالزر\s+اليمين|رايت\s+كليك|right[\s-]*click|rclick|right\s+click)/i;

const DOUBLE_RE =
  /(?:دبل\s*كليك|دوبل\s*كليك|دابل\s*كليك|دبل\s*كلك|دوستين|ضغطتين|نقرتين|مرتين|ضغط[ةه]\s+مزدوج[ةه]|double[\s-]*click|dbl[\s-]*click|2\s*clicks|two\s*clicks|double\s+tap|dostein|daghtatein)/i;

const LEFT_SINGLE_RE =
  /(?:كليك\s+شمال|كلك\s+شمال|كليك\s+يسار|ضغط[ةه]\s+شمال|ليفت\s+كليك|left[\s-]*click|single[\s-]*click)/i;

const OPEN_ICON_TARGET_RE =
  /(?:^|\s)(?:ملف|مجلد|فولدر|أيقون[ةه]|ايقون[ةه]|ايكون|شورت\s*كات|folder|directory|file|desktop\s+icon|shortcut)(?:\s|$)|\.(?:exe|pdf|docx?|xlsx?|pptx?|txt|zip|rar|png|jpe?g)(?:\s|$)/i;

const CLICK_VERB_PREFIX_RE =
  /^(?:من\s+فضلك\s+|لو\s+سمحت\s+|ممكن\s+|يلا\s+|please\s+)?(?:اعمل\s+|اعملي\s+|اعمللي\s+|do\s+)?(?:دبل\s*كليك|دوبل\s*كليك|دابل\s*كليك|دبل\s*كلك|دوستين|ضغطتين|نقرتين|كليك\s+يمين|كلك\s+يمين|كليك\s+شمال|كلك\s+شمال|كليك\s+يسار|رايت\s+كليك|ليفت\s+كليك|ضغط[ةه]\s+(?:مطول[ةه]|طويل[ةه]|يمين|شمال|مزدوج[ةه])|دوس[ةه]\s+(?:مطول[ةه]|طويل[ةه]|يمين)|نقر[ةه]\s+(?:مطول[ةه]|طويل[ةه]|يمين)|خليك\s+دايس|امسك|اضغط|إضغط|اضفط|اضغظ|دوس|دووس|انقر|انفر|كليك|كلك|اختار|اختر|حدد|فتّح|double[\s-]*click|double[\s-]*tap|dbl[\s-]*click|right[\s-]*click|left[\s-]*click|single[\s-]*click|long\s*press|press\s+and\s+hold|hold|rclick|click|clik|clcik|tap|select|dos|edghat|ed5at|enqor|klik)(?:\s+(?:مرتين|بالماوس|بالفاره|بالفأرة|على|علي|عل[يى]|في|ف|on|the|at|3la|3ala|ala))*\s+(.+)$/i;

const KEYBOARD_KEY_ONLY_RE =
  /^(?:ctrl|alt|shift|win|enter|انتر|tab|esc|escape|space|backspace|delete|home|end|up|down|left|right|f\d{1,2})(?:\s*\+\s*[a-z0-9`=/]+)*$/i;

function cleanClickTarget(raw: string): string {
  return raw
    .replace(/\b(?:مرتين|بالماوس|بالفاره|بالفأرة|بالموس|twice|with\s+mouse)\b/gi, ' ')
    .replace(/^(?:على|علي|عل[يى]|في|on|the|at|3la|3ala|ala)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a colloquial Arabic/Egyptian/Arabizi/English click phrase into a normalized
 * click kind (`single` | `double` | `right` | `long`) and clean target label.
 * Returns `null` if the text is a keyboard shortcut (e.g. `اضغط ctrl+s`) or not a click phrase.
 */
export function parseColloquialClick(rawText: string): ParsedClickAction | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  const m = CLICK_VERB_PREFIX_RE.exec(trimmed);
  if (!m) return null;

  const rawTarget = (m[1] || '').trim();
  if (!rawTarget) return null;

  // Guard: "اضغط ctrl+s" / "دوس enter" is a keyboard shortcut, NOT a mouse click
  const hasExplicitPreposition = /(?:على|علي|on|3la|3ala|كليك|click|دبل|double|يمين|right|مطول|long|اختار|حدد|select)/i.test(
    trimmed.slice(0, trimmed.length - rawTarget.length),
  );
  if (!hasExplicitPreposition && KEYBOARD_KEY_ONLY_RE.test(rawTarget)) {
    return null;
  }

  const target = cleanClickTarget(rawTarget);
  if (!target) return null;

  if (LONG_RE.test(trimmed)) {
    return { kind: 'long', target, confidence: 0.94, reason: 'explicit_long_press' };
  }
  if (RIGHT_RE.test(trimmed)) {
    return { kind: 'right', target, confidence: 0.95, reason: 'explicit_right_click' };
  }
  if (DOUBLE_RE.test(trimmed)) {
    return { kind: 'double', target, confidence: 0.95, reason: 'explicit_double_click' };
  }
  if (LEFT_SINGLE_RE.test(trimmed)) {
    return { kind: 'single', target, confidence: 0.95, reason: 'explicit_single_click' };
  }

  // Default is SINGLE; promote to DOUBLE only when target is clearly a file/folder/desktop icon
  if (OPEN_ICON_TARGET_RE.test(target) || /^فتّح(?:\s|$)/i.test(trimmed)) {
    return { kind: 'double', target, confidence: 0.88, reason: 'file_or_icon_open' };
  }

  return { kind: 'single', target, confidence: 0.9, reason: 'default_single_click' };
}
