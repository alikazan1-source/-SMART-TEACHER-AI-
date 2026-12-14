import type {
  EducationalReel,
  EducationalReelScene,
  LessonProject,
  ReelAmbientBedId,
  ReelAspectRatio,
  ReelLayoutTemplateId,
  ReelResolutionPreset,
  ReelStyleTone,
  ReelTransitionStyle,
  ReelVisualTheme,
  ReelVoiceName,
} from '../types/lesson';
import { OFFICIAL_ASSOCIATION_LOGO_PATH } from './competitionPdfExporter';
import { scheduleAmbientBedWithAutoDucking } from './reelAmbientAudio';
import { enforceTwelverSalutationDeep } from './islamicSalutationGuard';

export const REEL_CANVAS_WIDTH = 720;
export const REEL_CANVAS_HEIGHT = 1280;

export interface ResolvedReelDimensions {
  width: number;
  height: number;
  logicalW: number;
  logicalH: number;
  scaleX: number;
  scaleY: number;
  aspectRatio: ReelAspectRatio;
  resolution: ReelResolutionPreset;
}

/**
 * Resolves exact export/preview pixel dimensions and logical drawing coordinates
 * for 9:16 (Vertical Reels), 1:1 (Square), and 16:9 (Widescreen) at 1080p or 720p.
 */
export function resolveReelCanvasDimensions(
  aspectRatio: ReelAspectRatio = '9:16',
  resolution: ReelResolutionPreset = '1080p'
): ResolvedReelDimensions {
  const isHd = resolution === '1080p';
  if (aspectRatio === '1:1') {
    const width = isHd ? 1080 : 720;
    const height = isHd ? 1080 : 720;
    const logicalW = 900;
    const logicalH = 900;
    return {
      width,
      height,
      logicalW,
      logicalH,
      scaleX: width / logicalW,
      scaleY: height / logicalH,
      aspectRatio,
      resolution,
    };
  }
  if (aspectRatio === '16:9') {
    const width = isHd ? 1920 : 1280;
    const height = isHd ? 1080 : 720;
    const logicalW = 1280;
    const logicalH = 720;
    return {
      width,
      height,
      logicalW,
      logicalH,
      scaleX: width / logicalW,
      scaleY: height / logicalH,
      aspectRatio,
      resolution,
    };
  }
  // Default 9:16 Vertical
  const width = isHd ? 1080 : 720;
  const height = isHd ? 1920 : 1280;
  const logicalW = 720;
  const logicalH = 1280;
  return {
    width,
    height,
    logicalW,
    logicalH,
    scaleX: width / logicalW,
    scaleY: height / logicalH,
    aspectRatio: '9:16',
    resolution,
  };
}

/**
 * Computes the currently active word index for synced karaoke-style caption highlighting.
 */
export function computeKaraokeWordIndex(text: string, sceneProgress: number): number {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return -1;
  // Active speaking spans roughly 8% -> 92% of scene duration
  const normalized = Math.max(0, Math.min(1, (sceneProgress - 0.06) / 0.86));
  return Math.min(words.length - 1, Math.floor(normalized * words.length));
}

export interface ReelThemePalette {
  id: ReelVisualTheme;
  labelAr: string;
  labelEn: string;
  bgTop: string;
  bgBottom: string;
  glowColor: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textSecondary: string;
  cardBg: string;
  cardBorder: string;
  badgeBg: string;
  badgeText: string;
  motifColor: string;
  swatch: string;
}

export const REEL_THEMES: Record<ReelVisualTheme, ReelThemePalette> = {
  royal_navy: {
    id: 'royal_navy',
    labelAr: 'الأزرق الملكي والذهب',
    labelEn: 'Royal Navy & Gold',
    bgTop: '#07152B',
    bgBottom: '#122E57',
    glowColor: 'rgba(216, 186, 117, 0.22)',
    accent: '#DFC078',
    accentSoft: 'rgba(223, 192, 120, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#DCE6F5',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(223, 192, 120, 0.34)',
    badgeBg: 'rgba(223, 192, 120, 0.2)',
    badgeText: '#F5DFA4',
    motifColor: 'rgba(223, 192, 120, 0.08)',
    swatch: '#0B1F3A',
  },
  emerald_heritage: {
    id: 'emerald_heritage',
    labelAr: 'الأخضر التراثي الإسلامي',
    labelEn: 'Islamic Emerald',
    bgTop: '#05271E',
    bgBottom: '#0E4C3B',
    glowColor: 'rgba(224, 192, 112, 0.2)',
    accent: '#E3C374',
    accentSoft: 'rgba(227, 195, 116, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#D8F1E7',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(227, 195, 116, 0.35)',
    badgeBg: 'rgba(227, 195, 116, 0.22)',
    badgeText: '#F8E3A8',
    motifColor: 'rgba(227, 195, 116, 0.09)',
    swatch: '#0B4635',
  },
  warm_parchment: {
    id: 'warm_parchment',
    labelAr: 'الورقي الهادئ الدافئ',
    labelEn: 'Warm Parchment',
    bgTop: '#FBF7EE',
    bgBottom: '#EFE4CE',
    glowColor: 'rgba(181, 138, 44, 0.14)',
    accent: '#A57B24',
    accentSoft: 'rgba(165, 123, 36, 0.12)',
    textPrimary: '#0B1F3A',
    textSecondary: '#33465E',
    cardBg: 'rgba(255, 255, 255, 0.82)',
    cardBorder: 'rgba(165, 123, 36, 0.32)',
    badgeBg: 'rgba(11, 31, 58, 0.09)',
    badgeText: '#0B1F3A',
    motifColor: 'rgba(165, 123, 36, 0.09)',
    swatch: '#E9D9B8',
  },
  midnight_gold: {
    id: 'midnight_gold',
    labelAr: 'الليلي الفاخر والذهب',
    labelEn: 'Midnight Obsidian',
    bgTop: '#0B0F1A',
    bgBottom: '#1C2438',
    glowColor: 'rgba(242, 201, 107, 0.18)',
    accent: '#F2C96B',
    accentSoft: 'rgba(242, 201, 107, 0.14)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    cardBg: 'rgba(255, 255, 255, 0.06)',
    cardBorder: 'rgba(242, 201, 107, 0.32)',
    badgeBg: 'rgba(242, 201, 107, 0.18)',
    badgeText: '#FCE3A4',
    motifColor: 'rgba(242, 201, 107, 0.07)',
    swatch: '#161E31',
  },
  ocean_teal: {
    id: 'ocean_teal',
    labelAr: 'الفيروزي البحري واللؤلؤي',
    labelEn: 'Ocean Teal & Pearl',
    bgTop: '#062C3C',
    bgBottom: '#0E5B6F',
    glowColor: 'rgba(103, 232, 249, 0.2)',
    accent: '#67E8F9',
    accentSoft: 'rgba(103, 232, 249, 0.16)',
    textPrimary: '#FFFFFF',
    textSecondary: '#E0F7FA',
    cardBg: 'rgba(255, 255, 255, 0.09)',
    cardBorder: 'rgba(103, 232, 249, 0.34)',
    badgeBg: 'rgba(103, 232, 249, 0.18)',
    badgeText: '#CFFAFE',
    motifColor: 'rgba(103, 232, 249, 0.09)',
    swatch: '#0B4A5D',
  },
  burgundy_academic: {
    id: 'burgundy_academic',
    labelAr: 'العنّابي الأكاديمي والذهبي',
    labelEn: 'Academic Burgundy',
    bgTop: '#320B17',
    bgBottom: '#651A30',
    glowColor: 'rgba(244, 198, 122, 0.2)',
    accent: '#F4C67A',
    accentSoft: 'rgba(244, 198, 122, 0.16)',
    textPrimary: '#FFFDFB',
    textSecondary: '#FCE7EC',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(244, 198, 122, 0.36)',
    badgeBg: 'rgba(244, 198, 122, 0.2)',
    badgeText: '#FDE8C4',
    motifColor: 'rgba(244, 198, 122, 0.08)',
    swatch: '#59162B',
  },
};

export interface ReelLayoutTemplateMeta {
  id: ReelLayoutTemplateId;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}

export const REEL_LAYOUT_TEMPLATES: readonly ReelLayoutTemplateMeta[] = [
  {
    id: 'editorial_classic',
    labelAr: 'كلاسيكي مؤطّر',
    labelEn: 'Editorial Classic',
    descAr: 'بطاقة مركزية أنيقة مع شارة علوية وفاصل ذهبي متوازن',
    descEn: 'Balanced centered glass card with crest badge and accent bar',
  },
  {
    id: 'split_magazine',
    labelAr: 'مجلة تعليمية حديثة',
    labelEn: 'Split Magazine',
    descAr: 'شريط عنوان بارز مع ترقيم تحريري ضخم وبطاقة محتوى منقسمة',
    descEn: 'Bold upper editorial band with oversized index and asymmetric card',
  },
  {
    id: 'arch_heritage',
    labelAr: 'قوس تراثي إسلامي',
    labelEn: 'Islamic Arch',
    descAr: 'إطار قوس إسلامي مدبّب يحيط بالمشهد بزخرفة هندسية مهيبة',
    descEn: 'Ornamental pointed Islamic arch frame enclosing the lesson scene',
  },
  {
    id: 'minimal_chalkboard',
    labelAr: 'سبورة صفية عصرية',
    labelEn: 'Smart Classroom Board',
    descAr: 'شبكة سبورة دقيقة بخطوط مسطرة وإطار زوايا هندسي واضح',
    descEn: 'Subtle classroom grid lines with framed corner brackets and ruled title',
  },
  {
    id: 'bold_cinema',
    labelAr: 'سينمائي تفاعلي',
    labelEn: 'Bold Cinema',
    descAr: 'عنوان ضخم في بؤرة الإضاءة مع شريط ترجمة سفلي احترافي',
    descEn: 'Dramatic kinetic headline spotlight paired with a lower-third caption strip',
  },
  {
    id: 'flash_quiz_cards',
    labelAr: 'بطاقات سريعة متدرجة',
    labelEn: 'Layered Flash Cards',
    descAr: 'بطاقات متراكبة بعمق بصري وشريط جانبي ملوّن لسرعة الفهم',
    descEn: 'Stacked depth cards with bold side accent stripe and floating keyword strip',
  },
  {
    id: 'story_wisdom',
    labelAr: 'قصة وعبرة',
    labelEn: 'Story & Moral Wisdom',
    descAr: 'إطار مخطوطة تربوية دافئة يبرز القصة ويختم بشريط العبرة المستفادة',
    descEn: 'Warm illuminated scroll layout highlighting narrative and moral takeaway',
  },
  {
    id: 'quiz_countdown_30s',
    labelAr: 'تحدّي 30 ثانية (عدّاد)',
    labelEn: '30s Countdown Challenge',
    descAr: 'عدّاد دائري تفاعلي للتفكير مع كشف الإجابة الصحيحة في نهاية المشهد',
    descEn: 'Interactive circular countdown ring with animated answer reveal at the end',
  },
  {
    id: 'three_facts_compare',
    labelAr: '3 حقائق / مقارنة بصرية',
    labelEn: '3 Facts & Visual Compare',
    descAr: 'بطاقات مرقّمة تظهر تدريجيًا لعرض 3 حقائق مركّزة أو مقارنة واضحة',
    descEn: 'Staggered numbered insight cards presenting 3 crisp facts or comparisons',
  },
] as const;

export const REEL_TRANSITIONS: readonly {
  id: ReelTransitionStyle;
  labelAr: string;
  labelEn: string;
}[] = [
  { id: 'crossfade', labelAr: 'تلاشي سينمائي ناعم', labelEn: 'Smooth Crossfade' },
  { id: 'slide_rtl', labelAr: 'انزلاق عربي سلس', labelEn: 'RTL Smooth Slide' },
  { id: 'zoom_reveal', labelAr: 'تكبير تدريجي أنيق', labelEn: 'Zoom Reveal' },
  { id: 'none', labelAr: 'انتقال مباشر سريع', labelEn: 'Direct Cut' },
] as const;

const RECENT_REEL_STYLES_KEY = 'smart_teacher_recent_reel_styles_v1';

/**
 * Picks a genuinely fresh Reel layout template & visual palette pair while avoiding recent repetitions.
 */
export function pickNextFreshReelStyle(
  currentLayout?: ReelLayoutTemplateId,
  currentTheme?: ReelVisualTheme
): { layoutTemplate: ReelLayoutTemplateId; visualTheme: ReelVisualTheme } {
  const allLayouts = REEL_LAYOUT_TEMPLATES.map((t) => t.id);
  const allThemes = Object.keys(REEL_THEMES) as ReelVisualTheme[];

  let recent: string[] = [];
  try {
    const raw = window.localStorage.getItem(RECENT_REEL_STYLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) recent = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // ignore storage restrictions
  }

  const freshLayouts = allLayouts.filter((l) => l !== currentLayout && !recent.slice(0, 3).includes(`L:${l}`));
  const layoutPool = freshLayouts.length > 0 ? freshLayouts : allLayouts.filter((l) => l !== currentLayout);
  const nextLayout = layoutPool[Math.floor(Math.random() * layoutPool.length)] || allLayouts[0];

  const freshThemes = allThemes.filter((t) => t !== currentTheme && !recent.slice(0, 3).includes(`T:${t}`));
  const themePool = freshThemes.length > 0 ? freshThemes : allThemes.filter((t) => t !== currentTheme);
  const nextTheme = themePool[Math.floor(Math.random() * themePool.length)] || allThemes[0];

  try {
    const updated = [`L:${nextLayout}`, `T:${nextTheme}`, ...recent].slice(0, 10);
    window.localStorage.setItem(RECENT_REEL_STYLES_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }

  return { layoutTemplate: nextLayout, visualTheme: nextTheme };
}

export const REEL_TONES: { id: ReelStyleTone; labelAr: string; labelEn: string; descAr: string }[] = [
  {
    id: 'storytelling',
    labelAr: 'قصصي تربوي',
    labelEn: 'Storytelling',
    descAr: 'يربط الدرس بحياة الطالب بأسلوب دافئ ومشوّق',
  },
  {
    id: 'inspiring',
    labelAr: 'قيمي وإلهامي',
    labelEn: 'Value-Driven',
    descAr: 'يركّز على القيم الأخلاقية والإيمانية في الدرس',
  },
  {
    id: 'summary',
    labelAr: 'ملخّص سريع',
    labelEn: 'Rapid Summary',
    descAr: 'مراجعة مركّزة لأهم نقاط الدرس قبل الاختبار',
  },
  {
    id: 'question_hook',
    labelAr: 'سؤال وتشويق',
    labelEn: 'Curiosity Hook',
    descAr: 'يبدأ بسؤال ذكي مثير للفضول ويجيب عنه تدريجيًا',
  },
];

export const REEL_VOICES: { id: ReelVoiceName; labelAr: string; labelEn: string }[] = [
  { id: 'Kore', labelAr: 'صوت تربوي دافئ (Kore)', labelEn: 'Warm Educator (Kore)' },
  { id: 'Charon', labelAr: 'صوت وقور وواضح (Charon)', labelEn: 'Dignified & Clear (Charon)' },
  { id: 'Zephyr', labelAr: 'صوت سلس ومتزن (Zephyr)', labelEn: 'Smooth & Balanced (Zephyr)' },
  { id: 'Puck', labelAr: 'صوت حيوي ومشوّق (Puck)', labelEn: 'Upbeat & Engaging (Puck)' },
  { id: 'Fenrir', labelAr: 'صوت جهوري رصين (Fenrir)', labelEn: 'Deep & Steady (Fenrir)' },
];

export function buildLocalFallbackReel(
  project: LessonProject,
  tone: ReelStyleTone = 'storytelling',
  visualTheme: ReelVisualTheme = 'royal_navy',
  voiceName: ReelVoiceName = 'Kore',
  layoutTemplate: ReelLayoutTemplateId = 'editorial_classic'
): EducationalReel {
  const isRtl = project.language !== 'en';
  const objectives = (project.lessonPlan?.objectives || []).map((o) => o.text).filter(Boolean);
  const stages = (project.lessonPlan?.contentStages || []).slice(0, 3);
  const concepts = (project.analysis?.concepts || []).map((c) => c.term).filter(Boolean).slice(0, 4);
  const hook =
    project.lessonPlan?.warmUp?.hook ||
    project.interactiveLesson?.openingScreen?.hookQuestion ||
    (isRtl ? `هل تساءلت يومًا عن أسرار درس «${project.title}»؟` : `Ready to explore "${project.title}" in under a minute?`);

  const scenes: EducationalReelScene[] = [
    {
      id: 'scene_1',
      kind: 'hook',
      badge: isRtl ? 'سؤال البداية' : 'Opening Hook',
      headline: project.title,
      caption: hook,
      narration: isRtl
        ? `أهلاً بكم أعزائي الطلبة! ${hook} في ستين ثانية نأخذكم في ملخّص تربوي شيّق لأهم مفاهيم درس ${project.title}.`
        : `Welcome students! ${hook} In 60 seconds, let us explore the core ideas of ${project.title}.`,
      durationSeconds: 10,
      highlightKeyword: project.subject,
      visualPrompt: `Cinematic vertical 9:16 opening shot of an inspiring sunlit modern study desk with open illuminated books representing "${project.title}", warm golden morning rays, gentle camera push-in, shallow depth of field, no text.`,
    },
    {
      id: 'scene_2',
      kind: 'overview',
      badge: isRtl ? 'لمحة عن الدرس' : 'Lesson Overview',
      headline: isRtl ? 'ماذا سنتعلّم في هذا الدرس؟' : 'What Will We Learn?',
      caption:
        objectives[0] ||
        project.analysis?.summary?.slice(0, 150) ||
        (isRtl ? `فهم المحاور الأساسية والقيم التربوية في درس ${project.title}.` : `Understanding the core concepts of ${project.title}.`),
      narration: isRtl
        ? `في درس اليوم من مادة ${project.subject}، سنتعرف معًا على: ${objectives.slice(0, 2).join('، و') || project.title}.`
        : `In today's ${project.subject} lesson, we focus on ${objectives.slice(0, 2).join(' and ') || project.title}.`,
      durationSeconds: 10,
      highlightKeyword: project.grade || project.stage || undefined,
      visualPrompt: `Cinematic vertical 9:16 educational overview scene illustrating "${project.subject}" with serene geometric light patterns, warm navy and gold ambiance, smooth gliding camera motion, no text.`,
    },
  ];

  stages.slice(0, 2).forEach((st, idx) => {
    scenes.push({
      id: `scene_${scenes.length + 1}`,
      kind: 'key_point',
      badge: isRtl ? `المحور الأساسي ${idx + 1}` : `Key Idea ${idx + 1}`,
      headline: st.title,
      caption: (st.keyPoints?.[0] || st.summary || '').slice(0, 160),
      narration: isRtl
        ? `من أبرز محاور الدرس: ${st.title}. ${(st.summary || st.keyPoints?.[0] || '').slice(0, 200)}`
        : `A key part of our lesson is ${st.title}. ${(st.summary || '').slice(0, 200)}`,
      durationSeconds: 10,
      highlightKeyword: concepts[idx] || undefined,
      visualPrompt: `Cinematic vertical 9:16 symbolic educational b-roll visualizing "${st.title}" in ${project.subject}, calm studio lighting, subtle floating dust motes, graceful slow motion, no text.`,
    });
  });

  scenes.push({
    id: `scene_${scenes.length + 1}`,
    kind: 'value',
    badge: isRtl ? 'قيمة تربوية وتفكير' : 'Reflection & Value',
    headline: isRtl ? 'كيف نطبّق الدرس في حياتنا؟' : 'How Do We Apply This?',
    caption:
      objectives[objectives.length - 1] ||
      (isRtl ? 'التأمل الواعي والعمل بما نتعلمه يصنع الأثر الحقيقي في سلوكنا اليومي.' : 'Applying what we learn creates lasting positive impact.'),
    narration: isRtl
      ? `تذكّروا دائمًا أن العلم يثمر بالعمل؛ فكّر في موقف من يومك يمكنك فيه تطبيق ما تعلّمناه من درس ${project.title}.`
      : `Remember that knowledge shines through practice. Think of one way to apply ${project.title} today.`,
    durationSeconds: 10,
    highlightKeyword: concepts[2] || (isRtl ? 'قيمة عملية' : 'Real-life Value'),
    visualPrompt: `Cinematic vertical 9:16 reflective classroom and nature montage symbolizing real-life positive impact and wisdom, golden hour light, peaceful atmosphere, no text.`,
  });

  const cta = isRtl
    ? 'راجع الدرس الآن وجرّب المسابقة التفاعلية في المنصة!'
    : 'Review the lesson and try the interactive quiz now!';

  scenes.push({
    id: `scene_${scenes.length + 1}`,
    kind: 'outro',
    badge: isRtl ? 'خاتمة الدرس' : 'Lesson Wrap-Up',
    headline: isRtl ? 'أحسنت المتابعة!' : 'Great Job Watching!',
    caption: cta,
    narration: isRtl
      ? `هذه كانت لمحتنا السريعة عن درس ${project.title}. ${cta}`
      : `That was our quick overview of ${project.title}. ${cta}`,
    durationSeconds: 10,
    highlightKeyword: isRtl ? 'جمعية التعليم الديني الإسلامي' : project.subject,
    visualPrompt: `Cinematic vertical 9:16 uplifting closing shot with warm golden bokeh and calm architectural arches fading gently, refined educational tone, no text.`,
  });

  return {
    id: `reel_local_${Date.now()}`,
    title: project.title,
    subtitle: [project.subject, project.grade].filter(Boolean).join(' · '),
    tone,
    visualTheme,
    layoutTemplate,
    voiceName,
    targetAudience: project.grade || project.stage || (isRtl ? 'الطلبة' : 'Students'),
    coreConcepts:
      concepts.length > 0
        ? concepts
        : stages.map((st) => st.title).filter(Boolean).slice(0, 4),
    targetDurationSeconds: 60,
    scenes,
    closingCallToAction: cta,
    socialCaption: isRtl
      ? `لمحة تربوية سريعة (60 ثانية) عن درس «${project.title}» (${project.subject}${project.grade ? ` — ${project.grade}` : ''}). شاهد الفيديو وشاركنا إجابتك!`
      : `60-second educational summary of "${project.title}" (${project.subject}). Watch and share your thoughts!`,
    hashtags: isRtl
      ? ['#التعليم_الديني', '#فيديو_تربوي', `#${project.subject.replace(/\s+/g, '_')}`, '#لمحة_درس']
      : ['#EducationalReel', '#LessonOverview', '#SmartTeacher'],
    showOfficialBranding: true,
    createdAt: new Date().toISOString(),
  };
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null;
export function loadOfficialLogoImage(): Promise<HTMLImageElement | null> {
  if (!cachedLogoPromise) {
    cachedLogoPromise = loadImageFromUrl(OFFICIAL_ASSOCIATION_LOGO_PATH);
  }
  return cachedLogoPromise;
}

const imageUrlCache = new Map<string, Promise<HTMLImageElement | null>>();
/**
 * Loads an image URL or user-uploaded DataURL verbatim into an HTMLImageElement
 * without altering, re-encoding, or mutating the image bytes.
 */
export function loadImageFromUrl(src?: string | null): Promise<HTMLImageElement | null> {
  const clean = (src || '').trim();
  if (!clean) return Promise.resolve(null);
  const existing = imageUrlCache.get(clean);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (!clean.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = clean;
  });
  imageUrlCache.set(clean, promise);
  return promise;
}

/**
 * Draws an image with aspect-preserving contain fit inside a target box
 * so user-uploaded logos or photos are never stretched or distorted.
 */
function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const ratio = Math.min(w / iw, h / ih);
  const dw = iw * ratio;
  const dh = ih * ratio;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

/**
 * Draws a per-scene background image with subtle Ken Burns zoom & gentle pan
 * preserving the original image aspect ratio (no stretching) plus protective scrim.
 */
function drawKenBurnsBackground(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  W: number,
  H: number,
  sceneProgress: number,
  isLightTheme: boolean
) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const baseScale = Math.max(W / iw, H / ih);
  const zoom = 1 + 0.075 * Math.max(0, Math.min(1, sceneProgress));
  const dw = iw * baseScale * zoom;
  const dh = ih * baseScale * zoom;
  const panX = (sceneProgress - 0.5) * -18;
  const panY = (sceneProgress - 0.5) * -12;
  const dx = (W - dw) / 2 + panX;
  const dy = (H - dh) / 2 + panY;

  ctx.save();
  ctx.drawImage(img, dx, dy, dw, dh);

  // Protective contrast scrim so Arabic typography stays razor-sharp
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  if (isLightTheme) {
    scrim.addColorStop(0, 'rgba(251, 247, 238, 0.80)');
    scrim.addColorStop(0.5, 'rgba(251, 247, 238, 0.70)');
    scrim.addColorStop(1, 'rgba(239, 228, 206, 0.86)');
  } else {
    scrim.addColorStop(0, 'rgba(7, 15, 32, 0.72)');
    scrim.addColorStop(0.45, 'rgba(7, 15, 32, 0.58)');
    scrim.addColorStop(1, 'rgba(7, 15, 32, 0.84)');
  }
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/**
 * Draws wrapped caption lines with optional synced Karaoke word-by-word highlighting
 * (supporting both RTL Arabic and LTR English cleanly).
 */
function drawCaptionLinesWithOptionalKaraoke(params: {
  ctx: CanvasRenderingContext2D;
  lines: string[];
  fullCaption: string;
  anchorX: number;
  startY: number;
  lineHeight: number;
  align: 'center' | 'right' | 'left';
  isRtl: boolean;
  karaokeEnabled: boolean;
  sceneProgress: number;
  baseColor: string;
  accentColor: string;
  pillFill: string;
}) {
  const {
    ctx,
    lines,
    fullCaption,
    anchorX,
    startY,
    lineHeight,
    align,
    isRtl,
    karaokeEnabled,
    sceneProgress,
    baseColor,
    accentColor,
    pillFill,
  } = params;

  if (!karaokeEnabled) {
    ctx.fillStyle = baseColor;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    lines.forEach((line, idx) => {
      ctx.fillText(line, anchorX, startY + idx * lineHeight);
    });
    return;
  }

  const activeWordGlobalIdx = computeKaraokeWordIndex(fullCaption, sceneProgress);
  const spaceW = ctx.measureText(' ').width || 8;
  let runningWordIdx = 0;

  ctx.textBaseline = 'middle';
  lines.forEach((line, lineIdx) => {
    const lineWords = line.split(/\s+/).filter(Boolean);
    const y = startY + lineIdx * lineHeight;
    const widths = lineWords.map((w) => ctx.measureText(w).width);
    const totalLineW = widths.reduce((a, b) => a + b, 0) + Math.max(0, lineWords.length - 1) * spaceW;

    let cursorX: number;
    if (isRtl) {
      if (align === 'center') cursorX = anchorX + totalLineW / 2;
      else if (align === 'right') cursorX = anchorX;
      else cursorX = anchorX + totalLineW;
    } else {
      if (align === 'center') cursorX = anchorX - totalLineW / 2;
      else if (align === 'left') cursorX = anchorX;
      else cursorX = anchorX - totalLineW;
    }

    lineWords.forEach((word, wIdx) => {
      const wWidth = widths[wIdx];
      const globalIdx = runningWordIdx;
      runningWordIdx += 1;

      const isActive = globalIdx === activeWordGlobalIdx;
      const isSpoken = globalIdx < activeWordGlobalIdx;

      const drawLeft = isRtl ? cursorX - wWidth : cursorX;
      if (isActive) {
        ctx.save();
        ctx.fillStyle = pillFill;
        drawRoundedRect(ctx, drawLeft - 6, y - lineHeight * 0.42, wWidth + 12, lineHeight * 0.84, 10);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = isActive ? accentColor : isSpoken ? baseColor : baseColor;
      ctx.globalAlpha = isActive ? 1 : isSpoken ? 0.96 : 0.62;
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillText(word, isRtl ? cursorX : cursorX, y);
      ctx.globalAlpha = 1;

      cursorX = isRtl ? cursorX - wWidth - spaceW : cursorX + wWidth + spaceW;
    });
  });
}

/**
 * Splits caption text into 2–3 structured fact bullets for the 3-Facts / Visual Compare template.
 */
function parseStructuredFacts(caption: string, fallbackHeadline: string): string[] {
  const raw = (caption || '').trim();
  if (!raw) return [fallbackHeadline];
  const byBreak = raw
    .split(/\n+|\s*[|•✦❖]\s*|\s+·\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byBreak.length >= 2) return byBreak.slice(0, 3);
  const bySentence = raw
    .split(/(?<=[.!؟?؛،])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 4);
  if (bySentence.length >= 2) return bySentence.slice(0, 3);
  return [raw];
}

/**
 * Draws preview-only Instagram Reels / TikTok / YouTube Shorts safe-zone overlays.
 * Never invoked during final video export.
 */
function drawSocialSafeZonesOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  isRtl: boolean,
  fontStack: string
) {
  ctx.save();
  // Top status & platform header zone
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.fillRect(0, 0, W, Math.round(H * 0.11));

  // Right-side social interaction icons rail (Like / Comment / Share / Save)
  const railW = Math.round(W * 0.16);
  const railTop = Math.round(H * 0.44);
  const railBottom = Math.round(H * 0.82);
  ctx.fillRect(W - railW, railTop, railW, railBottom - railTop);

  // Bottom caption & audio track strip
  const bottomH = Math.round(H * 0.18);
  ctx.fillRect(0, H - bottomH, W, bottomH);

  // Crisp dashed safe-zone border
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, Math.round(H * 0.11), W - railW - 24, H - Math.round(H * 0.11) - bottomH);
  ctx.setLineDash([]);

  // Helpful compact badges inside preview guides
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillStyle = '#FECACA';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    isRtl ? 'منطقة شريط التطبيق العلوي (Safe Zone)' : 'Top App Bar Safe Zone',
    W / 2,
    Math.round(H * 0.055)
  );
  ctx.fillText(
    isRtl ? 'منطقة أزرار المنصات والوصف (TikTok / Reels)' : 'Bottom Captions & Controls Zone',
    W / 2,
    H - Math.round(bottomH * 0.5)
  );

  // Mock social icons outline on right rail
  const iconX = W - railW / 2;
  for (let i = 0; i < 4; i++) {
    const cy = railTop + 48 + i * 74;
    ctx.beginPath();
    ctx.arc(iconX, cy, 18, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(254, 202, 202, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Append remainder into final line and clamp with ellipsis if needed
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (ctx.measureText(`${trimmed}…`).width > maxWidth && trimmed.length > 6) {
          trimmed = trimmed.slice(0, -1).trim();
        }
        lines.push(ctx.measureText(rest).width > maxWidth ? `${trimmed}…` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawIslamicEightPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  strokeColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;

  for (let s = 0; s < 2; s++) {
    ctx.save();
    ctx.rotate((s * Math.PI) / 4);
    ctx.strokeRect(-radius / Math.SQRT2, -radius / Math.SQRT2, radius * Math.SQRT2, radius * Math.SQRT2);
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Internal helper that paints a single scene layer in logical coordinates (W × H).
 */
function renderSceneLayer(params: {
  ctx: CanvasRenderingContext2D;
  reel: EducationalReel;
  sceneIndex: number;
  sceneProgress: number;
  elapsedSeconds: number;
  isRtl: boolean;
  isSpeaking: boolean;
  logoImage?: HTMLImageElement | null;
  sceneImage?: HTMLImageElement | null;
  W: number;
  H: number;
}) {
  const {
    ctx,
    reel,
    sceneIndex,
    sceneProgress,
    elapsedSeconds,
    isRtl,
    isSpeaking,
    logoImage,
    sceneImage,
    W,
    H,
  } = params;
  const theme = REEL_THEMES[reel.visualTheme] || REEL_THEMES.royal_navy;
  const scene = reel.scenes[sceneIndex] || reel.scenes[0];
  if (!scene) return;

  const isWide = W > H; // 16:9
  const isSquare = Math.abs(W - H) < 40; // 1:1
  const fontScale = isWide ? 0.78 : isSquare ? 0.88 : 1;
  const f = (px: number) => Math.max(12, Math.round(px * fontScale));
  const fontStack = isRtl ? '"Tajawal", "Cairo", system-ui, sans-serif' : '"Plus Jakarta Sans", system-ui, sans-serif';
  const layout: ReelLayoutTemplateId = reel.layoutTemplate || 'editorial_classic';
  const isLightTheme = theme.id === 'warm_parchment';
  const karaokeOn = Boolean(reel.karaokeCaptions);
  const padX = isWide ? 84 : isSquare ? 58 : 48;

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  // 1. Background gradient + optional Ken Burns Scene Image
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (sceneImage) {
    drawKenBurnsBackground(ctx, sceneImage, W, H, sceneProgress, isLightTheme);
  }

  // 2. Layout-Specific Background Atmosphere & Architectural Framing
  const glowY = H * 0.34 + Math.sin(elapsedSeconds * 0.7) * 24;
  const rad = ctx.createRadialGradient(W * 0.5, glowY, 20, W * 0.5, glowY, Math.max(W, H) * 0.42);
  rad.addColorStop(0, theme.glowColor);
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  if (layout === 'minimal_chalkboard') {
    ctx.save();
    ctx.strokeStyle = isLightTheme ? 'rgba(11,31,58,0.06)' : 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    for (let gx = 48; gx < W; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 48; gy < H; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    const bLen = 34;
    const m = 24;
    [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ].forEach(([cx, cy, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * bLen);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * bLen, cy);
      ctx.stroke();
    });
    ctx.restore();
  } else if (layout === 'arch_heritage' || layout === 'story_wisdom') {
    drawIslamicEightPointStar(ctx, W * 0.14, H * 0.2, 120 * fontScale, elapsedSeconds * 0.04, theme.motifColor);
    drawIslamicEightPointStar(ctx, W * 0.86, H * 0.8, 140 * fontScale, -elapsedSeconds * 0.04, theme.motifColor);
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.4;
    if (layout === 'arch_heritage') {
      const archLeft = 34;
      const archRight = W - 34;
      const archSpringY = H * 0.26;
      const archApexY = H * 0.14;
      const archBottom = H - (isWide ? 94 : 146);
      ctx.beginPath();
      ctx.moveTo(archLeft, archBottom);
      ctx.lineTo(archLeft, archSpringY);
      ctx.quadraticCurveTo(archLeft, archApexY + 24, W / 2, archApexY);
      ctx.quadraticCurveTo(archRight, archApexY + 24, archRight, archSpringY);
      ctx.lineTo(archRight, archBottom);
      ctx.closePath();
      ctx.stroke();
    } else {
      // story_wisdom illuminated double manuscript frame
      drawRoundedRect(ctx, 26, 26, W - 52, H - 52, 26);
      ctx.stroke();
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 1.4;
      drawRoundedRect(ctx, 38, 38, W - 76, H - 76, 18);
      ctx.stroke();
    }
    ctx.restore();
  } else if (layout === 'split_magazine') {
    ctx.save();
    ctx.fillStyle = theme.accentSoft;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H * 0.37);
    ctx.lineTo(0, H * 0.43);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.fillRect(isRtl ? W - 16 : 0, 0, 16, H);
    ctx.restore();
  } else if (layout === 'bold_cinema') {
    ctx.save();
    ctx.fillStyle = isLightTheme ? 'rgba(11,31,58,0.06)' : 'rgba(0,0,0,0.28)';
    const barH = isWide ? 22 : 36;
    ctx.fillRect(0, 0, W, barH);
    ctx.fillRect(0, H - barH, W, barH);
    ctx.restore();
  } else {
    drawIslamicEightPointStar(ctx, W * 0.14, H * 0.24, 140 * fontScale, elapsedSeconds * 0.05, theme.motifColor);
    drawIslamicEightPointStar(ctx, W * 0.86, H * 0.78, 175 * fontScale, -elapsedSeconds * 0.04, theme.motifColor);
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 30);
    ctx.stroke();
  }

  // 3. Top Reels Story Progress Bars
  const totalScenes = Math.max(1, reel.scenes.length);
  const barTop = isWide ? 32 : 48;
  const barGap = 8;
  const totalBarW = W - padX * 2;
  const segW = (totalBarW - barGap * (totalScenes - 1)) / totalScenes;

  for (let i = 0; i < totalScenes; i++) {
    const drawIdx = isRtl ? totalScenes - 1 - i : i;
    const x = padX + drawIdx * (segW + barGap);
    ctx.fillStyle = isLightTheme ? 'rgba(11,31,58,0.14)' : 'rgba(255,255,255,0.22)';
    drawRoundedRect(ctx, x, barTop, segW, 6, 3);
    ctx.fill();

    const fillRatio = i < sceneIndex ? 1 : i === sceneIndex ? Math.max(0.04, Math.min(1, sceneProgress)) : 0;
    if (fillRatio > 0) {
      ctx.fillStyle = theme.accent;
      const fillW = segW * fillRatio;
      drawRoundedRect(ctx, isRtl ? x + (segW - fillW) : x, barTop, fillW, 6, 3);
      ctx.fill();
    }
  }

  // 4. Branding Header (Custom School/Teacher Branding OR Official Association Header)
  let headerBottomY = barTop + 26;
  const showHeader = reel.showOfficialBranding || Boolean(reel.customSchoolName?.trim());
  if (showHeader) {
    const headerY = barTop + 22;
    const headerH = isWide ? 66 : 86;
    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padX, headerY, W - padX * 2, headerH, layout === 'minimal_chalkboard' ? 10 : 18);
    ctx.fill();
    ctx.stroke();

    const logoSize = isWide ? 46 : 58;
    const logoX = isRtl ? W - padX - 16 - logoSize : padX + 16;
    const logoY = headerY + (headerH - logoSize) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2 + 2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
    if (logoImage) {
      // Aspect-preserving contain fit so uploaded school logo stays exact and unstretched
      drawImageContain(ctx, logoImage, logoX + 3, logoY + 3, logoSize - 6, logoSize - 6);
    }
    ctx.restore();

    const primaryHeader =
      reel.customSchoolName?.trim() ||
      (isRtl ? 'جمعية التعليم الديني الإسلامي' : 'Islamic Religious Education Assoc.');
    const secondaryHeader =
      reel.customTeacherName?.trim()
        ? `${isRtl ? 'إعداد: ' : 'By: '}${reel.customTeacherName.trim()}`
        : isRtl
        ? 'دائرة التربية الدينية في بيروت'
        : 'Beirut Religious Education Dept.';

    const textAnchorX = isRtl ? logoX - 16 : logoX + logoSize + 16;
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `800 ${f(21)}px ${fontStack}`;
    ctx.fillText(primaryHeader, textAnchorX, headerY + headerH * 0.35);

    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${f(17)}px ${fontStack}`;
    ctx.fillText(secondaryHeader, textAnchorX, headerY + headerH * 0.69);
    headerBottomY = headerY + headerH + (isWide ? 14 : 20);
  }

  // 5. Scene Entry / Transition Motion
  const transitionStyle: ReelTransitionStyle = reel.transitionStyle || 'crossfade';
  const enterT = easeOutCubic(Math.min(1, sceneProgress / 0.14));
  const exitT = sceneProgress > 0.94 ? Math.max(0, 1 - (sceneProgress - 0.94) / 0.06) : 1;
  const alpha = transitionStyle === 'none' ? 1 : enterT * exitT;
  const slideOffsetY = transitionStyle === 'crossfade' ? (1 - enterT) * 24 : 0;
  const slideOffsetX = transitionStyle === 'slide_rtl' ? (isRtl ? -1 : 1) * (1 - enterT) * (W * 0.18) : 0;
  const zoomScale = transitionStyle === 'zoom_reveal' ? 0.92 + 0.08 * enterT : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0.06, Math.min(1, alpha));
  if (zoomScale !== 1) {
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoomScale, zoomScale);
    ctx.translate(-W / 2, -H / 2);
  }
  ctx.translate(slideOffsetX, slideOffsetY);

  const badgeText = scene.badge || (isRtl ? `المشهد ${sceneIndex + 1}` : `Scene ${sceneIndex + 1}`);
  const sceneNumLabel = `0${sceneIndex + 1} / 0${totalScenes}`;
  const footerReserve = isWide ? 105 : 155;
  const contentBottomLimit = H - footerReserve;

  const drawBottomCallout = (belowY: number) => {
    const safeY = Math.min(belowY, contentBottomLimit - 66);
    if (safeY < headerBottomY + 120) return;
    if (scene.kind === 'outro' && reel.closingCallToAction) {
      ctx.font = `800 ${f(22)}px ${fontStack}`;
      const ctaLines = wrapTextLines(ctx, reel.closingCallToAction, W - padX * 2 - 40, 2);
      const lh = Math.round(32 * fontScale);
      const ctaH = ctaLines.length * lh + 26;
      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, padX + 16, safeY, W - (padX + 16) * 2, ctaH, layout === 'minimal_chalkboard' ? 10 : 20);
      ctx.fill();
      ctx.fillStyle = '#0B1F3A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ctaFirstY = safeY + (ctaH - (ctaLines.length - 1) * lh) / 2;
      ctaLines.forEach((line, idx) => ctx.fillText(line, W / 2, ctaFirstY + idx * lh));
    } else if (scene.highlightKeyword) {
      ctx.font = `800 ${f(21)}px ${fontStack}`;
      const kwText = `✦  ${scene.highlightKeyword}  ✦`;
      const kwW = Math.min(W - padX * 2, Math.max(200, ctx.measureText(kwText).width + 46));
      const kwH = isWide ? 42 : 50;
      ctx.fillStyle = theme.accentSoft;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, (W - kwW) / 2, safeY, kwW, kwH, layout === 'minimal_chalkboard' ? 10 : kwH / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(kwText, W / 2, safeY + kwH / 2 + 1);
    }
  };

  if (layout === 'quiz_countdown_30s') {
    // 30-Second Challenge: Circular Countdown Ring + Question Card + Late Answer Reveal
    const topY = headerBottomY + (isWide ? 18 : 34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top challenge pill
    ctx.font = `800 ${f(20)}px ${fontStack}`;
    const pillW = Math.min(W - padX * 2, Math.max(210, ctx.measureText(badgeText).width + 54));
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, (W - pillW) / 2, topY, pillW, isWide ? 36 : 44, 22);
    ctx.fill();
    ctx.fillStyle = '#0B1F3A';
    ctx.fillText(`⏱  ${badgeText}`, W / 2, topY + (isWide ? 19 : 23));

    // Visual Countdown Ring (counts down 5 -> 1 during 0..0.68, reveals answer during 0.68..1.0)
    const revealPhase = sceneProgress >= 0.68;
    const countNorm = Math.min(1, sceneProgress / 0.68);
    const remainingNum = Math.max(1, Math.ceil((1 - countNorm) * 5));
    const ringR = isWide ? 44 : 56;
    const ringCy = topY + (isWide ? 94 : 122);

    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, ringCy, ringR, 0, Math.PI * 2);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = isLightTheme ? 'rgba(11,31,58,0.12)' : 'rgba(255,255,255,0.16)';
    ctx.stroke();

    // Active countdown arc
    ctx.beginPath();
    ctx.arc(
      W / 2,
      ringCy,
      ringR,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * (revealPhase ? 1 : 1 - countNorm),
      false
    );
    ctx.strokeStyle = revealPhase ? '#10B981' : theme.accent;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = revealPhase ? '#10B981' : theme.textPrimary;
    ctx.font = `900 ${f(revealPhase ? 34 : 40)}px ${fontStack}`;
    ctx.fillText(revealPhase ? '✓' : `${remainingNum}`, W / 2, ringCy + 2);
    ctx.restore();

    // Question Headline
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(40)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, W - padX * 2 - 20, 3);
    const hlLH = Math.round(54 * fontScale);
    const hlY = ringCy + ringR + (isWide ? 36 : 48);
    hlLines.forEach((line, i) => ctx.fillText(line, W / 2, hlY + i * hlLH));

    // Question Body Card
    const cardTop = hlY + hlLines.length * hlLH + 14;
    const cardW = W - padX * 2;
    ctx.font = `700 ${f(28)}px ${fontStack}`;
    const capLines = wrapTextLines(ctx, scene.caption, cardW - 56, 4);
    const capLH = Math.round(44 * fontScale);
    const cardH = Math.max(isWide ? 105 : 145, capLines.length * capLH + 46);

    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, padX, cardTop, cardW, cardH, 22);
    ctx.fill();
    ctx.stroke();

    const capStartY = cardTop + (cardH - (capLines.length - 1) * capLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: capLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: capStartY,
      lineHeight: capLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    // Animated Answer Reveal Strip (appears smoothly at 68%+)
    const revealY = Math.min(cardTop + cardH + 22, contentBottomLimit - 74);
    const answerText =
      scene.quizAnswerReveal?.trim() ||
      scene.highlightKeyword?.trim() ||
      (isRtl ? 'أحسنت التفكير! راجع الفكرة الأساسية' : 'Great thinking! Review the key takeaway');
    if (revealPhase) {
      const revT = easeOutCubic(Math.min(1, (sceneProgress - 0.68) / 0.14));
      ctx.save();
      ctx.globalAlpha = revT;
      ctx.fillStyle = '#059669';
      drawRoundedRect(ctx, padX + 10, revealY, cardW - 20, isWide ? 54 : 66, 18);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${f(22)}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${isRtl ? 'الإجابة: ' : 'Answer: '}${answerText}`.slice(0, 62),
        W / 2,
        revealY + (isWide ? 28 : 34)
      );
      ctx.restore();
    } else {
      ctx.fillStyle = theme.accentSoft;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.4;
      drawRoundedRect(ctx, padX + 36, revealY, cardW - 72, isWide ? 44 : 52, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.accent;
      ctx.font = `800 ${f(19)}px ${fontStack}`;
      ctx.fillText(
        isRtl ? 'فكّر سريعًا قبل انتهاء العدّاد...' : 'Think fast before time runs out...',
        W / 2,
        revealY + (isWide ? 23 : 27)
      );
    }
  } else if (layout === 'story_wisdom') {
    // Story & Moral Wisdom: Warm manuscript aesthetic with quote scroll & moral takeaway ribbon
    const topY = headerBottomY + (isWide ? 22 : 42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${f(21)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(`✦  ${badgeText}  ·  ${sceneNumLabel}  ✦`, W / 2, topY);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(44)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, W - padX * 2 - 48, 3);
    const hlLH = Math.round(58 * fontScale);
    const hlY = topY + (isWide ? 48 : 66);
    hlLines.forEach((line, i) => ctx.fillText(line, W / 2, hlY + i * hlLH));

    // Scroll manuscript panel
    const cardTop = hlY + hlLines.length * hlLH + 18;
    const cardX = padX + 12;
    const cardW = W - (padX + 12) * 2;
    ctx.font = `700 ${f(29)}px ${fontStack}`;
    const capLines = wrapTextLines(ctx, scene.caption, cardW - 72, isWide ? 4 : 6);
    const capLH = Math.round(48 * fontScale);
    const cardH = Math.max(isWide ? 140 : 210, capLines.length * capLH + 78);

    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 24);
    ctx.fill();
    ctx.stroke();

    // Decorative opening guillemet
    ctx.fillStyle = theme.accent;
    ctx.font = `900 ${f(44)}px ${fontStack}`;
    ctx.fillText(isRtl ? '«' : '“', isRtl ? cardX + cardW - 32 : cardX + 32, cardTop + 34);

    const capStartY = cardTop + (cardH - (capLines.length - 1) * capLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: capLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: capStartY,
      lineHeight: capLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    // Golden Moral Takeaway Ribbon
    const wisdomY = Math.min(cardTop + cardH + 26, contentBottomLimit - 74);
    const wisdomText = scene.highlightKeyword || reel.closingCallToAction || (isRtl ? 'العبرة تصنع الأثر في حياتنا' : 'Wisdom guides daily action');
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, cardX + 16, wisdomY, cardW - 32, isWide ? 52 : 62, 16);
    ctx.fill();
    ctx.fillStyle = '#0B1F3A';
    ctx.font = `800 ${f(21)}px ${fontStack}`;
    ctx.fillText(
      `${isRtl ? 'العبرة: ' : 'Takeaway: '}${wisdomText}`.slice(0, 62),
      W / 2,
      wisdomY + (isWide ? 27 : 32)
    );
  } else if (layout === 'three_facts_compare') {
    // 3 Facts / Visual Comparison: Staggered numbered cards with progressive reveal
    const topY = headerBottomY + (isWide ? 18 : 34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${f(20)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(`${badgeText}  ·  ${sceneNumLabel}`, W / 2, topY);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(42)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, W - padX * 2, 2);
    const hlLH = Math.round(54 * fontScale);
    const hlY = topY + (isWide ? 42 : 56);
    hlLines.forEach((line, i) => ctx.fillText(line, W / 2, hlY + i * hlLH));

    const facts = parseStructuredFacts(scene.caption, scene.headline);
    const areaTop = hlY + hlLines.length * hlLH + 18;
    const availH = Math.max(180, contentBottomLimit - areaTop - 72);
    const gap = 16;

    if (isWide) {
      // Side-by-side columns in 16:9 widescreen
      const colW = (W - padX * 2 - gap * (facts.length - 1)) / facts.length;
      facts.forEach((fact, fIdx) => {
        const visualIdx = isRtl ? facts.length - 1 - fIdx : fIdx;
        const cardX = padX + visualIdx * (colW + gap);
        const cardT = easeOutCubic(Math.max(0, Math.min(1, (sceneProgress - fIdx * 0.14) / 0.22)));
        ctx.save();
        ctx.globalAlpha = Math.max(0.1, cardT);
        ctx.translate(0, (1 - cardT) * 20);
        ctx.fillStyle = theme.cardBg;
        ctx.strokeStyle = fIdx === 0 ? theme.accent : theme.cardBorder;
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cardX, areaTop, colW, Math.min(240, availH), 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = theme.accent;
        ctx.beginPath();
        ctx.arc(cardX + colW / 2, areaTop + 34, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0B1F3A';
        ctx.font = `900 ${f(22)}px ${fontStack}`;
        ctx.fillText(`${fIdx + 1}`, cardX + colW / 2, areaTop + 35);

        ctx.font = `700 ${f(24)}px ${fontStack}`;
        ctx.fillStyle = theme.textSecondary;
        const lines = wrapTextLines(ctx, fact, colW - 32, 4);
        lines.forEach((ln, li) => ctx.fillText(ln, cardX + colW / 2, areaTop + 88 + li * 34));
        ctx.restore();
      });
    } else {
      // Stacked staggered cards in 9:16 and 1:1
      const cardH = Math.min(185, Math.max(106, (availH - gap * (facts.length - 1)) / facts.length));
      facts.forEach((fact, fIdx) => {
        const cardY = areaTop + fIdx * (cardH + gap);
        const cardT = easeOutCubic(Math.max(0, Math.min(1, (sceneProgress - fIdx * 0.16) / 0.22)));
        ctx.save();
        ctx.globalAlpha = Math.max(0.1, cardT);
        ctx.translate((isRtl ? -1 : 1) * (1 - cardT) * 24, 0);

        ctx.fillStyle = theme.cardBg;
        ctx.strokeStyle = fIdx === 0 ? theme.accent : theme.cardBorder;
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, padX, cardY, W - padX * 2, cardH, 20);
        ctx.fill();
        ctx.stroke();

        const numR = 24;
        const numX = isRtl ? W - padX - 42 : padX + 42;
        const numY = cardY + cardH / 2;
        ctx.fillStyle = theme.accent;
        ctx.beginPath();
        ctx.arc(numX, numY, numR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0B1F3A';
        ctx.font = `900 ${f(24)}px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${fIdx + 1}`, numX, numY + 1);

        ctx.font = `700 ${f(27)}px ${fontStack}`;
        const textMaxW = W - padX * 2 - 110;
        const fLines = wrapTextLines(ctx, fact, textMaxW, 3);
        const fLH = Math.round(40 * fontScale);
        const textX = isRtl ? numX - 42 : numX + 42;
        const startY = cardY + (cardH - (fLines.length - 1) * fLH) / 2;
        ctx.fillStyle = theme.textSecondary;
        ctx.textAlign = isRtl ? 'right' : 'left';
        fLines.forEach((ln, li) => ctx.fillText(ln, textX, startY + li * fLH));
        ctx.restore();
      });
    }

    drawBottomCallout(areaTop + availH + 8);
  } else if (layout === 'split_magazine') {
    const topY = headerBottomY + (isWide ? 16 : 30);
    ctx.save();
    ctx.font = `900 ${f(96)}px ${fontStack}`;
    ctx.fillStyle = theme.accentSoft;
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(`0${sceneIndex + 1}`, isRtl ? padX + 8 : W - padX - 8, topY - 10);
    ctx.restore();

    const anchorX = isRtl ? W - padX - 10 : padX + 10;
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${f(21)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(`${badgeText}  ·  ${sceneNumLabel}`, anchorX, topY + 20);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(46)}px ${fontStack}`;
    const headlineLines = wrapTextLines(ctx, scene.headline, W - padX * 2 - 30, isWide ? 2 : 3);
    const hlLH = Math.round(60 * fontScale);
    const hlY = topY + (isWide ? 66 : 86);
    headlineLines.forEach((line, i) => ctx.fillText(line, anchorX, hlY + i * hlLH));

    const ruleY = hlY + headlineLines.length * hlLH + 10;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(isRtl ? anchorX - 150 * enterT : anchorX, ruleY, Math.max(24, 150 * enterT), 6);

    const cardTop = ruleY + (isWide ? 24 : 42);
    const cardW = W - padX * 2;
    ctx.font = `700 ${f(29)}px ${fontStack}`;
    const captionLines = wrapTextLines(ctx, scene.caption, cardW - 64, isWide ? 4 : 6);
    const captionLH = Math.round(48 * fontScale);
    const cardH = Math.max(isWide ? 130 : 175, captionLines.length * captionLH + 64);

    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, padX, cardTop, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, isRtl ? padX + cardW - 10 : padX, cardTop + 16, 10, cardH - 32, 5);
    ctx.fill();

    const textX = isRtl ? padX + cardW - 34 : padX + 34;
    const capStartY = cardTop + (cardH - (captionLines.length - 1) * captionLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: captionLines,
      fullCaption: scene.caption,
      anchorX: textX,
      startY: capStartY,
      lineHeight: captionLH,
      align: isRtl ? 'right' : 'left',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(cardTop + cardH + 28);
  } else if (layout === 'arch_heritage') {
    const badgeY = Math.max(headerBottomY + (isWide ? 36 : 74), H * 0.21);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${f(21)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(`❖  ${badgeText}  ❖`, W / 2, badgeY);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(43)}px ${fontStack}`;
    const headlineLines = wrapTextLines(ctx, scene.headline, W - padX * 2 - 50, isWide ? 2 : 3);
    const hlLH = Math.round(58 * fontScale);
    const hlY = badgeY + (isWide ? 54 : 86);
    headlineLines.forEach((line, i) => ctx.fillText(line, W / 2, hlY + i * hlLH));

    const divY = hlY + headlineLines.length * hlLH + 12;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 100 * enterT, divY);
    ctx.lineTo(W / 2 - 12, divY);
    ctx.moveTo(W / 2 + 12, divY);
    ctx.lineTo(W / 2 + 100 * enterT, divY);
    ctx.stroke();

    const cardTop = divY + 26;
    const cardX = padX + 22;
    const cardW = W - (padX + 22) * 2;
    ctx.font = `700 ${f(29)}px ${fontStack}`;
    const captionLines = wrapTextLines(ctx, scene.caption, cardW - 56, isWide ? 4 : 6);
    const capLH = Math.round(48 * fontScale);
    const cardH = Math.max(isWide ? 125 : 165, captionLines.length * capLH + 62);

    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 22);
    ctx.fill();
    ctx.stroke();

    const capFirstY = cardTop + (cardH - (captionLines.length - 1) * capLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: captionLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: capFirstY,
      lineHeight: capLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(cardTop + cardH + 28);
  } else if (layout === 'minimal_chalkboard') {
    const boardTop = headerBottomY + (isWide ? 20 : 40);
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, isRtl ? W - padX - 230 : padX, boardTop, 230, isWide ? 36 : 42, 8);
    ctx.fill();
    ctx.fillStyle = '#0B1F3A';
    ctx.font = `800 ${f(19)}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${badgeText} (${sceneIndex + 1}/${totalScenes})`,
      isRtl ? W - padX - 115 : padX + 115,
      boardTop + (isWide ? 19 : 22)
    );

    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(43)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, W - padX * 2, isWide ? 2 : 3);
    const hlLH = Math.round(58 * fontScale);
    const hlY = boardTop + (isWide ? 68 : 88);
    hlLines.forEach((line, i) => ctx.fillText(line, isRtl ? W - padX : padX, hlY + i * hlLH));

    const ruleY = hlY + hlLines.length * hlLH + 8;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(padX, ruleY);
    ctx.lineTo(W - padX, ruleY);
    ctx.stroke();

    const boxTop = ruleY + (isWide ? 22 : 34);
    const boxW = W - padX * 2;
    ctx.font = `700 ${f(29)}px ${fontStack}`;
    const capLines = wrapTextLines(ctx, scene.caption, boxW - 56, isWide ? 4 : 6);
    const capLH = Math.round(48 * fontScale);
    const boxH = Math.max(isWide ? 130 : 180, capLines.length * capLH + 64);

    ctx.save();
    ctx.fillStyle = theme.cardBg;
    drawRoundedRect(ctx, padX, boxTop, boxW, boxH, 12);
    ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const textStartX = isRtl ? W - padX - 28 : padX + 28;
    const capStartY = boxTop + (boxH - (capLines.length - 1) * capLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: capLines,
      fullCaption: scene.caption,
      anchorX: textStartX,
      startY: capStartY,
      lineHeight: capLH,
      align: isRtl ? 'right' : 'left',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(boxTop + boxH + 28);
  } else if (layout === 'bold_cinema') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const pillY = headerBottomY + (isWide ? 26 : 48);
    ctx.font = `800 ${f(19)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(`${sceneNumLabel}  —  ${badgeText}`, W / 2, pillY);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(52)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, W - padX * 2, isWide ? 2 : 3);
    const hlLH = Math.round(68 * fontScale);
    const hlStartY = pillY + (isWide ? 62 : 98);
    hlLines.forEach((line, i) => ctx.fillText(line, W / 2, hlStartY + i * hlLH));

    const stripW = W - padX * 2 + 12;
    const stripX = padX - 6;
    ctx.font = `700 ${f(28)}px ${fontStack}`;
    const capLines = wrapTextLines(ctx, scene.caption, stripW - 68, isWide ? 3 : 5);
    const capLH = Math.round(45 * fontScale);
    const stripH = Math.max(isWide ? 115 : 145, capLines.length * capLH + 54);
    const stripTop = Math.min(contentBottomLimit - stripH - 72, hlStartY + hlLines.length * hlLH + (isWide ? 28 : 48));

    ctx.fillStyle = isLightTheme ? 'rgba(255,255,255,0.92)' : 'rgba(6, 12, 24, 0.74)';
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, stripX, stripTop, stripW, stripH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.fillRect(isRtl ? stripX + stripW - 14 : stripX + 6, stripTop + 16, 8, stripH - 32);

    const capFirstY = stripTop + (stripH - (capLines.length - 1) * capLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: capLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: capFirstY,
      lineHeight: capLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(stripTop + stripH + 24);
  } else if (layout === 'flash_quiz_cards') {
    const topY = headerBottomY + (isWide ? 18 : 42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${f(21)}px ${fontStack}`;
    const bW = Math.min(W - padX * 2, Math.max(180, ctx.measureText(badgeText).width + 58));
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, (W - bW) / 2, topY, bW, isWide ? 36 : 44, 22);
    ctx.fill();
    ctx.fillStyle = '#0B1F3A';
    ctx.fillText(badgeText, W / 2, topY + (isWide ? 19 : 23));

    const cardW = W - padX * 2;
    const cardTop = topY + (isWide ? 56 : 76);
    ctx.font = `900 ${f(38)}px ${fontStack}`;
    const hlLines = wrapTextLines(ctx, scene.headline, cardW - 68, isWide ? 2 : 3);
    const hlLH = Math.round(52 * fontScale);
    ctx.font = `700 ${f(28)}px ${fontStack}`;
    const capLines = wrapTextLines(ctx, scene.caption, cardW - 68, isWide ? 3 : 5);
    const capLH = Math.round(45 * fontScale);
    const cardH = Math.max(isWide ? 210 : 290, hlLines.length * hlLH + capLines.length * capLH + (isWide ? 96 : 126));

    // Stacked depth cards
    ctx.fillStyle = theme.accentSoft;
    drawRoundedRect(ctx, padX + 22, cardTop - 18, cardW - 44, cardH, 24);
    ctx.fill();
    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padX + 11, cardTop - 9, cardW - 22, cardH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isLightTheme ? '#FFFFFF' : 'rgba(15, 23, 42, 0.80)';
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, padX, cardTop, cardW, cardH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(38)}px ${fontStack}`;
    const hlY = cardTop + (isWide ? 48 : 74);
    hlLines.forEach((line, i) => ctx.fillText(line, W / 2, hlY + i * hlLH));

    const innerSepY = hlY + hlLines.length * hlLH + 8;
    ctx.fillStyle = theme.cardBorder;
    ctx.fillRect(padX + 56, innerSepY, cardW - 112, 2);

    ctx.font = `700 ${f(28)}px ${fontStack}`;
    const capY = innerSepY + (isWide ? 34 : 42);
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: capLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: capY,
      lineHeight: capLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(cardTop + cardH + 26);
  } else {
    // editorial_classic
    const badgeCenterY = headerBottomY + (isWide ? 30 : 54);
    ctx.font = `800 ${f(21)}px ${fontStack}`;
    const badgeW = Math.min(W - padX * 2, Math.max(160, ctx.measureText(badgeText).width + 52));
    const badgeX = (W - badgeW) / 2;

    ctx.fillStyle = theme.badgeBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, badgeX, badgeCenterY - 22, badgeW, 44, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.badgeText;
    ctx.fillText(badgeText, W / 2, badgeCenterY + 1);

    ctx.font = `700 ${f(17)}px ${fontStack}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(sceneNumLabel, W / 2, badgeCenterY + (isWide ? 36 : 46));

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `900 ${f(45)}px ${fontStack}`;
    const headlineLines = wrapTextLines(ctx, scene.headline, W - padX * 2 - 20, isWide ? 2 : 3);
    const hlLH = Math.round(60 * fontScale);
    const headlineStartY = badgeCenterY + (isWide ? 82 : 112);
    headlineLines.forEach((line, i) => ctx.fillText(line, W / 2, headlineStartY + i * hlLH));

    const dividerY = headlineStartY + headlineLines.length * hlLH + 12;
    const dividerW = 136 * enterT;
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, (W - dividerW) / 2, dividerY, Math.max(20, dividerW), 6, 3);
    ctx.fill();

    const cardTop = dividerY + (isWide ? 24 : 38);
    const cardW = W - padX * 2;
    ctx.font = `700 ${f(30)}px ${fontStack}`;
    const captionLines = wrapTextLines(ctx, scene.caption, cardW - 64, isWide ? 4 : 6);
    const captionLH = Math.round(49 * fontScale);
    const cardContentH = Math.max(isWide ? 130 : 165, captionLines.length * captionLH + 66);

    ctx.fillStyle = theme.cardBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, padX, cardTop, cardW, cardContentH, 26);
    ctx.fill();
    ctx.stroke();

    const captionFirstY = cardTop + (cardContentH - (captionLines.length - 1) * captionLH) / 2;
    drawCaptionLinesWithOptionalKaraoke({
      ctx,
      lines: captionLines,
      fullCaption: scene.caption,
      anchorX: W / 2,
      startY: captionFirstY,
      lineHeight: captionLH,
      align: 'center',
      isRtl,
      karaokeEnabled: karaokeOn,
      sceneProgress,
      baseColor: theme.textSecondary,
      accentColor: theme.accent,
      pillFill: theme.accentSoft,
    });

    drawBottomCallout(cardTop + cardContentH + 30);
  }

  ctx.restore();

  // 6. Bottom Audio Equalizer + Lesson Footer
  const footerY = H - (isWide ? 74 : 118);
  const bars = 15;
  const barW = 5;
  const barSpace = 8;
  const eqTotalW = bars * barW + (bars - 1) * barSpace;
  const eqStartX = (W - eqTotalW) / 2;
  ctx.fillStyle = theme.accent;
  for (let b = 0; b < bars; b++) {
    const wave = isSpeaking
      ? 9 + Math.abs(Math.sin(elapsedSeconds * 7.5 + b * 0.72)) * (isWide ? 14 : 20)
      : 5 + Math.abs(Math.sin(elapsedSeconds * 2.2 + b * 0.55)) * 5;
    drawRoundedRect(ctx, eqStartX + b * (barW + barSpace), footerY - wave / 2, barW, wave, 3);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `800 ${f(21)}px ${fontStack}`;
  const footerTitle = reel.title.length > 46 ? `${reel.title.slice(0, 44)}…` : reel.title;
  ctx.fillText(footerTitle, W / 2, footerY + (isWide ? 28 : 38));

  ctx.fillStyle = theme.accent;
  ctx.font = `700 ${f(17)}px ${fontStack}`;
  const footerSub = [reel.subtitle || reel.targetAudience, reel.customTeacherName?.trim()]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(footerSub.slice(0, 58), W / 2, footerY + (isWide ? 52 : 66));

  ctx.restore();
}

/**
 * Renders a crisp, multi-aspect-ratio (9:16, 1:1, 16:9), 1080p/720p frame of the Educational Reel.
 * Supports Ken Burns background images, Karaoke word highlighting, cinematic transitions,
 * custom school branding, and preview-only social safe-zone guides.
 */
export function drawReelFrame(params: {
  ctx: CanvasRenderingContext2D;
  reel: EducationalReel;
  sceneIndex: number;
  sceneProgress: number; // 0..1 within current scene
  elapsedSeconds: number;
  isRtl: boolean;
  isSpeaking?: boolean;
  logoImage?: HTMLImageElement | null;
  sceneImage?: HTMLImageElement | null;
  prevSceneIndex?: number | null;
  prevSceneImage?: HTMLImageElement | null;
  showSafeZones?: boolean;
}) {
  const {
    ctx,
    reel: rawReel,
    sceneIndex,
    sceneProgress,
    elapsedSeconds,
    isRtl,
    isSpeaking = false,
    logoImage,
    sceneImage,
    prevSceneIndex,
    prevSceneImage,
    showSafeZones = false,
  } = params;
  const reel = enforceTwelverSalutationDeep(rawReel);

  const dims = resolveReelCanvasDimensions(
    reel.aspectRatio || '9:16',
    reel.resolution || '1080p'
  );
  const canvasW = ctx.canvas.width || dims.width;
  const canvasH = ctx.canvas.height || dims.height;
  const scaleX = canvasW / dims.logicalW;
  const scaleY = canvasH / dims.logicalH;

  ctx.save();
  ctx.scale(scaleX, scaleY);

  const transitionStyle: ReelTransitionStyle = reel.transitionStyle || 'crossfade';
  const inBlendWindow =
    transitionStyle !== 'none' &&
    typeof prevSceneIndex === 'number' &&
    prevSceneIndex >= 0 &&
    prevSceneIndex !== sceneIndex &&
    sceneProgress < 0.14;

  if (inBlendWindow) {
    // Draw outgoing scene softly underneath while incoming scene transitions in
    renderSceneLayer({
      ctx,
      reel,
      sceneIndex: prevSceneIndex,
      sceneProgress: 0.96,
      elapsedSeconds: Math.max(0, elapsedSeconds - 0.1),
      isRtl,
      isSpeaking: false,
      logoImage,
      sceneImage: prevSceneImage,
      W: dims.logicalW,
      H: dims.logicalH,
    });
    const blendAlpha = easeOutCubic(sceneProgress / 0.14);
    ctx.save();
    ctx.globalAlpha = blendAlpha;
    renderSceneLayer({
      ctx,
      reel,
      sceneIndex,
      sceneProgress,
      elapsedSeconds,
      isRtl,
      isSpeaking,
      logoImage,
      sceneImage,
      W: dims.logicalW,
      H: dims.logicalH,
    });
    ctx.restore();
  } else {
    renderSceneLayer({
      ctx,
      reel,
      sceneIndex,
      sceneProgress,
      elapsedSeconds,
      isRtl,
      isSpeaking,
      logoImage,
      sceneImage,
      W: dims.logicalW,
      H: dims.logicalH,
    });
  }

  if (showSafeZones && (reel.aspectRatio || '9:16') === '9:16') {
    const fontStack = isRtl ? '"Tajawal", "Cairo", system-ui, sans-serif' : '"Plus Jakarta Sans", system-ui, sans-serif';
    drawSocialSafeZonesOverlay(ctx, dims.logicalW, dims.logicalH, isRtl, fontStack);
  }

  ctx.restore();
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function pickSupportedRecorderMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('المتصفح الحالي لا يدعم تسجيل الفيديو مباشرة.');
  }
  const candidates: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function getRecommendedExportFormatInfo(): {
  mimeType: string;
  ext: 'mp4' | 'webm';
  isMp4: boolean;
  labelAr: string;
  labelEn: string;
} {
  if (typeof MediaRecorder === 'undefined') {
    return {
      mimeType: '',
      ext: 'webm',
      isMp4: false,
      labelAr: 'التسجيل غير مدعوم في هذا المتصفح',
      labelEn: 'Recording unsupported in this browser',
    };
  }
  const picked = pickSupportedRecorderMimeType();
  const isMp4 = picked.ext === 'mp4';
  return {
    ...picked,
    isMp4,
    labelAr: isMp4
      ? 'MP4 (متوافق مباشرة مع iPhone وWhatsApp وInstagram)'
      : 'WebM HD (متوافق مع Chrome وAndroid — يفضّل Safari/Chrome الحديث لـ MP4)',
    labelEn: isMp4
      ? 'MP4 (Direct iPhone, WhatsApp & Instagram compatibility)'
      : 'WebM HD (Chrome/Android native; use modern Safari/Chrome for MP4)',
  };
}

/**
 * Renders and records the complete Educational Reel video (1080p/720p, 9:16/1:1/16:9, 30/60fps)
 * with synchronized Gemini Arabic WAV voiceover, ambient background music with auto-ducking,
 * Ken Burns scene images, karaoke captions, and smooth transitions.
 */
export async function exportEducationalReelVideo(params: {
  reel: EducationalReel;
  sceneAudioMap: Record<string, { audioBase64: string; mimeType: string }>;
  sceneImagesMap?: Record<string, string>;
  customLogoUrl?: string | null;
  isRtl: boolean;
  onProgress?: (pct: number, sceneIndex: number) => void;
}): Promise<{ blob: Blob; extension: 'mp4' | 'webm' }> {
  const { reel, sceneAudioMap, sceneImagesMap = {}, customLogoUrl, isRtl, onProgress } = params;
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready.catch(() => {});
  }

  const logoImage = customLogoUrl
    ? (await loadImageFromUrl(customLogoUrl)) || (reel.showOfficialBranding ? await loadOfficialLogoImage() : null)
    : reel.showOfficialBranding
    ? await loadOfficialLogoImage()
    : null;

  // Preload any per-scene background images verbatim
  const sceneImgElements: Record<string, HTMLImageElement | null> = {};
  await Promise.all(
    reel.scenes.map(async (sc) => {
      const src = sceneImagesMap[sc.id];
      sceneImgElements[sc.id] = src ? await loadImageFromUrl(src) : null;
    })
  );

  const dims = resolveReelCanvasDimensions(reel.aspectRatio || '9:16', reel.resolution || '1080p');
  const targetFps = reel.fps === 60 ? 60 : 30;
  const videoBitrate = dims.resolution === '1080p' ? 6_000_000 : 3_500_000;

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرّك رسم الفيديو.');
  }

  // Decode any generated scene WAV voiceovers into Web Audio buffers
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();
  const decodedBuffers: Record<string, AudioBuffer> = {};

  for (const sc of reel.scenes) {
    const audioEntry = sceneAudioMap[sc.id];
    if (audioEntry?.audioBase64) {
      try {
        const arrBuf = base64ToArrayBuffer(audioEntry.audioBase64);
        decodedBuffers[sc.id] = await audioCtx.decodeAudioData(arrBuf.slice(0));
      } catch {
        // Skip malformed audio silently and use visual duration
      }
    }
  }

  // Compute exact timeline per scene (auto-expanded to fit voiceover cleanly)
  const timeline = reel.scenes.map((sc, idx) => {
    const audioBuf = decodedBuffers[sc.id];
    const durationSec = audioBuf ? Math.max(sc.durationSeconds, audioBuf.duration + 0.65) : sc.durationSeconds;
    return { scene: sc, index: idx, durationSec, audioBuf };
  });

  const totalDurationSec = timeline.reduce((acc, item) => acc + item.durationSec, 0);

  // Combine Canvas video track + Web Audio destination track
  const canvasStream = canvas.captureStream(targetFps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const { mimeType, ext } = pickSupportedRecorderMimeType();
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType
      ? { mimeType, videoBitsPerSecond: videoBitrate, audioBitsPerSecond: 128_000 }
      : { videoBitsPerSecond: videoBitrate }
  );

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('حدث خطأ أثناء تسجيل ملف الفيديو.'));
  });

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  // Paint initial frame before starting MediaRecorder
  drawReelFrame({
    ctx,
    reel,
    sceneIndex: 0,
    sceneProgress: 0,
    elapsedSeconds: 0,
    isRtl,
    isSpeaking: Boolean(timeline[0]?.audioBuf),
    logoImage,
    sceneImage: timeline[0] ? sceneImgElements[timeline[0].scene.id] : null,
    showSafeZones: false,
  });

  recorder.start(250);

  // Schedule all scene audio clips precisely along AudioContext timeline
  const audioStartOrigin = audioCtx.currentTime + 0.12;
  let audioOffsetSec = audioStartOrigin;
  const scheduledSources: AudioBufferSourceNode[] = [];
  const voiceWindows: Array<{ startSec: number; endSec: number }> = [];

  for (const item of timeline) {
    if (item.audioBuf) {
      const srcNode = audioCtx.createBufferSource();
      srcNode.buffer = item.audioBuf;
      srcNode.connect(dest);
      srcNode.start(audioOffsetSec + 0.15);
      scheduledSources.push(srcNode);
      voiceWindows.push({
        startSec: audioOffsetSec - audioStartOrigin + 0.12,
        endSec: audioOffsetSec - audioStartOrigin + 0.2 + item.audioBuf.duration,
      });
    }
    audioOffsetSec += item.durationSec;
  }

  // Schedule Ambient Background Audio Bed with automatic -12dB ducking during narration
  const ambientBedId: ReelAmbientBedId = reel.ambientBed || 'none';
  const ambientHandle = scheduleAmbientBedWithAutoDucking({
    audioCtx,
    destination: dest,
    preset: ambientBedId,
    startTimeSec: audioStartOrigin,
    totalDurationSec,
    duckWindows: voiceWindows,
  });

  // Drive real-time canvas rendering synchronized with elapsed clock
  const startWall = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startWall) / 1000;
      if (elapsedSec >= totalDurationSec) {
        const lastIdx = timeline.length - 1;
        drawReelFrame({
          ctx,
          reel,
          sceneIndex: lastIdx,
          sceneProgress: 1,
          elapsedSeconds: totalDurationSec,
          isRtl,
          isSpeaking: false,
          logoImage,
          sceneImage: timeline[lastIdx] ? sceneImgElements[timeline[lastIdx].scene.id] : null,
          showSafeZones: false,
        });
        onProgress?.(100, lastIdx);
        resolve();
        return;
      }

      let cursor = 0;
      let activeItem = timeline[0];
      let localElapsed = 0;
      for (const item of timeline) {
        if (elapsedSec < cursor + item.durationSec) {
          activeItem = item;
          localElapsed = elapsedSec - cursor;
          break;
        }
        cursor += item.durationSec;
      }

      const sceneProgress = Math.min(1, localElapsed / Math.max(0.1, activeItem.durationSec));
      const speakingNow = Boolean(activeItem.audioBuf && localElapsed >= 0.15 && localElapsed <= activeItem.audioBuf.duration + 0.25);
      const prevIdx = activeItem.index > 0 ? activeItem.index - 1 : null;

      drawReelFrame({
        ctx,
        reel,
        sceneIndex: activeItem.index,
        sceneProgress,
        elapsedSeconds: elapsedSec,
        isRtl,
        isSpeaking: speakingNow,
        logoImage,
        sceneImage: sceneImgElements[activeItem.scene.id] || null,
        prevSceneIndex: prevIdx,
        prevSceneImage: prevIdx !== null ? sceneImgElements[timeline[prevIdx].scene.id] || null : null,
        showSafeZones: false,
      });

      onProgress?.(Math.min(99, Math.round((elapsedSec / totalDurationSec) * 100)), activeItem.index);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  // Finalize recording and clean up audio resources
  await new Promise((r) => setTimeout(r, 150));
  recorder.stop();
  ambientHandle.stop();
  scheduledSources.forEach((s) => {
    try {
      s.stop();
    } catch {
      // ignore
    }
  });
  canvasStream.getTracks().forEach((t) => t.stop());
  const blob = await stopPromise;
  await audioCtx.close().catch(() => {});

  return { blob, extension: ext };
}

export function triggerReelVideoDownload(blob: Blob, extension: 'mp4' | 'webm', lessonTitle: string) {
  const safeName = (lessonTitle || 'Educational_Reel').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 55);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_reel.${extension}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Joins all scenes into one cohesive narration script with clear paragraph breaks
 * so the entire Reel voiceover is generated in ONE single TTS request.
 */
export function buildCombinedReelNarration(scenes: EducationalReelScene[]): string {
  return scenes
    .map((sc) => {
      const cleaned = (sc.narration || sc.caption || sc.headline || '').trim();
      if (!cleaned) return '';
      return /[.!؟?…]$/.test(cleaned) ? cleaned : `${cleaned}.`;
    })
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 3550);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function encodePcmSliceToWavBase64(
  samples: Float32Array,
  sampleRate: number,
  startSample: number,
  endSample: number
): string {
  const safeStart = Math.max(0, Math.min(samples.length, Math.floor(startSample)));
  const safeEnd = Math.max(safeStart + 1, Math.min(samples.length, Math.floor(endSample)));
  const length = safeEnd - safeStart;
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, length * 2, true);

  let offset = 44;
  for (let i = safeStart; i < safeEnd; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return uint8ArrayToBase64(new Uint8Array(buffer));
}

/**
 * Splits a single master WAV voiceover cleanly across all Reel scenes by locating
 * natural silence valleys near each scene's character-weighted expected boundary.
 */
export async function splitMasterVoiceoverAcrossScenes(
  audioBase64: string,
  scenes: EducationalReelScene[]
): Promise<Record<string, { audioBase64: string; mimeType: string; durationSec: number }>> {
  const result: Record<string, { audioBase64: string; mimeType: string; durationSec: number }> = {};
  if (scenes.length === 0) return result;
  if (scenes.length === 1) {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const buf = await ctx.decodeAudioData(base64ToArrayBuffer(audioBase64));
      result[scenes[0].id] = { audioBase64, mimeType: 'audio/wav', durationSec: buf.duration };
    } finally {
      await ctx.close().catch(() => {});
    }
    return result;
  }

  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();

  try {
    const audioBuffer = await audioCtx.decodeAudioData(base64ToArrayBuffer(audioBase64));
    const samples = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = samples.length;

    // Weight each scene by spoken characters (+ small pause weight)
    const weights = scenes.map((sc) => {
      const text = (sc.narration || sc.caption || sc.headline || '').replace(/\s+/g, '');
      return Math.max(18, text.length + 12);
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    // Precompute 40ms RMS energy envelope for fast silence-valley search
    const frameSamples = Math.max(1, Math.floor(sampleRate * 0.04));
    const frameCount = Math.max(1, Math.ceil(totalSamples / frameSamples));
    const rms = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
      const s0 = f * frameSamples;
      const s1 = Math.min(totalSamples, s0 + frameSamples);
      let sumSq = 0;
      for (let i = s0; i < s1; i++) {
        sumSq += samples[i] * samples[i];
      }
      rms[f] = Math.sqrt(sumSq / Math.max(1, s1 - s0));
    }

    const boundaries: number[] = [0];
    let cumulativeWeight = 0;
    const minSceneSamples = Math.floor(sampleRate * 1.6);

    for (let i = 0; i < scenes.length - 1; i++) {
      cumulativeWeight += weights[i];
      const expectedSample = Math.round((cumulativeWeight / totalWeight) * totalSamples);
      const remainingScenes = scenes.length - 1 - i;

      const minAllowed = boundaries[i] + minSceneSamples;
      const maxAllowed = totalSamples - remainingScenes * minSceneSamples;
      const searchRadius = Math.floor(sampleRate * 2.1);
      const winStart = Math.max(minAllowed, expectedSample - searchRadius);
      const winEnd = Math.min(maxAllowed, expectedSample + searchRadius);

      if (winEnd <= winStart) {
        boundaries.push(Math.max(minAllowed, Math.min(maxAllowed, expectedSample)));
        continue;
      }

      const startFrame = Math.floor(winStart / frameSamples);
      const endFrame = Math.min(frameCount - 1, Math.floor(winEnd / frameSamples));
      const expectedFrame = expectedSample / frameSamples;
      const radiusFrames = Math.max(1, (endFrame - startFrame) / 2);

      let bestFrame = Math.round(Math.max(startFrame, Math.min(endFrame, expectedFrame)));
      let bestScore = Number.POSITIVE_INFINITY;

      for (let f = startFrame; f <= endFrame; f++) {
        // Average 3 adjacent frames (~120ms) to favor true inter-sentence pauses over single clicks
        const localEnergy =
          ((rms[Math.max(0, f - 1)] || 0) + rms[f] + (rms[Math.min(frameCount - 1, f + 1)] || 0)) / 3;
        const distPenalty = Math.abs(f - expectedFrame) / radiusFrames;
        const score = localEnergy + distPenalty * 0.015;
        if (score < bestScore) {
          bestScore = score;
          bestFrame = f;
        }
      }

      boundaries.push(Math.min(totalSamples - 1, Math.round((bestFrame + 0.5) * frameSamples)));
    }

    boundaries.push(totalSamples);

    for (let i = 0; i < scenes.length; i++) {
      const start = boundaries[i];
      const end = boundaries[i + 1];
      const wavB64 = encodePcmSliceToWavBase64(samples, sampleRate, start, end);
      result[scenes[i].id] = {
        audioBase64: wavB64,
        mimeType: 'audio/wav',
        durationSec: Math.max(1, (end - start) / sampleRate),
      };
    }

    return result;
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
