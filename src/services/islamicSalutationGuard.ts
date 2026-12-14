/**
 * Twelver Shia (المذهب الشيعي الإثني عشري) Salutation & Editorial Guard.
 *
 * Ensures that across all AI prompts, generated lesson plans, presentations,
 * educational reels, TTS narrations, and exported documents (PPTX / DOCX / PDF),
 * salutations upon Prophet Muhammad ALWAYS include "وآله":
 *   «صلى الله عليه وآله وسلم»
 * and NEVER omit Ahl al-Bayt (never «صلى الله عليه وسلم» or the glyph «ﷺ»).
 *
 * Strictly skips data URLs and binary/image fields so uploaded teacher images
 * and logos are preserved byte-for-byte verbatim.
 */

export const SHIA_TWELVER_EDITORIAL_DIRECTIVE = `ضابط مذهبي وتحريري إلزامي (المذهب الشيعي الإثني عشري):
- يُعتمد هذا التطبيق لتدريس التربية الدينية وفق المذهب الشيعي الإثني عشري (الإمامية).
- عند ذكر النبي محمد يجب دائمًا كتابة الصيغة الكاملة الحصرية: «صلى الله عليه وآله وسلم»، ويُمنع منعًا باتًا كتابة «صلى الله عليه وسلم» دون «وآله»، أو استخدام أي صيغ أخرى مثل «صلى الله عليه وآله وصحبه وسلم» أو الاختصارات «(ص)» أو «(صلعم)» أو الرمز «ﷺ» أو الاقتصار على «صلى الله عليه وآله» دون «وسلم».
- عند ذكر أهل البيت والأئمة المعصومين تُراعى الصيغ المعتمدة مثل «عليه السلام» و«عليها السلام» و«عليهم السلام».`;

// Optional Arabic diacritics (tashkeel + tatweel) between letters
const D = '[\\u064B-\\u065F\\u0670\\u0640]*';

/**
 * Matches any Arabic variant of "صلى الله عليه وسلم" that omits "وآله"
 * (with or without harakat/shadda/alef-maqsura/tatweel/extra spaces).
 */
const MISSING_AAL_SALUTATION_REGEX = new RegExp(
  `ص${D}ل${D}[ىي]${D}\\s+ا${D}ل${D}ل${D}ه${D}\\s+ع${D}ل${D}ي${D}ه${D}\\s+و${D}\\s*س${D}ل${D}م${D}`,
  'g'
);

/**
 * Matches variants that add "وصحبه" or "وعلى آله" (e.g. صلى الله عليه وآله وصحبه وسلم / وعلى آله وصحبه أجمعين)
 * and unifies them strictly to the canonical Twelver Shia formula «صلى الله عليه وآله وسلم».
 */
const VARIANT_WITH_SAHBIHI_REGEX = new RegExp(
  `ص${D}ل${D}[ىي]${D}\\s+ا${D}ل${D}ل${D}ه${D}\\s+ع${D}ل${D}ي${D}ه${D}\\s+(?:و${D}\\s*ع${D}ل${D}[ىي]${D}\\s+)?(?:و${D}\\s*)?[آاأ]${D}ل${D}ه${D}(?:\\s+و${D}\\s*ص${D}ح${D}ب${D}ه${D})?(?:\\s+و${D}\\s*س${D}ل${D}م${D})?(?:\\s+أ${D}ج${D}م${D}ع${D}ي${D}ن${D})?`,
  'g'
);

/**
 * Matches "صلى الله على محمد وسلم" without "وآله".
 */
const MISSING_AAL_ON_MUHAMMAD_REGEX = new RegExp(
  `ص${D}ل${D}[ىي]${D}\\s+ا${D}ل${D}ل${D}ه${D}\\s+ع${D}ل${D}[ىي]${D}\\s+م${D}ح${D}م${D}د${D}\\s+و${D}\\s*س${D}ل${D}م${D}`,
  'g'
);

/**
 * Matches abbreviated prophetic markers like (ص) or (صلعم) or «ص».
 */
const PROPHETIC_ABBREV_REGEX = /\(\s*(?:ص|صلعم|ص\.ع\.و\.س)\s*\)|«\s*(?:ص|صلعم)\s*»/g;

/**
 * Normalizes EVERY Prophetic salutation variant or abbreviation into the canonical Twelver Shia phrasing:
 *   «صلى الله عليه وآله وسلم»
 */
export function enforceTwelverSalutation(text: string): string {
  if (!text || typeof text !== 'string') return text;
  // Fast exit for non-Arabic / data URI / URL strings
  if (text.startsWith('data:') || text.startsWith('http://') || text.startsWith('https://')) {
    return text;
  }
  return text
    .replace(/\uFDFA/g, 'صلى الله عليه وآله وسلم')
    .replace(PROPHETIC_ABBREV_REGEX, 'صلى الله عليه وآله وسلم')
    .replace(MISSING_AAL_SALUTATION_REGEX, 'صلى الله عليه وآله وسلم')
    .replace(VARIANT_WITH_SAHBIHI_REGEX, 'صلى الله عليه وآله وسلم')
    .replace(MISSING_AAL_ON_MUHAMMAD_REGEX, 'صلى الله على محمد وآله وسلم');
}

/**
 * Expands prophetic salutation variants and "(ص)" shorthand for fluent Arabic TTS pronunciation.
 */
export function expandPropheticAbbreviationForTts(text: string): string {
  if (!text || typeof text !== 'string') return text;
  return enforceTwelverSalutation(text).replace(
    /\(\s*صلى\s+الله\s+عليه\s+وآله\s+وسلم\s*\)/g,
    'صلى الله عليه وآله وسلم'
  );
}

/**
 * Recursively applies `enforceTwelverSalutation` to all text fields of an object/array,
 * safely skipping image/media data URLs so uploaded user images are never modified.
 */
export function enforceTwelverSalutationDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return enforceTwelverSalutation(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => enforceTwelverSalutationDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      // Never touch base64/media keys
      if (
        key === 'imageDataUrl' ||
        key === 'schoolLogoDataUrl' ||
        key === 'audioBase64' ||
        key === 'illustrationSvg' ||
        key === 'customIconSvg'
      ) {
        out[key] = val;
      } else {
        out[key] = enforceTwelverSalutationDeep(val);
      }
    }
    return out as T;
  }
  return value;
}
