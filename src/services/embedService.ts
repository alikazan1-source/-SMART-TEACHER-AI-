import type { EmbeddedResourceProvider, InteractiveEmbeddedResource } from '../types/lesson';
import { getAuthHeaders } from './apiClient';

export interface EmbedProviderMeta {
  provider: EmbeddedResourceProvider;
  labelAr: string;
  labelEn: string;
  defaultAspect: '16:9' | '4:3' | 'tall';
  accentColor: string;
  hintAr: string;
  hintEn: string;
}

export const EMBED_PROVIDER_META: Record<EmbeddedResourceProvider, EmbedProviderMeta> = {
  youtube: {
    provider: 'youtube',
    labelAr: 'يوتيوب (YouTube)',
    labelEn: 'YouTube',
    defaultAspect: '16:9',
    accentColor: '#DC2626',
    hintAr: 'يدعم روابط المشاهدة وShorts والروابط المختصرة youtu.be',
    hintEn: 'Supports watch, Shorts, live, and youtu.be links',
  },
  wordwall: {
    provider: 'wordwall',
    labelAr: 'وورد وول (Wordwall)',
    labelEn: 'Wordwall',
    defaultAspect: 'tall',
    accentColor: '#2563EB',
    hintAr: 'يدعم رابط النشاط المباشر أو كود التضمين (Embed) من Wordwall',
    hintEn: 'Supports Wordwall resource links or Embed iframe snippets',
  },
  vimeo: {
    provider: 'vimeo',
    labelAr: 'فيميو (Vimeo)',
    labelEn: 'Vimeo',
    defaultAspect: '16:9',
    accentColor: '#0284C7',
    hintAr: 'مقاطع فيديو تعليمية عالية الجودة',
    hintEn: 'Educational video playback',
  },
  liveworksheets: {
    provider: 'liveworksheets',
    labelAr: 'أوراق عمل تفاعلية (Liveworksheets)',
    labelEn: 'Liveworksheets',
    defaultAspect: 'tall',
    accentColor: '#059669',
    hintAr: 'أوراق عمل تفاعلية تحل مباشرة داخل الدرس',
    hintEn: 'Interactive classroom worksheets',
  },
  learningapps: {
    provider: 'learningapps',
    labelAr: 'تطبيقات تعليمية (LearningApps)',
    labelEn: 'LearningApps',
    defaultAspect: 'tall',
    accentColor: '#7C3AED',
    hintAr: 'تمارين وألعاب تفاعلية تعليمية',
    hintEn: 'Interactive exercises and games',
  },
  genially: {
    provider: 'genially',
    labelAr: 'جينيالي (Genially)',
    labelEn: 'Genially',
    defaultAspect: '16:9',
    accentColor: '#4F46E5',
    hintAr: 'عروض وإنفوجرافيك تفاعلي',
    hintEn: 'Interactive presentations and infographics',
  },
  padlet: {
    provider: 'padlet',
    labelAr: 'بادلت (Padlet)',
    labelEn: 'Padlet',
    defaultAspect: 'tall',
    accentColor: '#DB2777',
    hintAr: 'لوحات مشاركة صفية تعاونية',
    hintEn: 'Collaborative classroom boards',
  },
  google_slides: {
    provider: 'google_slides',
    labelAr: 'عروض Google Slides',
    labelEn: 'Google Slides',
    defaultAspect: '16:9',
    accentColor: '#D97706',
    hintAr: 'شرائح عرض من Google Drive',
    hintEn: 'Embedded slide decks',
  },
  google_forms: {
    provider: 'google_forms',
    labelAr: 'نماذج Google Forms',
    labelEn: 'Google Forms',
    defaultAspect: 'tall',
    accentColor: '#6D28D9',
    hintAr: 'استبيانات وتقييمات فورية',
    hintEn: 'Embedded quizzes and forms',
  },
  canva: {
    provider: 'canva',
    labelAr: 'كانفا (Canva)',
    labelEn: 'Canva',
    defaultAspect: '16:9',
    accentColor: '#0891B2',
    hintAr: 'تصاميم وعروض تعليمية من Canva',
    hintEn: 'Interactive Canva designs',
  },
  geogebra: {
    provider: 'geogebra',
    labelAr: 'جيوجبرا (GeoGebra)',
    labelEn: 'GeoGebra',
    defaultAspect: 'tall',
    accentColor: '#4338CA',
    hintAr: 'رسوم ونماذج رياضية تفاعلية',
    hintEn: 'Interactive math simulations',
  },
  phet: {
    provider: 'phet',
    labelAr: 'محاكاة PhET',
    labelEn: 'PhET Simulation',
    defaultAspect: '16:9',
    accentColor: '#0369A1',
    hintAr: 'تجارب علمية تفاعلية',
    hintEn: 'Interactive science simulations',
  },
  desmos: {
    provider: 'desmos',
    labelAr: 'ديسموس (Desmos)',
    labelEn: 'Desmos',
    defaultAspect: 'tall',
    accentColor: '#15803D',
    hintAr: 'رسوم بيانية ومعادلات تفاعلية',
    hintEn: 'Interactive graphing & math activities',
  },
  h5p: {
    provider: 'h5p',
    labelAr: 'محتوى H5P التفاعلي',
    labelEn: 'H5P Interactive',
    defaultAspect: 'tall',
    accentColor: '#2563EB',
    hintAr: 'أنشطة واختبارات H5P التفاعلية',
    hintEn: 'Interactive H5P activities',
  },
  educaplay: {
    provider: 'educaplay',
    labelAr: 'إديوكابلاي (Educaplay)',
    labelEn: 'Educaplay',
    defaultAspect: 'tall',
    accentColor: '#65A30D',
    hintAr: 'ألعاب ومسابقات تعليمية تفاعلية',
    hintEn: 'Educational games and quizzes',
  },
  quizizz: {
    provider: 'quizizz',
    labelAr: 'كويزز (Quizizz)',
    labelEn: 'Quizizz',
    defaultAspect: 'tall',
    accentColor: '#9333EA',
    hintAr: 'اختبارات تنافسية وأنشطة صفية',
    hintEn: 'Interactive classroom quizzes',
  },
  kahoot: {
    provider: 'kahoot',
    labelAr: 'كاهوت (Kahoot!)',
    labelEn: 'Kahoot!',
    defaultAspect: 'tall',
    accentColor: '#7C3AED',
    hintAr: 'تحديات وأسئلة تفاعلية مباشرة',
    hintEn: 'Live interactive challenges',
  },
  custom: {
    provider: 'custom',
    labelAr: 'رابط تفاعلي مخصّص',
    labelEn: 'Interactive Web Embed',
    defaultAspect: 'tall',
    accentColor: '#0B1F3A',
    hintAr: 'أي رابط آمن (HTTPS) يدعم العرض داخل الصفحة',
    hintEn: 'Any safe HTTPS link that supports embedding',
  },
};

export const QUICK_EMBED_PLATFORM_EXAMPLES: {
  provider: EmbeddedResourceProvider;
  label: string;
  sample: string;
  tipAr: string;
  tipEn: string;
}[] = [
  {
    provider: 'youtube',
    label: 'YouTube',
    sample: 'https://www.youtube.com/watch?v=...',
    tipAr: 'الصق أي رابط فيديو YouTube أو Shorts أو رابط مختصر youtu.be',
    tipEn: 'Paste any YouTube watch, Shorts, or youtu.be URL',
  },
  {
    provider: 'wordwall',
    label: 'Wordwall',
    sample: 'https://wordwall.net/resource/...',
    tipAr: 'الصق رابط نشاط Wordwall العام أو كود التضمين (</> Embed)',
    tipEn: 'Paste a public Wordwall resource link or </> Embed code',
  },
  {
    provider: 'geogebra',
    label: 'GeoGebra / PhET',
    sample: 'https://www.geogebra.org/m/...',
    tipAr: 'روابط المحاكاة العلمية والرياضية من GeoGebra أو PhET أو Desmos',
    tipEn: 'Math & science simulation links from GeoGebra, PhET, or Desmos',
  },
  {
    provider: 'google_slides',
    label: 'Google Slides / Forms',
    sample: 'https://docs.google.com/...',
    tipAr: 'روابط عروض Google Slides أو نماذج الاختبار Google Forms',
    tipEn: 'Links to Google Slides decks or Google Forms quizzes',
  },
  {
    provider: 'padlet',
    label: 'Padlet / Genially',
    sample: 'https://padlet.com/...',
    tipAr: 'لوحات المشاركة Padlet أو العروض التفاعلية Genially أو Canva',
    tipEn: 'Collaborative Padlet boards, Genially, or Canva embeds',
  },
  {
    provider: 'liveworksheets',
    label: 'Liveworksheets / LearningApps',
    sample: 'https://www.liveworksheets.com/...',
    tipAr: 'أوراق عمل Liveworksheets أو تمارين LearningApps وH5P',
    tipEn: 'Liveworksheets, LearningApps, Educaplay, or H5P activities',
  },
];

export type ParsedEmbedResult =
  | {
      ok: true;
      provider: EmbeddedResourceProvider;
      originalUrl: string;
      embedUrl: string;
      aspectRatio: '16:9' | '4:3' | 'tall';
      wordwallResourceId?: string;
      needsWordwallResolution?: boolean;
      warningAr?: string;
      warningEn?: string;
    }
  | {
      ok: false;
      errorAr: string;
      errorEn: string;
    };

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host.startsWith('::ffff:127.') ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  // IPv4 private, loopback, link-local, unspecified, carrier-grade NAT
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

/**
 * Safely extracts a URL from either a direct link or a pasted <iframe> embed snippet.
 * Never renders or trusts raw HTML — only extracts the string inside src="...".
 */
function extractRawUrl(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';

  if (/<iframe\b/i.test(trimmed)) {
    const srcMatch = trimmed.match(/<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const extracted = (srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || '').trim();
    return extracted.replace(/&amp;/g, '&');
  }

  // Allow protocol-relative URLs (e.g. //wordwall.net/embed/...)
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  // If user omitted https:// (e.g. "youtu.be/abc" or "wordwall.net/resource/123"), safely prepend https://
  // ONLY when there is no explicit scheme like javascript:, data:, http:, file:, etc.
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/|$)/.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return trimmed;
}

/**
 * Strictly validates that a URL is a safe public HTTPS URL suitable for an iframe src.
 */
export function isSafeHttpsEmbedUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const candidate = rawUrl.trim();
  if (!candidate || candidate.length > 2048) return false;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function parseYouTubeStartSeconds(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) {
    const n = Number(cleaned);
    return n > 0 && n < 86400 ? n : null;
  }
  const hms = cleaned.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!hms) return null;
  const total = Number(hms[1] || 0) * 3600 + Number(hms[2] || 0) * 60 + Number(hms[3] || 0);
  return total > 0 && total < 86400 ? total : null;
}

/**
 * Parses and normalizes an educational interactive link (or pasted <iframe> snippet)
 * into a safe, embeddable HTTPS URL without needing external redirects.
 */
export function parseInteractiveEmbedUrl(rawInput: string): ParsedEmbedResult {
  const extracted = extractRawUrl(rawInput);
  if (!extracted) {
    return {
      ok: false,
      errorAr: 'يرجى لصق رابط تفاعلي صالح (مثل YouTube أو Wordwall) أو كود التضمين.',
      errorEn: 'Please paste a valid interactive link (e.g. YouTube or Wordwall) or embed code.',
    };
  }

  let url: URL;
  try {
    url = new URL(extracted);
  } catch {
    return {
      ok: false,
      errorAr: 'صيغة الرابط غير صحيحة. تأكد من نسخ الرابط كاملًا بدءًا من https://',
      errorEn: 'Invalid URL format. Please copy the complete https:// link.',
    };
  }

  if (url.protocol !== 'https:') {
    return {
      ok: false,
      errorAr: 'يُسمح فقط بالروابط الآمنة التي تبدأ بـ https:// لحماية المعلم والطلبة.',
      errorEn: 'Only secure https:// links are allowed for classroom safety.',
    };
  }

  if (url.username || url.password || !url.hostname.includes('.') || isPrivateOrLoopbackHost(url.hostname)) {
    return {
      ok: false,
      errorAr: 'هذا العنوان غير مسموح بتضمينه. يرجى استخدام رابط عام من منصة تعليمية موثوقة.',
      errorEn: 'This host cannot be embedded. Please use a public HTTPS educational link.',
    };
  }

  const host = url.hostname.toLowerCase();
  const pathParts = url.pathname.split('/').filter(Boolean);

  // 1. YouTube (watch, youtu.be, shorts, live, embed, playlist)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = pathParts[0] || null;
    } else if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');
    } else if (['embed', 'shorts', 'live', 'v'].includes(pathParts[0] || '')) {
      videoId = pathParts[1] || null;
    }

    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      const startSec = parseYouTubeStartSeconds(url.searchParams.get('start') || url.searchParams.get('t'));
      const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0${
        startSec ? `&start=${startSec}` : ''
      }`;
      return {
        ok: true,
        provider: 'youtube',
        originalUrl: url.toString(),
        embedUrl,
        aspectRatio: '16:9',
      };
    }

    const listId = url.searchParams.get('list');
    if (listId && /^[a-zA-Z0-9_-]{10,64}$/.test(listId)) {
      return {
        ok: true,
        provider: 'youtube',
        originalUrl: url.toString(),
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(listId)}&rel=0`,
        aspectRatio: '16:9',
      };
    }

    return {
      ok: false,
      errorAr: 'لم نتمكن من استخراج معرّف الفيديو من رابط YouTube. يرجى لصق رابط الفيديو المباشر.',
      errorEn: 'Could not extract a valid YouTube video ID from this link.',
    };
  }

  // 2. Wordwall (direct /embed/{hash}, /{lang}/embed/{hash}, or /resource/{numericId} or /{lang}/resource/{numericId})
  if (host === 'wordwall.net' || host === 'www.wordwall.net') {
    const embedMatch = url.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/embed\/([a-zA-Z0-9_-]{6,64})(?:\/|$)/i);
    if (embedMatch) {
      const safeParams = new URLSearchParams();
      for (const key of ['themeId', 'templateId', 'fontStackId', 'ref']) {
        const val = url.searchParams.get(key);
        if (val && /^[a-zA-Z0-9_-]{1,32}$/.test(val)) safeParams.set(key, val);
      }
      const qs = safeParams.toString();
      return {
        ok: true,
        provider: 'wordwall',
        originalUrl: url.toString(),
        embedUrl: `https://wordwall.net/embed/${embedMatch[1]}${qs ? `?${qs}` : ''}`,
        aspectRatio: 'tall',
      };
    }

    const resMatch = url.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:resource|play)\/(\d{1,12})(?:\/|$)/i);
    if (resMatch) {
      const numericId = resMatch[1];
      return {
        ok: true,
        provider: 'wordwall',
        originalUrl: `https://wordwall.net/resource/${numericId}`,
        embedUrl: `https://wordwall.net/embed/resource/${numericId}`,
        aspectRatio: 'tall',
        wordwallResourceId: numericId,
        needsWordwallResolution: true,
      };
    }

    return {
      ok: false,
      errorAr: 'يرجى لصق رابط نشاط Wordwall (مثل wordwall.net/resource/...) أو كود التضمين (Embed).',
      errorEn: 'Please paste a Wordwall activity link or its Embed iframe code.',
    };
  }

  // 3. Vimeo
  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch = url.pathname.match(/(?:\/video)?\/(\d{4,14})(?:\/|$)/);
    if (vimeoMatch) {
      return {
        ok: true,
        provider: 'vimeo',
        originalUrl: url.toString(),
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
        aspectRatio: '16:9',
      };
    }
  }

  // 4. LearningApps
  if (host === 'learningapps.org' || host === 'www.learningapps.org') {
    const appId = url.searchParams.get('v') || (pathParts[0] === 'watch' ? url.searchParams.get('v') : null);
    if (appId && /^[a-zA-Z0-9_-]{4,32}$/.test(appId)) {
      return {
        ok: true,
        provider: 'learningapps',
        originalUrl: url.toString(),
        embedUrl: `https://learningapps.org/watch?v=${encodeURIComponent(appId)}`,
        aspectRatio: 'tall',
      };
    }
    const shortId = pathParts[0];
    if (shortId && /^\d{3,12}$/.test(shortId)) {
      return {
        ok: true,
        provider: 'learningapps',
        originalUrl: url.toString(),
        embedUrl: `https://learningapps.org/watch?app=${shortId}`,
        aspectRatio: 'tall',
      };
    }
  }

  // 5. Liveworksheets
  if (host === 'liveworksheets.com' || host === 'www.liveworksheets.com') {
    return {
      ok: true,
      provider: 'liveworksheets',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: 'tall',
    };
  }

  // 6. Genially
  if (host.endsWith('genial.ly') || host.endsWith('genially.com')) {
    return {
      ok: true,
      provider: 'genially',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: '16:9',
    };
  }

  // 7. Padlet
  if (host === 'padlet.com' || host.endsWith('.padlet.com')) {
    return {
      ok: true,
      provider: 'padlet',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: 'tall',
    };
  }

  // 8. Google Slides & Google Forms
  if (host === 'docs.google.com') {
    if (url.pathname.includes('/presentation/d/')) {
      const presMatch = url.pathname.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
      if (presMatch) {
        return {
          ok: true,
          provider: 'google_slides',
          originalUrl: url.toString(),
          embedUrl: `https://docs.google.com/presentation/d/${presMatch[1]}/embed?start=false&loop=false&delayms=3000`,
          aspectRatio: '16:9',
        };
      }
    }
    if (url.pathname.includes('/forms/d/')) {
      const formUrl = new URL(url.toString());
      formUrl.searchParams.set('embedded', 'true');
      return {
        ok: true,
        provider: 'google_forms',
        originalUrl: url.toString(),
        embedUrl: formUrl.toString(),
        aspectRatio: 'tall',
      };
    }
  }

  // 9. Canva
  if (host === 'canva.com' || host === 'www.canva.com') {
    const canvaUrl = new URL(url.toString());
    if (!canvaUrl.searchParams.has('embed')) {
      canvaUrl.searchParams.set('embed', '');
    }
    return {
      ok: true,
      provider: 'canva',
      originalUrl: url.toString(),
      embedUrl: canvaUrl.toString(),
      aspectRatio: '16:9',
    };
  }

  // 10. GeoGebra
  if (host === 'geogebra.org' || host === 'www.geogebra.org') {
    const geoMatch = url.pathname.match(/^\/(?:m|classic|material\/iframe\/id)\/([a-zA-Z0-9_-]+)/);
    if (geoMatch) {
      return {
        ok: true,
        provider: 'geogebra',
        originalUrl: url.toString(),
        embedUrl: `https://www.geogebra.org/material/iframe/id/${geoMatch[1]}/width/900/height/540/border/888888/sfsb/true/smb/false/stb/false/stbh/false/ai/false/asb/false/sri/false/rc/false/ld/false/sdz/true/ctl/false`,
        aspectRatio: 'tall',
      };
    }
  }

  // 11. PhET Simulations
  if (host === 'phet.colorado.edu') {
    return {
      ok: true,
      provider: 'phet',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: '16:9',
    };
  }

  // 12. Desmos Graphing / Classroom
  if (host === 'desmos.com' || host === 'www.desmos.com' || host === 'teacher.desmos.com' || host === 'student.desmos.com') {
    const desmosUrl = new URL(url.toString());
    if (desmosUrl.pathname.startsWith('/calculator/') && !desmosUrl.searchParams.has('embed')) {
      desmosUrl.searchParams.set('embed', '');
    }
    return {
      ok: true,
      provider: 'desmos',
      originalUrl: url.toString(),
      embedUrl: desmosUrl.toString(),
      aspectRatio: 'tall',
    };
  }

  // 13. H5P Interactive Content
  if (host === 'h5p.org' || host === 'www.h5p.org' || host.endsWith('.h5p.com')) {
    const h5pNodeMatch = url.pathname.match(/^\/node\/(\d{1,12})(?:\/|$)/);
    const embedUrl = h5pNodeMatch
      ? `https://h5p.org/h5p/embed/${h5pNodeMatch[1]}`
      : url.toString();
    return {
      ok: true,
      provider: 'h5p',
      originalUrl: url.toString(),
      embedUrl,
      aspectRatio: 'tall',
    };
  }

  // 14. Educaplay
  if (host === 'educaplay.com' || host === 'www.educaplay.com') {
    return {
      ok: true,
      provider: 'educaplay',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: 'tall',
    };
  }

  // 15. Quizizz & Kahoot
  if (host === 'quizizz.com' || host.endsWith('.quizizz.com')) {
    return {
      ok: true,
      provider: 'quizizz',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: 'tall',
    };
  }

  if (host === 'kahoot.it' || host.endsWith('.kahoot.it')) {
    return {
      ok: true,
      provider: 'kahoot',
      originalUrl: url.toString(),
      embedUrl: url.toString(),
      aspectRatio: 'tall',
    };
  }

  // 16. Generic safe HTTPS embed
  return {
    ok: true,
    provider: 'custom',
    originalUrl: url.toString(),
    embedUrl: url.toString(),
    aspectRatio: 'tall',
    warningAr: 'تأكد من أن الموقع المستهدف يسمح بالعرض المضمّن داخل صفحة أخرى.',
    warningEn: 'Ensure the target site allows embedding inside another page.',
  };
}

/**
 * Full async resolver: parses any interactive link and, for standard Wordwall
 * resource URLs (wordwall.net/resource/{id}), automatically resolves the official
 * Wordwall embed hash via the server oEmbed helper.
 */
export async function resolveInteractiveEmbedResource(params: {
  rawUrl: string;
  customTitle?: string;
  description?: string;
  aspectRatio?: '16:9' | '4:3' | 'tall';
  placement?: 'dedicated' | 'opening' | 'stage';
  targetStageId?: string;
  isRtl?: boolean;
}): Promise<
  | { ok: true; resource: InteractiveEmbeddedResource; warning?: string }
  | { ok: false; error: string }
> {
  const isRtl = params.isRtl !== false;
  const parsed = parseInteractiveEmbedUrl(params.rawUrl);
  if (!parsed.ok) {
    return { ok: false, error: isRtl ? parsed.errorAr : parsed.errorEn };
  }

  let finalEmbedUrl = parsed.embedUrl;
  let autoTitle = '';
  let warning = isRtl ? parsed.warningAr : parsed.warningEn;

  if (parsed.needsWordwallResolution && parsed.wordwallResourceId) {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/embed/resolve-wordwall', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ resourceId: parsed.wordwallResourceId }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as { embedUrl?: string; title?: string };
        if (data.embedUrl && isSafeHttpsEmbedUrl(data.embedUrl)) {
          finalEmbedUrl = data.embedUrl;
          if (typeof data.title === 'string') autoTitle = data.title.trim();
        }
      } else {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          error:
            errBody.error ||
            (isRtl
              ? 'تعذر تحويل رابط Wordwall تلقائيًا (قد يكون النشاط خاصًا). يرجى نسخ كود التضمين (</> Embed) من Wordwall ولصقه هنا مباشرة.'
              : 'Could not resolve this Wordwall link automatically. Please copy the </> Embed iframe code from Wordwall and paste it here.'),
        };
      }
    } catch {
      return {
        ok: false,
        error: isRtl
          ? 'تعذر الاتصال بخدمة تحويل رابط Wordwall. يمكنك نسخ كود التضمين (</> Embed) من Wordwall ولصقه هنا مباشرة.'
          : 'Could not reach the Wordwall resolver. Please paste the </> Embed iframe code from Wordwall directly.',
      };
    }
  }

  const meta = EMBED_PROVIDER_META[parsed.provider];
  const title =
    params.customTitle?.trim() ||
    autoTitle ||
    (isRtl ? `نشاط تفاعلي — ${meta.labelAr}` : `Interactive Resource — ${meta.labelEn}`);

  const placement = params.placement || 'dedicated';
  const targetStageId = placement === 'stage' && params.targetStageId ? params.targetStageId : undefined;

  const resource: InteractiveEmbeddedResource = {
    id: `embed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: title.slice(0, 140),
    description: params.description?.trim().slice(0, 320) || undefined,
    originalUrl: parsed.originalUrl,
    embedUrl: finalEmbedUrl,
    provider: parsed.provider,
    aspectRatio: params.aspectRatio || parsed.aspectRatio,
    placement: targetStageId ? 'stage' : placement === 'opening' ? 'opening' : 'dedicated',
    ...(targetStageId ? { targetStageId } : {}),
    addedAt: new Date().toISOString(),
  };

  return { ok: true, resource, warning };
}
