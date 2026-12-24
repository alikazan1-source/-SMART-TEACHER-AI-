import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { PresentationSlide } from '../src/types/lesson';
import {
  planCardsPhotoQueriesWithAi,
  planDeckPhotoQueriesWithAi,
  suggestPhotoConceptsForSlide,
  type FlashcardPhotoInput,
  type SlidePhotoConceptPlan,
} from './slidePhotoAdvisor';

export interface SuggestedPhotoGroup {
  conceptTitleAr: string;
  reasonAr: string;
  englishQuery: string;
  photos: ExternalPhotoResult[];
}

export interface ExternalIconResult {
  id: string; // e.g. "solar:book-bookmark-bold-duotone"
  name: string;
  collection: string;
  svg: string;
  isMulticolor: boolean;
}

export interface ExternalPhotoResult {
  id: string;
  url: string;
  thumbnailUrl: string;
  title: string;
  attribution: string;
  source: 'openverse' | 'wikimedia';
  license: string;
  width?: number;
  height?: number;
}

const MULTICOLOR_ICON_PREFIXES = new Set([
  'fluent-emoji-flat',
  'fluent-emoji',
  'noto',
  'twemoji',
  'flat-color-icons',
  'emojione',
  'openmoji',
  'fxemoji',
  'streamline-emojis',
]);

const PREFERRED_ICON_PREFIXES = [
  'solar',
  'fluent-emoji-flat',
  'mdi',
  'tabler',
  'ph',
  'lucide',
  'icon-park-outline',
  'noto',
  'hugeicons',
  'healthicons',
  'academicons',
];

// Curated Arabic → English educational & pedagogical keyword dictionary
// Ensures Arabic lesson & slide titles match crisp external icons and real photography accurately.
const ARABIC_TO_ENGLISH_TOPIC_MAP: Array<[string, string]> = [
  // Islamic Education, Twelver Shia Heritage & Ethics (concrete real-world photography terms)
  ['القرآن', 'open quran wooden stand'],
  ['قرآن', 'open quran calligraphy'],
  ['التجويد', 'quran calligraphy manuscript'],
  ['التفسير', 'quran study library desk'],
  ['الحديث', 'islamic manuscript calligraphy'],
  ['السيرة', 'islamic mosque courtyard sunlight'],
  ['النبوية', 'prophets mosque medina dome'],
  ['المدينة المنورة', 'prophets mosque medina'],
  ['النجف', 'imam ali shrine najaf'],
  ['كربلاء', 'karbala shrine golden dome'],
  ['عاشوراء', 'karbala islamic architecture'],
  ['الغدير', 'islamic mosque golden dome'],
  ['أهل البيت', 'islamic golden dome mosque architecture'],
  ['الإمام علي', 'imam ali shrine najaf architecture'],
  ['الإمام الحسين', 'imam husayn shrine karbala'],
  ['الأئمة الاثنا عشر', 'turquoise islamic dome mosque architecture'],
  ['الأئمة', 'golden islamic dome mosque courtyard'],
  ['المعصومين', 'islamic mosque golden dome sunlight'],
  ['السيدة فاطمة', 'prophets mosque medina green dome'],
  ['الزهراء', 'white jasmine blossom mosque courtyard'],
  ['فاطمة الزهراء', 'prophets mosque medina courtyard sunlight'],
  ['الإمام الحسن', 'medina mosque arches sunlight'],
  ['الإمام السجاد', 'illuminated islamic manuscript prayer book'],
  ['الصحيفة السجادية', 'open islamic calligraphy manuscript light'],
  ['رسالة الحقوق', 'antique islamic manuscript calligraphy desk'],
  ['الإمام الباقر', 'historic islamic library books scrolls'],
  ['الإمام الصادق', 'historic islamic seminary library manuscripts'],
  ['الإمام الكاظم', 'al kadhimiya mosque baghdad golden dome'],
  ['الكاظمية', 'al kadhimiya mosque baghdad architecture'],
  ['الإمام الرضا', 'imam reza shrine mashhad dome'],
  ['مشهد', 'imam reza shrine mashhad courtyard'],
  ['الإمام الجواد', 'al kadhimiya mosque courtyard architecture'],
  ['الإمام الهادي', 'al askari shrine samarra golden dome'],
  ['الإمام العسكري', 'al askari shrine samarra dome'],
  ['سامراء', 'al askari shrine samarra architecture'],
  ['الإمام المهدي', 'jamkaran mosque turquoise dome qom'],
  ['المهدوية', 'mosque turquoise dome sunrise sky'],
  ['الغيبة', 'crescent moon dawn sky mosque'],
  ['الانتظار', 'sunrise light over mosque dome'],
  ['جمكران', 'jamkaran mosque qom turquoise dome'],
  ['الخمس', 'charity helping hands community giving'],
  ['التقليد', 'islamic jurisprudence books library study'],
  ['المرجعية', 'najaf islamic library books scholars'],
  ['الحوزة', 'historic islamic seminary courtyard library'],
  ['قم', 'fatima masumeh shrine qom dome'],
  ['البقيع', 'medina historic skyline sunlight'],
  ['المباهلة', 'prophets mosque medina sunlit courtyard'],
  ['الكساء', 'islamic geometric woven textile lantern'],
  ['نهج البلاغة', 'arabic calligraphy manuscript open book'],
  ['دعاء كميل', 'mosque lantern peaceful night light'],
  ['أصول الدين', 'islamic mosque five arches architecture'],
  ['فروع الدين', 'islamic courtyard fountain geometric tiles'],
  ['النبوة', 'prophets mosque medina green dome'],
  ['الإمامة', 'imam ali shrine najaf golden dome'],
  ['المعاد', 'sunrise clouds horizon mountain sky'],
  ['العدل الإلهي', 'brass balance scale sunlight books'],
  ['التولي', 'islamic mosque courtyard warm lantern'],
  ['التبري', 'mountain path clear sky compass'],
  ['النهي عن المنكر', 'students respectful dialogue classroom'],
  ['التوبة', 'morning dew sunlight mosque window'],
  ['الاستغفار', 'prayer beads open quran sunlight'],
  ['حقوق المعلم', 'teacher students respectful classroom library'],
  ['القدس', 'al aqsa mosque jerusalem'],
  ['الأقصى', 'al aqsa mosque dome'],
  ['الصلاة', 'mosque prayer interior sunlight'],
  ['المسجد', 'islamic mosque courtyard architecture'],
  ['الوضوء', 'mosque ablution fountain water'],
  ['الطهارة', 'clean flowing water fountain'],
  ['الزكاة', 'charity food sharing hands'],
  ['الصدقة', 'helping hands charity'],
  ['الصوم', 'ramadan dates lantern sunset'],
  ['رمضان', 'ramadan lantern crescent night'],
  ['الحج', 'kaaba mecca grand mosque'],
  ['الكعبة', 'kaaba mecca mosque'],
  ['مكة', 'mecca grand mosque'],
  ['العمرة', 'kaaba mecca courtyard'],
  ['الصدق', 'students classroom teamwork books'],
  ['الأمانة', 'library books study desk'],
  ['الأخلاق', 'islamic courtyard architecture olive tree'],
  ['بر الوالدين', 'family parents children smiling home'],
  ['صلة الرحم', 'extended family gathering home dinner'],
  ['الوالدين', 'parents child walking park'],
  ['الرحمة', 'helping hands nature sunlight'],
  ['العدل', 'brass balance scale books'],
  ['المساواة', 'diverse students classroom learning'],
  ['التسامح', 'white dove olive branch sky'],
  ['التعاون', 'students group teamwork classroom'],
  ['الإحسان', 'volunteers charity helping community'],
  ['الإيمان', 'mosque sunlight arches architecture'],
  ['التوحيد', 'starry night sky mountains cosmos'],
  ['التقوى', 'peaceful mosque interior light'],
  ['الإخلاص', 'sunrise desert horizon peaceful'],
  ['الفقه', 'islamic library manuscripts books'],
  ['العقيدة', 'islamic geometric arch architecture'],
  ['الدعاء', 'mosque lantern evening light'],
  ['الشكر', 'wheat field golden sunrise harvest'],
  ['الصبر', 'mountain sunrise landscape clouds'],
  ['التواضع', 'olive tree garden sunlight'],
  ['الحياء', 'white blossom flower morning dew'],
  ['الجار', 'peaceful neighborhood courtyard houses'],
  ['الأسرة', 'family reading books home'],
  ['المجتمع', 'community volunteers planting trees'],
  ['القدوة', 'teacher mentoring students classroom'],
  ['الوطن', 'lebanon cedar mountain landscape'],
  ['الأمر بالمعروف', 'community helping dialogue classroom'],
  ['الغيبة', 'students respectful conversation classroom'],
  ['المعراج', 'dome of the rock jerusalem night'],
  ['الإسراء', 'al aqsa mosque jerusalem courtyard'],

  // Sciences (Biology, Chemistry, Physics, Earth & Space)
  ['البناء الضوئي', 'photosynthesis green leaf sunlight'],
  ['التمثيل الضوئي', 'photosynthesis plant leaf'],
  ['النبات', 'botany green plant leaves'],
  ['النباتات', 'plants forest nature'],
  ['الخلية', 'biology cell microscope'],
  ['الوراثة', 'dna genetics double helix'],
  ['القلب', 'human heart anatomy'],
  ['الجهاز الهضمي', 'biology anatomy nutrition'],
  ['الجهاز التنفسي', 'lungs breathing biology'],
  ['الجهاز العصبي', 'brain neuron science'],
  ['الدماغ', 'human brain thinking'],
  ['الدم', 'blood cells microscope'],
  ['الحيوان', 'wildlife animals nature'],
  ['الحيوانات', 'wildlife animals'],
  ['الحشرات', 'butterfly insect nature'],
  ['الطيور', 'bird flying sky'],
  ['البحار', 'ocean marine life'],
  ['البيئة', 'nature forest ecosystem'],
  ['التلوث', 'environment earth ecology'],
  ['المناخ', 'climate weather earth'],
  ['الطقس', 'weather clouds sun'],
  ['الماء', 'fresh water droplets'],
  ['دورة الماء', 'water cycle rain clouds river'],
  ['الفضاء', 'outer space galaxy stars'],
  ['الكواكب', 'solar system planets'],
  ['المجموعة الشمسية', 'solar system planets space'],
  ['الشمس', 'sun solar sunlight'],
  ['القمر', 'moon night sky'],
  ['الأرض', 'planet earth globe'],
  ['النجوم', 'stars galaxy night'],
  ['الذرة', 'atom molecule chemistry'],
  ['الكيمياء', 'chemistry laboratory flasks'],
  ['التفاعل الكيميائي', 'chemistry experiment lab'],
  ['المادة', 'molecules physics matter'],
  ['الفيزياء', 'physics laboratory prism'],
  ['الكهرباء', 'electricity circuit lightning'],
  ['المغناطيس', 'magnet magnetic field'],
  ['الطاقة', 'renewable solar energy'],
  ['الضوء', 'light prism rainbow'],
  ['الصوت', 'sound wave acoustic'],
  ['الحركة', 'motion physics gears'],
  ['الجاذبية', 'gravity apple planet'],
  ['الصخور', 'geology rocks canyon'],
  ['البراكين', 'volcano geology lava'],
  ['الزلازل', 'earth geology tectonics'],
  ['العلوم', 'science laboratory microscope'],
  ['التجربة', 'science lab experiment'],

  // Mathematics
  ['الرياضيات', 'mathematics geometry formulas'],
  ['الهندسة', 'geometry compass ruler'],
  ['المثلث', 'triangle geometry math'],
  ['الدائرة', 'circle geometry compass'],
  ['الكسور', 'fractions pie chart math'],
  ['الجبر', 'algebra equations math'],
  ['المعادلات', 'mathematics calculator equations'],
  ['الإحصاء', 'statistics bar chart analytics'],
  ['الاحتمال', 'probability dice statistics'],
  ['الأعداد', 'numbers abacus math'],
  ['القياس', 'ruler measurement scale'],
  ['النسبة', 'percentage chart math'],

  // Arabic Language & Literature
  ['اللغة العربية', 'arabic calligraphy books'],
  ['النحو', 'grammar book writing'],
  ['الإملاء', 'pen notebook writing'],
  ['البلاغة', 'literature quill book'],
  ['الشعر', 'poetry feather quill'],
  ['القصة', 'storytelling open book'],
  ['القراءة', 'reading library books'],
  ['التعبير', 'creative writing notebook'],
  ['الخطابة', 'microphone speech podium'],
  ['المفردات', 'dictionary open book'],
  ['الكتابة', 'fountain pen writing'],

  // History, Geography & Social Studies
  ['التاريخ', 'historical ancient manuscript'],
  ['الحضارة', 'ancient architecture heritage'],
  ['الجغرافيا', 'world map globe'],
  ['الخريطة', 'compass world map'],
  ['القارات', 'earth globe map'],
  ['الجبال', 'mountains landscape'],
  ['الأنهار', 'river valley landscape'],
  ['الصحراء', 'desert sand dunes'],
  ['الاقتصاد', 'economy finance chart'],
  ['التجارة', 'market trade coins'],
  ['الحقوق', 'human rights justice'],
  ['المواطنة', 'community flag citizenship'],

  // Computer Science, Health, Art
  ['الحاسوب', 'computer technology code'],
  ['البرمجة', 'programming laptop code'],
  ['الذكاء الاصطناعي', 'artificial intelligence neural network'],
  ['الإنترنت', 'internet network globe'],
  ['الأمن السيبراني', 'cybersecurity shield lock'],
  ['الصحة', 'health wellness medical'],
  ['التغذية', 'healthy food fruits'],
  ['الرياضة', 'sports fitness running'],
  ['الفن', 'art painting palette'],
  ['الرسم', 'drawing art brush'],

  // Pedagogy / Slide roles (concrete realistic classroom & study photography — NEVER dartboards/clipart)
  ['التمهيد', 'morning sunrise window classroom'],
  ['التهيئة', 'students teacher classroom discussion'],
  ['الأهداف', 'notebook pen study desk'],
  ['هدف', 'compass map wooden desk'],
  ['المفاهيم', 'open books library study'],
  ['مفهوم', 'library books sunlight desk'],
  ['نشاط', 'students teamwork classroom table'],
  ['الأنشطة', 'students group activity classroom'],
  ['التقويم', 'student writing notebook desk'],
  ['اختبار', 'notebook pen classroom desk'],
  ['سؤال', 'students raising hands classroom'],
  ['أسئلة', 'teacher students discussion classroom'],
  ['تطبيق', 'students hands workshop learning'],
  ['مثال', 'open book desk sunlight'],
  ['أمثلة', 'classroom library books'],
  ['ملخص', 'notebook study notes coffee desk'],
  ['الخلاصة', 'open book library window'],
  ['الخاتمة', 'sunset landscape peaceful horizon'],
  ['واجب', 'student homework desk lamp'],
  ['مشروع', 'students project planning table'],
  ['حوار', 'students circle discussion classroom'],
  ['مناقشة', 'group discussion classroom'],
  ['مقارنة', 'brass balance scale desk'],
  ['خطوات', 'stone steps garden pathway'],
  ['مراحل', 'growing plant sprout soil'],
  ['التفكير', 'library quiet reading sunlight'],
  ['الابتكار', 'science lab workbench modern'],
  ['القيادة', 'mountain path sunrise hiking'],
  ['التعلم', 'students library books learning'],
  ['العلم', 'historic library bookshelves sunlight'],
];

const ARABIC_STOP_WORDS = new Set([
  'في', 'من', 'إلى', 'على', 'عن', 'مع', 'هذا', 'هذه', 'تلك', 'ذلك', 'التي', 'الذي', 'الذين',
  'درس', 'عنوان', 'شريحة', 'عرض', 'مقدمة', 'شرح', 'فهم', 'تعلم', 'كيف', 'لماذا', 'ماذا', 'بين',
  'أهمية', 'مفهوم', 'تعريف', 'أنواع', 'أقسام', 'خطوات', 'نتائج', 'أثر', 'دور', 'حول', 'تطبيقات',
]);

// Lightweight bounded in-memory caches (30 min TTL)
interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 260;
const iconSearchCache = new Map<string, CacheEntry<ExternalIconResult[]>>();
const photoSearchCache = new Map<string, CacheEntry<ExternalPhotoResult[]>>();
const svgFetchCache = new Map<string, CacheEntry<string>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function normalizeArabicForLookup(input: string): string {
  return (input || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Translates an Arabic/mixed educational title or prompt into a crisp English search query
 * suitable for Iconify, Openverse, and Wikimedia Commons.
 */
export function buildEnglishMediaQuery(rawQuery: string, subject?: string, fallbackTopic?: string): string {
  const combined = `${rawQuery || ''} ${subject || ''} ${fallbackTopic || ''}`.trim();
  const normalized = normalizeArabicForLookup(combined);

  // 1. Collect matching English concepts from dictionary (prioritizing longest Arabic matches first)
  const matchedTerms: string[] = [];
  const sortedEntries = [...ARABIC_TO_ENGLISH_TOPIC_MAP].sort((a, b) => b[0].length - a[0].length);
  for (const [arKey, enVal] of sortedEntries) {
    const normKey = normalizeArabicForLookup(arKey);
    if (normKey && normalized.includes(normKey)) {
      matchedTerms.push(enVal);
      if (matchedTerms.length >= 3) break;
    }
  }

  // 2. Also preserve any meaningful English words present in the query
  const englishTokens = (combined.match(/[A-Za-z][A-Za-z0-9-]{2,}/g) || [])
    .map((w) => w.toLowerCase())
    .filter((w) => !['the', 'and', 'for', 'with', 'from', 'slide', 'lesson', 'icon', 'image', 'photo', 'arabic', 'style', 'modern', 'clean'].includes(w));

  const mergedWords: string[] = [];
  const seen = new Set<string>();
  for (const chunk of [...matchedTerms, ...englishTokens]) {
    for (const word of chunk.split(/\s+/)) {
      const clean = word.trim().toLowerCase();
      if (clean.length >= 2 && !seen.has(clean)) {
        seen.add(clean);
        mergedWords.push(clean);
      }
      if (mergedWords.length >= 5) break;
    }
    if (mergedWords.length >= 5) break;
  }

  if (mergedWords.length > 0) {
    return mergedWords.slice(0, 4).join(' ');
  }

  return 'education classroom books learning';
}

function extractShortIconKeyword(rawQuery: string, subject?: string): string {
  const full = buildEnglishMediaQuery(rawQuery, subject);
  const words = full.split(/\s+/).filter(Boolean);
  // Iconify search performs best with 1–2 focused keywords
  return words.slice(0, 2).join(' ') || 'book';
}

function extractArabicKeywords(rawQuery: string): string {
  const tokens = (rawQuery || '')
    .replace(/[^\u0600-\u06FF\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !ARABIC_STOP_WORDS.has(t));
  return tokens.slice(0, 3).join(' ');
}

/**
 * Strictly sanitizes external SVG markup before storing or returning to clients/PPTX.
 */
export function sanitizeExternalIconSvg(rawSvg: string): string | null {
  if (!rawSvg || typeof rawSvg !== 'string') return null;
  let cleaned = rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<image[\s\S]*?(?:\/>|<\/image>)/gi, '')
    .replace(/<use[\s\S]*?(?:\/>|<\/use>)/gi, '')
    .replace(/<animate[\s\S]*?(?:\/>|<\/animate>)/gi, '')
    .replace(/<set[\s\S]*?(?:\/>|<\/set>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '')
    .trim();

  const svgMatch = cleaned.match(/<svg[\s\S]*<\/svg>/i);
  if (!svgMatch) return null;
  cleaned = svgMatch[0];

  if (!/xmlns\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  // Normalize fixed width/height to responsive 100% while keeping viewBox intact
  cleaned = cleaned.replace(
    /<svg([^>]*)>/i,
    (_full, attrs: string) => {
      const stripped = attrs
        .replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
        .trim();
      return `<svg ${stripped} width="100%" height="100%">`;
    }
  );

  if (cleaned.length > 36_000) return null;
  return cleaned;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const clean = (rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const ipVersion = net.isIP(clean);
  if (ipVersion === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (ipVersion === 6) {
    if (
      clean === '::1' ||
      clean === '::' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe80') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    ) {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      const mappedV4 = clean.slice(7);
      return net.isIP(mappedV4) === 4 ? isPrivateOrReservedIp(mappedV4) : true;
    }
    return false;
  }
  return true;
}

/**
 * Strict SSRF guard: only allows public HTTPS URLs (blocks localhost, private IPv4/IPv6, link-local, metadata endpoints).
 */
export function isSafeExternalMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port && parsed.port !== '443') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }

    const cleanHost = host.replace(/^\[|\]$/g, '');
    if (net.isIP(cleanHost) !== 0 && isPrivateOrReservedIp(cleanHost)) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the hostname via DNS and verifies every returned A/AAAA record is a public IP address,
 * blocking DNS rebinding or wildcard-DNS SSRF (e.g. 169.254.169.254.nip.io -> cloud metadata).
 */
async function verifyPublicDnsForUrl(rawUrl: string): Promise<boolean> {
  if (!isSafeExternalMediaUrl(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) !== 0) {
      return !isPrivateOrReservedIp(host);
    }
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

async function fetchIconifySvgById(iconId: string): Promise<string | null> {
  const cached = getCached(svgFetchCache, iconId);
  if (cached) return cached;

  const [prefix, name] = iconId.split(':');
  if (!prefix || !name) return null;
  if (!/^[a-z0-9-]+$/i.test(prefix) || !/^[a-z0-9-_]+$/i.test(name)) return null;

  try {
    const url = `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
    const resp = await fetch(url, {
      headers: { Accept: 'image/svg+xml' },
      signal: AbortSignal.timeout(3800),
    });
    if (!resp.ok) return null;
    const raw = await resp.text();
    const sanitized = sanitizeExternalIconSvg(raw);
    if (!sanitized) return null;
    setCached(svgFetchCache, iconId, sanitized);
    return sanitized;
  } catch {
    return null;
  }
}

/**
 * Searches 200,000+ open-source external icons from Iconify API (Solar, Fluent Emoji, MDI, Tabler, Phosphor, Lucide, Noto, etc.)
 * and returns sanitized SVG icons tailored to the Arabic or English topic.
 */
export async function searchExternalIcons(params: {
  query: string;
  subject?: string;
  limit?: number;
}): Promise<{ queryUsed: string; icons: ExternalIconResult[] }> {
  const limit = Math.min(Math.max(params.limit ?? 16, 4), 28);
  const queryUsed = extractShortIconKeyword(params.query, params.subject);
  const cacheKey = `${queryUsed}::${limit}`;
  const cached = getCached(iconSearchCache, cacheKey);
  if (cached) {
    return { queryUsed, icons: cached };
  }

  const iconIds: string[] = [];
  const seenIds = new Set<string>();

  const runSearch = async (q: string, prefixes?: string) => {
    try {
      const qs = new URLSearchParams({
        query: q,
        limit: String(Math.min(limit + 8, 36)),
      });
      if (prefixes) qs.set('prefixes', prefixes);
      const resp = await fetch(`https://api.iconify.design/search?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { icons?: string[] };
      for (const id of data.icons || []) {
        if (!seenIds.has(id) && id.includes(':')) {
          seenIds.add(id);
          iconIds.push(id);
        }
      }
    } catch {
      // Ignore upstream errors gracefully
    }
  };

  const fullWords = buildEnglishMediaQuery(params.query, params.subject)
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const queryWords = fullWords.slice(0, 3);

  // First try the focused 2-word query, then immediately query top individual concrete keywords in parallel
  // (Iconify treats multi-word queries as strict AND, so single-word concrete nouns yield far richer topic icons!)
  await runSearch(queryUsed, PREFERRED_ICON_PREFIXES.join(','));

  if (iconIds.length < limit && queryWords.length > 0) {
    await Promise.all(
      queryWords.map((word) => runSearch(word, PREFERRED_ICON_PREFIXES.join(',')))
    );
  }
  if (iconIds.length < Math.min(limit, 6) && queryWords[0]) {
    await runSearch(queryWords[0]);
  }
  if (iconIds.length === 0) {
    await runSearch('education', PREFERRED_ICON_PREFIXES.join(','));
  }

  // Diversify across collections so the teacher sees varied visual styles (line, duotone, flat color)
  const diversified: string[] = [];
  const byPrefix = new Map<string, string[]>();
  for (const id of iconIds) {
    const prefix = id.split(':')[0] || 'other';
    const list = byPrefix.get(prefix) || [];
    list.push(id);
    byPrefix.set(prefix, list);
  }
  let round = 0;
  while (diversified.length < limit && round < 10) {
    let addedInRound = false;
    for (const list of byPrefix.values()) {
      if (list[round]) {
        diversified.push(list[round]);
        addedInRound = true;
        if (diversified.length >= limit) break;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  const fetched = await Promise.all(
    diversified.map(async (id): Promise<ExternalIconResult | null> => {
      const svg = await fetchIconifySvgById(id);
      if (!svg) return null;
      const [collection, rawName] = id.split(':');
      return {
        id,
        collection,
        name: (rawName || id).replace(/[-_]+/g, ' '),
        svg,
        isMulticolor: MULTICOLOR_ICON_PREFIXES.has(collection),
      };
    })
  );

  const valid = fetched.filter((item): item is ExternalIconResult => Boolean(item));
  if (valid.length > 0) {
    setCached(iconSearchCache, cacheKey, valid);
  }
  return { queryUsed, icons: valid };
}

function isRasterImageUrl(url: string, mime?: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerMime = (mime || '').toLowerCase();
  if (
    lowerUrl.endsWith('.svg') ||
    lowerUrl.endsWith('.tif') ||
    lowerUrl.endsWith('.tiff') ||
    lowerUrl.endsWith('.pdf') ||
    lowerUrl.endsWith('.ogv') ||
    lowerUrl.endsWith('.webm') ||
    lowerUrl.endsWith('.djvu') ||
    lowerUrl.endsWith('.gif')
  ) {
    return false;
  }
  if (lowerMime && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(lowerMime)) {
    return false;
  }
  return true;
}

function stripHtmlTags(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

const NON_PHOTO_REJECT_REGEX =
  /\b(logo|coat of arms|emblem|flag of|map of|locator map|diagram|chart|graph|screenshot|scan|page \d+|pdf|stamp|postage|coin|banknote|clipart|cartoon|caricature|meme|poster|flyer|banner|brochure|cover page|title page|dartboard|bullseye|infographic|icon|symbol|signpost|gravestone|tombstone|cemetery|mugshot|signature|autograph)\b/i;

const RELIGIOUS_CULTURAL_REJECT_REGEX =
  /\b(church|cathedral|crucifix|cross|chapel|baptism|jesus|christ|virgin mary|buddha|hindu|shiva|temple|statue|idol|sculpture|wine|beer|alcohol|bar|pub|casino|gambling|bikini|swimsuit|lingerie|nightclub|pork|pig|boar|miniature painting|portrait of|icon painting|fresco|depiction of|painting of prophet|face painting|angel painting|saint portrait)\b/i;

export function isIslamicOrReligiousContext(subject?: string, query?: string): boolean {
  const haystack = `${subject || ''} ${query || ''}`;
  return /(الدين|الإسلام|الاسلام|القرآن|القران|الحديث|الفقه|العقيدة|السيرة|الأخلاق|الاخلاق|الصلاة|الصوم|الزكاة|الحج|أهل البيت|الإمام|الامام|النبي|رمضان|كربلاء|النجف|الزهراء|فاطمة|السجاد|الباقر|الصادق|الكاظم|الكاظمية|الرضا|مشهد|الجواد|الهادي|العسكري|سامراء|المهدي|جمكران|الخمس|التقليد|المرجعية|الحوزة|نهج البلاغة|أصول الدين|فروع الدين|الإمامة|الولاية|الغدير|عاشوراء|المعصوم|islamic|quran|mosque|mecca|medina|ramadan|shia|najaf|karbala|mashhad|kadhimiya|samarra)/i.test(
    haystack
  );
}

/**
 * Screens external photographs to reject non-photographic files (diagrams, maps, logos,
 * scans, clipart, dartboards), distorted aspect ratios, and culturally mismatched imagery
 * for Islamic / Arabic religious lessons.
 */
export function isPhotoRelevantAndClean(
  photo: Pick<ExternalPhotoResult, 'title' | 'url' | 'width' | 'height'>,
  isReligiousSubject: boolean
): boolean {
  const combined = `${photo.title || ''} ${decodeURIComponent(photo.url || '')}`;
  if (NON_PHOTO_REJECT_REGEX.test(combined)) return false;
  if (isReligiousSubject && RELIGIOUS_CULTURAL_REJECT_REGEX.test(combined)) return false;

  if (photo.width && photo.height && photo.width > 0 && photo.height > 0) {
    if (photo.width < 420 || photo.height < 280) return false;
    const ratio = photo.width / photo.height;
    // Reject tall thin strips or ultra-wide banners that look broken inside slide image frames
    if (ratio < 0.65 || ratio > 2.45) return false;
  }

  return true;
}

/**
 * Scores a screened photograph for slide presentation quality:
 * - Rewards keyword match with the intended concrete English query
 * - Rewards ideal landscape framing (4:3 to 16:9) & crisp resolution
 */
export function scorePhotoForSlide(
  photo: ExternalPhotoResult,
  englishQuery: string
): number {
  let score = 0;
  const hay = `${photo.title || ''} ${photo.url || ''}`.toLowerCase();
  const tokens = (englishQuery || '')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  let matchedTokens = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) {
      matchedTokens++;
      score += 18;
    }
  }
  if (tokens.length > 0 && matchedTokens === 0) {
    score -= 10;
  }

  if (photo.width && photo.height && photo.height > 0) {
    const ratio = photo.width / photo.height;
    if (ratio >= 1.15 && ratio <= 1.85) score += 14; // Ideal horizontal slide framing
    else if (ratio >= 0.9 && ratio <= 2.1) score += 6;
    if (photo.width >= 800) score += 6;
  }

  // Openverse tends to return cleaner documentary photography vs Wikimedia historical scans
  if (photo.source === 'openverse') score += 4;
  return score;
}

async function fetchOpenversePhotos(query: string, limit: number): Promise<ExternalPhotoResult[]> {
  try {
    const qs = new URLSearchParams({
      q: query,
      page_size: String(Math.min(limit + 4, 16)),
      aspect_ratio: 'wide,square',
      mature: 'false',
    });
    const resp = await fetch(`https://api.openverse.org/v1/images/?${qs.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SmartTeacherAI/1.0 (Educational Presentation Builder)',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        id?: string;
        url?: string;
        thumbnail?: string;
        title?: string;
        creator?: string;
        license?: string;
        width?: number;
        height?: number;
      }>;
    };

    const items: ExternalPhotoResult[] = [];
    for (const r of data.results || []) {
      const mainUrl = (r.url || '').trim();
      const thumbUrl = (r.thumbnail || mainUrl).trim();
      if (!mainUrl || !isSafeExternalMediaUrl(mainUrl)) continue;
      if (!isRasterImageUrl(mainUrl)) continue;
      if (r.width && r.width < 320) continue;
      if (r.height && r.height < 220) continue;

      items.push({
        id: `ov-${r.id || items.length}`,
        url: mainUrl,
        thumbnailUrl: isSafeExternalMediaUrl(thumbUrl) ? thumbUrl : mainUrl,
        title: (r.title || query).slice(0, 120),
        attribution: r.creator
          ? `${r.creator} (${(r.license || 'CC').toUpperCase()})`
          : `Openverse (${(r.license || 'CC').toUpperCase()})`,
        source: 'openverse',
        license: (r.license || 'CC').toUpperCase(),
        width: r.width,
        height: r.height,
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchWikimediaPhotos(query: string, limit: number): Promise<ExternalPhotoResult[]> {
  try {
    const qs = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: `${query} filetype:bitmap`,
      gsrnamespace: '6',
      gsrlimit: String(Math.min(limit + 6, 16)),
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '1000',
      format: 'json',
      origin: '*',
    });
    const resp = await fetch(`https://commons.wikimedia.org/w/api.php?${qs.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SmartTeacherAI/1.0 (Educational Presentation Builder)',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
              extmetadata?: {
                Artist?: { value?: string };
                LicenseShortName?: { value?: string };
                ImageDescription?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const items: ExternalPhotoResult[] = [];
    const pages = Object.values(data.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      // Prefer Wikimedia's 1000px JPEG/PNG thumbnail for fast loading and clean PPTX embedding
      const chosenUrl = (info.thumburl || info.url || '').trim();
      if (!chosenUrl || !isSafeExternalMediaUrl(chosenUrl)) continue;
      if (!isRasterImageUrl(chosenUrl, info.mime)) continue;
      if (info.width && info.width < 320) continue;
      if (info.height && info.height < 220) continue;

      const rawTitle = (page.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
      const artist = stripHtmlTags(info.extmetadata?.Artist?.value || '').slice(0, 60);
      const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value || 'Wikimedia Commons').slice(0, 35);

      items.push({
        id: `wm-${page.pageid || items.length}`,
        url: chosenUrl,
        thumbnailUrl: chosenUrl,
        title: rawTitle.slice(0, 120) || query,
        attribution: artist ? `${artist} · ${license}` : `Wikimedia Commons · ${license}`,
        source: 'wikimedia',
        license,
        width: info.width,
        height: info.height,
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  }
}

/**
 * Searches real open-license educational photos matched to the slide/presentation title
 * across Openverse and Wikimedia Commons, applying strict realism & cultural screening.
 */
export async function searchExternalPhotos(params: {
  query: string;
  subject?: string;
  fallbackTopic?: string;
  limit?: number;
  rawEnglishQuery?: boolean;
}): Promise<{ queryUsed: string; photos: ExternalPhotoResult[] }> {
  const limit = Math.min(Math.max(params.limit ?? 12, 3), 24);
  const queryUsed = params.rawEnglishQuery
    ? params.query.trim()
    : buildEnglishMediaQuery(params.query, params.subject, params.fallbackTopic);
  const arabicFallback = params.rawEnglishQuery ? '' : extractArabicKeywords(params.query);
  const isReligious = isIslamicOrReligiousContext(params.subject, `${params.query} ${params.fallbackTopic || ''}`);
  const cacheKey = `${queryUsed}::${arabicFallback}::${isReligious ? 'rel' : 'gen'}::${limit}`;
  const cached = getCached(photoSearchCache, cacheKey);
  if (cached) {
    return { queryUsed, photos: cached };
  }

  const fetchLimit = Math.min(limit + 8, 20);
  const [openverseList, wikiEnList, wikiArList] = await Promise.all([
    fetchOpenversePhotos(queryUsed, fetchLimit),
    fetchWikimediaPhotos(queryUsed, fetchLimit),
    arabicFallback && arabicFallback.length >= 3
      ? fetchWikimediaPhotos(arabicFallback, Math.ceil(limit * 0.4))
      : Promise.resolve([] as ExternalPhotoResult[]),
  ]);

  const seenUrls = new Set<string>();
  const screened: ExternalPhotoResult[] = [];
  for (const item of [...openverseList, ...wikiEnList, ...wikiArList]) {
    if (!item || seenUrls.has(item.url)) continue;
    if (!isPhotoRelevantAndClean(item, isReligious)) continue;
    seenUrls.add(item.url);
    screened.push(item);
  }

  screened.sort((a, b) => scorePhotoForSlide(b, queryUsed) - scorePhotoForSlide(a, queryUsed));
  const merged = screened.slice(0, limit);

  // Fallback to cleaner general educational/Islamic scene if strict screening filtered too many
  if (merged.length < 3 && params.subject) {
    const subjectOnly = buildEnglishMediaQuery(params.subject);
    if (subjectOnly !== queryUsed) {
      const [ov2, wm2] = await Promise.all([
        fetchOpenversePhotos(subjectOnly, 8),
        fetchWikimediaPhotos(subjectOnly, 8),
      ]);
      for (const item of [...ov2, ...wm2]) {
        if (!seenUrls.has(item.url) && isPhotoRelevantAndClean(item, isReligious)) {
          seenUrls.add(item.url);
          merged.push(item);
          if (merged.length >= limit) break;
        }
      }
    }
  }

  if (merged.length > 0) {
    setCached(photoSearchCache, cacheKey, merged);
  }
  return { queryUsed, photos: merged };
}

/**
 * Generates 3–4 AI-curated realistic photographic concepts tailored directly to a slide's
 * title AND lesson paragraphs (`bullets`), and fetches screened real photographs for each concept.
 */
export async function suggestRealisticPhotosForSlide(params: {
  slideTitle: string;
  slideSubtitle?: string;
  bullets?: string[];
  sacredCitation?: string;
  lessonTitle: string;
  subject: string;
  grade?: string;
  excludeQueries?: string[];
  language?: 'ar' | 'en';
}): Promise<{ groups: SuggestedPhotoGroup[]; usedAi: boolean }> {
  const aiConcepts = await suggestPhotoConceptsForSlide(params);
  let concepts: SlidePhotoConceptPlan[] = aiConcepts;
  const usedAi = aiConcepts.length > 0;

  if (concepts.length === 0) {
    // Deterministic paragraph-aware fallback concepts
    const combinedText = `${params.slideTitle} ${(params.bullets || []).join(' ')}`;
    const primaryQ = buildEnglishMediaQuery(combinedText, params.subject, params.lessonTitle);
    const lessonQ = buildEnglishMediaQuery(params.lessonTitle, params.subject);
    const isRel = isIslamicOrReligiousContext(params.subject, combinedText);
    concepts = [
      {
        conceptTitleAr: `صورة مطابقة لموضوع: ${(params.slideTitle || params.lessonTitle).slice(0, 42)}`,
        reasonAr: 'مرتبطة مباشرة بعنوان الشريحة وأفكارها الرئيسة.',
        englishQuery: primaryQ,
      },
      {
        conceptTitleAr: isRel ? 'عمارة إسلامية ومساجد بإضاءة هادئة' : 'مشهد تعليمي ومكتبة مدرسية واقعية',
        reasonAr: isRel
          ? 'تضفي طابعًا تربويًا وإيمانيًا هادئًا يناسب درس التربية الدينية.'
          : 'تناسب سياق الدرس وتُعزز التركيز البصري للطلبة.',
        englishQuery: isRel ? 'islamic mosque courtyard sunlight' : lessonQ,
      },
      {
        conceptTitleAr: isRel ? 'تأمّل في الطبيعة وآيات الخلق' : 'تعاون طلابي وتطبيق عملي في الصف',
        reasonAr: 'بديل بصري واقعي مريح للعين ومناسب لشرائح العرض التقديمي.',
        englishQuery: isRel ? 'olive tree sunrise mountain nature' : 'students classroom books learning',
      },
    ];
  }

  const fetchedGroups = await Promise.all(
    concepts.map(async (concept) => {
      const res = await searchExternalPhotos({
        query: concept.englishQuery,
        subject: params.subject,
        fallbackTopic: params.lessonTitle,
        limit: 6,
        rawEnglishQuery: true,
      });
      return {
        concept,
        photos: res.photos,
      };
    })
  );

  const globalSeen = new Set<string>();
  const groups: SuggestedPhotoGroup[] = [];

  for (const entry of fetchedGroups) {
    const uniquePhotos: ExternalPhotoResult[] = [];
    for (const p of entry.photos) {
      if (!globalSeen.has(p.url)) {
        globalSeen.add(p.url);
        uniquePhotos.push(p);
        if (uniquePhotos.length >= 4) break;
      }
    }
    if (uniquePhotos.length > 0) {
      groups.push({
        conceptTitleAr: entry.concept.conceptTitleAr,
        reasonAr: entry.concept.reasonAr,
        englishQuery: entry.concept.englishQuery,
        photos: uniquePhotos,
      });
    }
  }

  return { groups, usedAi };
}

const DISK_MEDIA_CACHE_DIR = path.join(os.tmpdir(), 'smart-teacher-media-cache');
const DISK_MEDIA_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DISK_MEDIA_CACHE_MAX_FILES = 200;
const MEM_IMAGE_CACHE_MAX = 60;

interface CachedExternalImage {
  dataUrl: string;
  mimeType: string;
  expiresAt: number;
}

const fetchedImageMemCache = new Map<string, CachedExternalImage>();
let diskCacheInitPromise: Promise<void> | null = null;
let diskWritesSincePrune = 0;

function ensureDiskMediaCacheDir(): Promise<void> {
  if (!diskCacheInitPromise) {
    diskCacheInitPromise = fs
      .mkdir(DISK_MEDIA_CACHE_DIR, { recursive: true })
      .then(() => undefined)
      .catch(() => undefined);
  }
  return diskCacheInitPromise;
}

function getDiskCacheKey(imageUrl: string): string {
  return crypto.createHash('sha256').update(imageUrl).digest('hex');
}

async function readDiskCachedImage(
  imageUrl: string
): Promise<{ dataUrl: string; mimeType: string } | null> {
  try {
    await ensureDiskMediaCacheDir();
    const key = getDiskCacheKey(imageUrl);
    const metaPath = path.join(DISK_MEDIA_CACHE_DIR, `${key}.json`);
    const binPath = path.join(DISK_MEDIA_CACHE_DIR, `${key}.bin`);
    const rawMeta = await fs.readFile(metaPath, 'utf8');
    const meta = JSON.parse(rawMeta) as { mimeType?: string; expiresAt?: number };
    if (!meta.mimeType || !meta.expiresAt || Date.now() > meta.expiresAt) {
      void fs.unlink(metaPath).catch(() => {});
      void fs.unlink(binPath).catch(() => {});
      return null;
    }
    const buf = await fs.readFile(binPath);
    if (!buf || buf.length === 0) return null;
    return {
      dataUrl: `data:${meta.mimeType};base64,${buf.toString('base64')}`,
      mimeType: meta.mimeType,
    };
  } catch {
    return null;
  }
}

async function pruneDiskMediaCacheIfNeeded(): Promise<void> {
  diskWritesSincePrune++;
  if (diskWritesSincePrune < 25) return;
  diskWritesSincePrune = 0;
  try {
    const entries = await fs.readdir(DISK_MEDIA_CACHE_DIR);
    const metaFiles = entries.filter((f) => f.endsWith('.json'));
    if (metaFiles.length <= DISK_MEDIA_CACHE_MAX_FILES) return;
    const stats = await Promise.all(
      metaFiles.map(async (name) => {
        const full = path.join(DISK_MEDIA_CACHE_DIR, name);
        try {
          const st = await fs.stat(full);
          return { name, mtimeMs: st.mtimeMs };
        } catch {
          return { name, mtimeMs: 0 };
        }
      })
    );
    stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const toRemove = stats.slice(0, Math.max(0, stats.length - DISK_MEDIA_CACHE_MAX_FILES + 30));
    await Promise.allSettled(
      toRemove.flatMap((item) => {
        const stem = item.name.replace(/\.json$/, '');
        return [
          fs.unlink(path.join(DISK_MEDIA_CACHE_DIR, `${stem}.json`)),
          fs.unlink(path.join(DISK_MEDIA_CACHE_DIR, `${stem}.bin`)),
        ];
      })
    );
  } catch {
    // Non-fatal cache housekeeping error
  }
}

async function writeDiskCachedImage(imageUrl: string, mimeType: string, buf: Buffer): Promise<void> {
  try {
    await ensureDiskMediaCacheDir();
    const key = getDiskCacheKey(imageUrl);
    const metaPath = path.join(DISK_MEDIA_CACHE_DIR, `${key}.json`);
    const binPath = path.join(DISK_MEDIA_CACHE_DIR, `${key}.bin`);
    await Promise.all([
      fs.writeFile(binPath, buf),
      fs.writeFile(
        metaPath,
        JSON.stringify({ mimeType, expiresAt: Date.now() + DISK_MEDIA_CACHE_TTL_MS }),
        'utf8'
      ),
    ]);
    void pruneDiskMediaCacheIfNeeded();
  } catch {
    // Non-fatal disk cache write failure
  }
}

function saveImageToMemCache(imageUrl: string, dataUrl: string, mimeType: string): void {
  if (fetchedImageMemCache.size >= MEM_IMAGE_CACHE_MAX) {
    const oldest = fetchedImageMemCache.keys().next().value;
    if (oldest) fetchedImageMemCache.delete(oldest);
  }
  fetchedImageMemCache.set(imageUrl, {
    dataUrl,
    mimeType,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

/**
 * Safely downloads an external HTTPS image on the server for embedding inside exported `.pptx` files.
 * - Uses memory + bounded server disk cache (24h TTL, SHA-256 keys) so exports stay fast & reliable.
 * - Automatically converts WebP/AVIF/TIFF (and oversized photos) to crisp PNG/JPEG via `sharp`
 *   so PowerPoint never drops an external WebP image.
 * - Enforces SSRF protection, post-redirect host validation, MIME verification, and 6 MB raw cap.
 */
export async function fetchSafeExternalImageAsBase64(
  imageUrl: string
): Promise<{ dataUrl: string; mimeType: string } | null> {
  if (!imageUrl || !isSafeExternalMediaUrl(imageUrl)) return null;

  // 1. Check in-memory LRU cache
  const memHit = fetchedImageMemCache.get(imageUrl);
  if (memHit && Date.now() < memHit.expiresAt) {
    return { dataUrl: memHit.dataUrl, mimeType: memHit.mimeType };
  }
  if (memHit) fetchedImageMemCache.delete(imageUrl);

  // 2. Check server-side disk cache
  const diskHit = await readDiskCachedImage(imageUrl);
  if (diskHit) {
    saveImageToMemCache(imageUrl, diskHit.dataUrl, diskHit.mimeType);
    return diskHit;
  }

  try {
    let currentUrl = imageUrl;
    let resp: globalThis.Response | null = null;
    for (let hop = 0; hop <= 3; hop++) {
      if (!(await verifyPublicDnsForUrl(currentUrl))) return null;
      const attempt = await fetch(currentUrl, {
        redirect: 'manual',
        headers: {
          Accept: 'image/jpeg,image/png,image/webp,image/avif,image/gif,*/*;q=0.5',
          'User-Agent': 'SmartTeacherAI/1.0 (Educational PPTX Exporter)',
        },
        signal: AbortSignal.timeout(6500),
      });

      if (attempt.status >= 300 && attempt.status < 400) {
        const locationHeader = attempt.headers.get('location');
        if (!locationHeader || hop === 3) return null;
        try {
          const nextUrl = new URL(locationHeader, currentUrl).toString();
          if (!(await verifyPublicDnsForUrl(nextUrl))) return null;
          currentUrl = nextUrl;
          continue;
        } catch {
          return null;
        }
      }

      resp = attempt;
      break;
    }

    if (!resp || !resp.ok) return null;
    if (resp.url && !isSafeExternalMediaUrl(resp.url)) return null;

    const rawMime = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    const supportedIncomingMimes = new Set([
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/avif',
      'image/tiff',
    ]);
    if (!supportedIncomingMimes.has(rawMime)) return null;

    const contentLength = Number(resp.headers.get('content-length') || '0');
    if (contentLength > 6 * 1024 * 1024) return null;

    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 6 * 1024 * 1024) return null;

    let finalBuf: Buffer = Buffer.from(arrayBuf);
    let finalMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    // Convert WebP / AVIF / TIFF to PNG (PowerPoint-native) & downscale oversized images cleanly
    const needsTranscode =
      finalMime === 'image/webp' ||
      finalMime === 'image/avif' ||
      finalMime === 'image/tiff' ||
      finalBuf.length > 1_400_000;

    if (needsTranscode) {
      try {
        const pipeline = sharp(finalBuf, { failOn: 'none' })
          .rotate()
          .resize({
            width: 1400,
            height: 1050,
            fit: 'inside',
            withoutEnlargement: true,
          });

        if (finalMime === 'image/jpeg') {
          finalBuf = await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
          finalMime = 'image/jpeg';
        } else {
          finalBuf = await pipeline.png({ compressionLevel: 8, quality: 90 }).toBuffer();
          finalMime = 'image/png';
        }
      } catch {
        // If sharp fails on a non-PPTX format (e.g. corrupt WebP), safely return null
        if (!['image/jpeg', 'image/png', 'image/gif'].includes(finalMime)) {
          return null;
        }
      }
    }

    const dataUrl = `data:${finalMime};base64,${finalBuf.toString('base64')}`;
    saveImageToMemCache(imageUrl, dataUrl, finalMime);
    void writeDiskCachedImage(imageUrl, finalMime, finalBuf);

    return {
      dataUrl,
      mimeType: finalMime,
    };
  } catch {
    return null;
  }
}

function shouldSlideReceiveExternalPhoto(slide: PresentationSlide, index: number): boolean {
  // Never overwrite a teacher's manually uploaded image, data chart, or data table
  if (slide.imageDataUrl) return false;
  if (slide.chartData && slide.chartData.values?.length >= 2) return false;
  if (slide.tableData && slide.tableData.rows?.length > 0) return false;
  // Give photos to cover + visual/content/concept/warmup/activity/summary/assessment slides
  return (
    index === 0 ||
    slide.layout === 'cover' ||
    slide.layout === 'warmup' ||
    slide.layout === 'objectives' ||
    slide.layout === 'content_split' ||
    slide.layout === 'cards_grid' ||
    slide.layout === 'diagram_flow' ||
    slide.layout === 'activity' ||
    slide.layout === 'quiz' ||
    slide.layout === 'assessment' ||
    slide.layout === 'answer_feedback' ||
    slide.layout === 'summary'
  );
}

/**
 * Automatically enriches an entire presentation deck using AI paragraph-aware visual planning:
 * 1) Reads EVERY slide's title + paragraphs (`bullets`) in one fast AI batch to plan concrete realistic queries
 * 2) Fetches screened, high-relevance real photographs (rejecting diagrams/scans/clipart/culturally mismatched images)
 * 3) Preserves any teacher-uploaded image (`imageDataUrl`) byte-for-byte untouched
 */
export async function autoEnrichSlidesWithExternalMedia(params: {
  slides: PresentationSlide[];
  lessonTitle: string;
  subject: string;
  overwriteExisting?: boolean;
}): Promise<{
  slides: PresentationSlide[];
  matchedIconsCount: number;
  matchedPhotosCount: number;
}> {
  const { slides, lessonTitle, subject, overwriteExisting = false } = params;
  if (!Array.isArray(slides) || slides.length === 0) {
    return { slides: [], matchedIconsCount: 0, matchedPhotosCount: 0 };
  }

  // 1. Run AI batch visual planner (reads EVERY slide's title + bullets/paragraphs) alongside shared pool fetch
  const [aiDeckPlans, deckIconsRes, deckPhotosRes] = await Promise.all([
    planDeckPhotoQueriesWithAi({ slides, lessonTitle, subject }),
    searchExternalIcons({ query: lessonTitle, subject, limit: Math.min(slides.length + 10, 24) }),
    searchExternalPhotos({ query: lessonTitle, subject, limit: Math.min(slides.length + 6, 18) }),
  ]);

  const usedIconIds = new Set<string>();
  const usedPhotoUrls = new Set<string>();

  for (const s of slides) {
    if (!overwriteExisting) {
      if (s.externalIconId) usedIconIds.add(s.externalIconId);
      if (s.imageUrl) usedPhotoUrls.add(s.imageUrl);
    }
  }

  // 2. Fetch tailored, screened real photos & icons per slide using AI paragraph-aware queries
  const targetedIndices = slides.slice(0, 18).map((_, idx) => idx);
  const perSlideIcons = new Map<number, ExternalIconResult[]>();
  const perSlidePhotos = new Map<number, ExternalPhotoResult[]>();

  const BATCH_SIZE = 5;
  for (let i = 0; i < targetedIndices.length; i += BATCH_SIZE) {
    const batch = targetedIndices.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (slideIdx) => {
        const slide = slides[slideIdx];
        const aiPlan = aiDeckPlans.get(slide.id);
        const paragraphContext = `${slide.title || ''} ${(slide.bullets || []).slice(0, 3).join(' ')}`.trim();
        const fallbackQuery = paragraphContext || lessonTitle;

        const wantsIcon = overwriteExisting || !slide.customIconSvg;
        const wantsPhoto =
          shouldSlideReceiveExternalPhoto(slide, slideIdx) &&
          (overwriteExisting || !slide.imageUrl) &&
          (aiPlan ? aiPlan.needsPhoto : true);

        const photoSearchPromise = wantsPhoto
          ? aiPlan?.englishQuery
            ? searchExternalPhotos({
                query: aiPlan.englishQuery,
                subject,
                fallbackTopic: lessonTitle,
                limit: 5,
                rawEnglishQuery: true,
              }).then((r) => r.photos)
            : searchExternalPhotos({
                query: fallbackQuery,
                subject,
                fallbackTopic: lessonTitle,
                limit: 5,
              }).then((r) => r.photos)
          : Promise.resolve([] as ExternalPhotoResult[]);

        const iconSearchPromise = wantsIcon
          ? searchExternalIcons({
              query: aiPlan?.englishQuery || fallbackQuery,
              subject,
              limit: 6,
            }).then((r) => r.icons)
          : Promise.resolve([] as ExternalIconResult[]);

        const [sIcons, sPhotos] = await Promise.all([iconSearchPromise, photoSearchPromise]);
        if (sIcons.length > 0) perSlideIcons.set(slideIdx, sIcons);
        if (sPhotos.length > 0) perSlidePhotos.set(slideIdx, sPhotos);
      })
    );
  }

  let matchedIconsCount = 0;
  let matchedPhotosCount = 0;

  const enrichedSlides = slides.map((slide, idx) => {
    const nextSlide: PresentationSlide = { ...slide };
    const aiPlan = aiDeckPlans.get(slide.id);

    // Assign external topic-matched icon
    if (overwriteExisting || !nextSlide.customIconSvg) {
      const candidates = [...(perSlideIcons.get(idx) || []), ...deckIconsRes.icons];
      const pick =
        candidates.find((c) => !usedIconIds.has(c.id)) ||
        candidates[idx % Math.max(candidates.length, 1)];
      if (pick) {
        usedIconIds.add(pick.id);
        nextSlide.externalIconId = pick.id;
        nextSlide.customIconSvg = pick.svg;
        matchedIconsCount++;
      }
    }

    // Assign realistic paragraph-matched photo (NEVER overwrite teacher's uploaded imageDataUrl!)
    const allowPhoto =
      shouldSlideReceiveExternalPhoto(nextSlide, idx) &&
      (overwriteExisting || !nextSlide.imageUrl) &&
      (aiPlan ? aiPlan.needsPhoto : true);

    if (allowPhoto) {
      const candidates = [...(perSlidePhotos.get(idx) || []), ...deckPhotosRes.photos];
      const pick = candidates.find((p) => !usedPhotoUrls.has(p.url));
      if (pick) {
        usedPhotoUrls.add(pick.url);
        nextSlide.imageUrl = pick.url;
        nextSlide.imageAttribution = pick.attribution;
        // Clear crude SVG cartoon fallback so the real screened photograph displays cleanly
        nextSlide.illustrationSvg = undefined;
        nextSlide.visualAssetId = undefined;
        if (aiPlan?.captionAr) {
          nextSlide.illustrationCaption = aiPlan.captionAr;
        }
        matchedPhotosCount++;
      }
    }

    return nextSlide;
  });

  return {
    slides: enrichedSlides,
    matchedIconsCount,
    matchedPhotosCount,
  };
}

export interface EnrichedFlashcardMediaResult {
  cardId: string;
  imageUrl: string;
  imageAttribution: string;
  captionAr?: string;
}

/**
 * Automatically enriches educational flashcards with unique, screened realistic photographs
 * tailored to each card's Arabic term + definition and aligned with Twelver Shia curricula.
 * Skips any card IDs marked in `skipCardIds` (e.g. cards where the teacher uploaded their own imageDataUrl).
 */
export async function autoEnrichCardsWithRealisticPhotos(params: {
  cards: FlashcardPhotoInput[];
  lessonTitle: string;
  subject: string;
  skipCardIds?: string[];
  existingUrls?: string[];
}): Promise<{
  results: EnrichedFlashcardMediaResult[];
  matchedCount: number;
}> {
  const skipSet = new Set(params.skipCardIds || []);
  const targetCards = (params.cards || []).filter((c) => c.id && !skipSet.has(c.id)).slice(0, 20);
  if (targetCards.length === 0) {
    return { results: [], matchedCount: 0 };
  }

  const [aiPlans, fallbackPoolRes] = await Promise.all([
    planCardsPhotoQueriesWithAi({
      cards: targetCards,
      lessonTitle: params.lessonTitle,
      subject: params.subject,
    }),
    searchExternalPhotos({
      query: params.lessonTitle,
      subject: params.subject,
      limit: Math.min(targetCards.length + 6, 18),
    }),
  ]);

  const usedUrls = new Set<string>(params.existingUrls || []);
  const perCardCandidates = new Map<string, ExternalPhotoResult[]>();

  const BATCH_SIZE = 5;
  for (let i = 0; i < targetCards.length; i += BATCH_SIZE) {
    const batch = targetCards.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (card) => {
        const plan = aiPlans.get(card.id);
        const searchRes = plan?.englishQuery
          ? await searchExternalPhotos({
              query: plan.englishQuery,
              subject: params.subject,
              fallbackTopic: params.lessonTitle,
              limit: 4,
              rawEnglishQuery: true,
            })
          : await searchExternalPhotos({
              query: `${card.term} ${card.definition}`.slice(0, 180),
              subject: params.subject,
              fallbackTopic: params.lessonTitle,
              limit: 4,
            });
        if (searchRes.photos.length > 0) {
          perCardCandidates.set(card.id, searchRes.photos);
        }
      })
    );
  }

  const results: EnrichedFlashcardMediaResult[] = [];
  for (const card of targetCards) {
    const plan = aiPlans.get(card.id);
    const candidates = [...(perCardCandidates.get(card.id) || []), ...fallbackPoolRes.photos];
    const pick = candidates.find((p) => !usedUrls.has(p.url));
    if (pick) {
      usedUrls.add(pick.url);
      results.push({
        cardId: card.id,
        imageUrl: pick.url,
        imageAttribution: pick.attribution,
        captionAr: plan?.captionAr,
      });
    }
  }

  return {
    results,
    matchedCount: results.length,
  };
}

