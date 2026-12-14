import type {
  AppLanguage,
  EducationalGame,
  EducationalGameType,
  GameAgeGroup,
  GameDifficulty,
  GameMemoryPair,
  GameMillionaireQuestion,
  GamePathStation,
  GameSortBucket,
  GameSortItem,
  GameWordPuzzle,
  LessonProject,
} from '../types/lesson';

export const DIFFICULTY_LIST: {
  id: GameDifficulty;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}[] = [
  {
    id: 'easy',
    labelAr: 'سهل وميسّر',
    labelEn: 'Easy',
    descAr: 'أسئلة مباشرة وتلميحات مساعدة',
    descEn: 'Direct recall with helpful scaffolds',
  },
  {
    id: 'medium',
    labelAr: 'متوسط متدرّج',
    labelEn: 'Medium',
    descAr: 'توازن بين الفهم والتطبيق',
    descEn: 'Balanced comprehension & application',
  },
  {
    id: 'hard',
    labelAr: 'تحدٍ متقدّم',
    labelEn: 'Hard',
    descAr: 'تحليل ومقارنة وإيقاع أسرع',
    descEn: 'Analytical challenges & brisk pace',
  },
];

export const MILLIONAIRE_PRIZE_LADDER = [100, 250, 500, 1000, 2500, 10000, 50000, 1000000];

export interface AgeGroupProfile {
  id: GameAgeGroup;
  labelAr: string;
  labelEn: string;
  ageRangeAr: string;
  ageRangeEn: string;
  gradesAr: string;
  gradesEn: string;
  descriptionAr: string;
  descriptionEn: string;
  accentHex: string;
  surfaceBg: string;
  defaultEnableTimer: boolean;
  defaultTimeSeconds: number;
  defaultEnableLives: boolean;
  defaultMaxLives: number;
  defaultItemCount: number;
  addWordDistractors: number;
}

export const AGE_GROUP_PROFILES: Record<GameAgeGroup, AgeGroupProfile> = {
  early_primary: {
    id: 'early_primary',
    labelAr: 'الحلقة الأولى',
    labelEn: 'Early Primary',
    ageRangeAr: '6 – 9 سنوات',
    ageRangeEn: 'Ages 6–9',
    gradesAr: 'الصفوف 1 – 3 الأساسي',
    gradesEn: 'Grades 1–3',
    descriptionAr: 'بطاقات كبيرة، عبارات قصيرة جدًا، تشجيع لطيف بدون ضغط وقت.',
    descriptionEn: 'Large friendly cards, short phrases, gentle feedback without time pressure.',
    accentHex: '#EA580C',
    surfaceBg: '#FFFBF5',
    defaultEnableTimer: false,
    defaultTimeSeconds: 45,
    defaultEnableLives: false,
    defaultMaxLives: 5,
    defaultItemCount: 5,
    addWordDistractors: 0,
  },
  upper_primary: {
    id: 'upper_primary',
    labelAr: 'الحلقة الثانية',
    labelEn: 'Upper Primary',
    ageRangeAr: '9 – 12 سنة',
    ageRangeEn: 'Ages 9–12',
    gradesAr: 'الصفوف 4 – 6 الأساسي',
    gradesEn: 'Grades 4–6',
    descriptionAr: 'تحديات استكشافية متوازنة، تلميحات ذكية، ومضاعفة نقاط عند التتابع.',
    descriptionEn: 'Balanced discovery challenges, helpful hints, and streak multipliers.',
    accentHex: '#0D9488',
    surfaceBg: '#F4FBF9',
    defaultEnableTimer: true,
    defaultTimeSeconds: 40,
    defaultEnableLives: true,
    defaultMaxLives: 4,
    defaultItemCount: 6,
    addWordDistractors: 2,
  },
  middle_school: {
    id: 'middle_school',
    labelAr: 'المرحلة المتوسطة',
    labelEn: 'Middle School',
    ageRangeAr: '12 – 15 سنة',
    ageRangeEn: 'Ages 12–15',
    gradesAr: 'الصفوف 7 – 9 المتوسط',
    gradesEn: 'Grades 7–9',
    descriptionAr: 'تحليل وتطبيق مفاهيم، إيقاع سريع ومؤقت تنافسي مع تعليل فوري.',
    descriptionEn: 'Analytical & applied play, brisk timed rounds with immediate explanations.',
    accentHex: '#7C3AED',
    surfaceBg: '#F8F6FF',
    defaultEnableTimer: true,
    defaultTimeSeconds: 30,
    defaultEnableLives: true,
    defaultMaxLives: 3,
    defaultItemCount: 6,
    addWordDistractors: 3,
  },
  high_school_hawza: {
    id: 'high_school_hawza',
    labelAr: 'الثانوية والحوزوي',
    labelEn: 'High School & Seminary',
    ageRangeAr: '15+ سنة',
    ageRangeEn: 'Ages 15+',
    gradesAr: 'الصفوف 10 – 12 والحوزوي',
    gradesEn: 'Grades 10–12 & Hawza',
    descriptionAr: 'دقة مصطلحية واستدلالية، تصنيف علمي متقدم، وتحدٍ زمني محفّز.',
    descriptionEn: 'Scholarly precision, nuanced distinctions, and fast strategic play.',
    accentHex: '#0B1F3A',
    surfaceBg: '#F7F9FC',
    defaultEnableTimer: true,
    defaultTimeSeconds: 25,
    defaultEnableLives: true,
    defaultMaxLives: 3,
    defaultItemCount: 7,
    addWordDistractors: 4,
  },
};

export const AGE_GROUP_LIST: AgeGroupProfile[] = [
  AGE_GROUP_PROFILES.early_primary,
  AGE_GROUP_PROFILES.upper_primary,
  AGE_GROUP_PROFILES.middle_school,
  AGE_GROUP_PROFILES.high_school_hawza,
];

export interface GameTypeMeta {
  id: EducationalGameType;
  titleAr: string;
  titleEn: string;
  taglineAr: string;
  taglineEn: string;
  bestForAr: string;
  bestForEn: string;
  accentBg: string;
}

export const GAME_TYPE_LIST: GameTypeMeta[] = [
  {
    id: 'memory_match',
    titleAr: 'تطابق البطاقات',
    titleEn: 'Memory Match',
    taglineAr: 'اقلب البطاقات لربط كل مفهوم بتعريفه أو دليله في أقل عدد من المحاولات.',
    taglineEn: 'Flip cards to pair each lesson concept with its definition or example.',
    bestForAr: 'مناسب لكل الأعمار · رائع للحلقة الأولى والثانية',
    bestForEn: 'All ages · Great for primary grades',
    accentBg: 'bg-pink-600',
  },
  {
    id: 'concept_sort',
    titleAr: 'فرز وتصنيف المفاهيم',
    titleEn: 'Concept Sorter',
    taglineAr: 'صنّف بطاقات الدرس بسرعة في السلال الصحيحة مع مضاعف تتابع وتعليل فوري.',
    taglineEn: 'Sort incoming lesson items rapidly into the right thematic buckets.',
    bestForAr: 'ممتاز للحلقة الثانية والمتوسطة والثانوية',
    bestForEn: 'Ideal for upper primary to high school',
    accentBg: 'bg-teal-600',
  },
  {
    id: 'treasure_path',
    titleAr: 'رحلة الكنز المعرفي',
    titleEn: 'Knowledge Treasure Path',
    taglineAr: 'تقدّم عبر خريطة محطات متدرجة واجتز التحديات للوصول إلى كنز الدرس.',
    taglineEn: 'Advance across a visual station map solving progressive challenges.',
    bestForAr: 'مناسب لجميع المراحل · تدرّج مشوّق',
    bestForEn: 'All ages · Engaging progression',
    accentBg: 'bg-amber-600',
  },
  {
    id: 'word_builder',
    titleAr: 'تركيب الكلمة والمفهوم',
    titleEn: 'Word & Concept Builder',
    taglineAr: 'اكتشف المصطلح الأساسي من اللغز وركّب حروفه بالبلاطات التفاعلية.',
    taglineEn: 'Decode lesson clues and assemble key terms from scrambled letter tiles.',
    bestForAr: 'رائع لترسيخ المصطلحات للابتدائي والمتوسط',
    bestForEn: 'Great for vocabulary mastery',
    accentBg: 'bg-violet-600',
  },
  {
    id: 'mini_millionaire',
    titleAr: 'من سيربح المليون (مصغّرة)',
    titleEn: 'Mini Millionaire Ladder',
    taglineAr: 'سلّم جوائز متدرّج الصعوبة مع وسائل مساعدة (حذف إجابتين، تلميح، وتصويت الصف).',
    taglineEn: 'Progressive prize ladder with 50:50, Hint, and Class Poll lifelines.',
    bestForAr: 'حماسي لجميع المراحل · مثالي للمراجعة الصفية',
    bestForEn: 'Thrilling for all ages · Ideal for class review',
    accentBg: 'bg-[#0B1F3A]',
  },
];

export function inferAgeGroupFromProject(stage?: string, grade?: string): GameAgeGroup {
  const combined = `${stage || ''} ${grade || ''}`.toLowerCase();
  if (
    combined.includes('حوز') ||
    combined.includes('ثانو') ||
    combined.includes('عاشر') ||
    combined.includes('حادي عشر') ||
    combined.includes('ثاني عشر') ||
    combined.includes('hawza') ||
    combined.includes('high') ||
    combined.includes('secondary') ||
    combined.includes('10') ||
    combined.includes('11') ||
    combined.includes('12')
  ) {
    return 'high_school_hawza';
  }
  if (
    combined.includes('متوسط') ||
    combined.includes('إعدادي') ||
    combined.includes('اعدادي') ||
    combined.includes('سابع') ||
    combined.includes('ثامن') ||
    combined.includes('تاسع') ||
    combined.includes('middle') ||
    combined.includes('7') ||
    combined.includes('8') ||
    combined.includes('9')
  ) {
    return 'middle_school';
  }
  if (
    combined.includes('حلقة أولى') ||
    combined.includes('حلقة اولى') ||
    combined.includes('الأول الأساسي') ||
    combined.includes('الثاني الأساسي') ||
    combined.includes('الثالث الأساسي') ||
    combined.includes('الأول الابتدائي') ||
    combined.includes('الثاني الابتدائي') ||
    combined.includes('الثالث الابتدائي') ||
    combined.includes('grade 1') ||
    combined.includes('grade 2') ||
    combined.includes('grade 3') ||
    combined.includes('early')
  ) {
    return 'early_primary';
  }
  return 'upper_primary';
}

export function cleanWordForTiles(raw: string): string {
  return (raw || '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[.,،؛:!؟"'()[\]{}\-–—]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getGameItemCount(game?: EducationalGame): number {
  if (!game) return 0;
  if (game.gameType === 'memory_match') return game.memoryPairs?.length || 0;
  if (game.gameType === 'concept_sort') return game.sortItems?.length || 0;
  if (game.gameType === 'treasure_path') return game.pathStations?.length || 0;
  if (game.gameType === 'word_builder') return game.wordPuzzles?.length || 0;
  if (game.gameType === 'mini_millionaire') return game.millionaireQuestions?.length || 0;
  return 0;
}

export function recommendedDifficultyForAge(ageGroup: GameAgeGroup): GameDifficulty {
  if (ageGroup === 'early_primary') return 'easy';
  if (ageGroup === 'high_school_hawza') return 'hard';
  return 'medium';
}

/**
 * Generates a ready-to-play, age-adapted educational game strictly from existing
 * lesson content (analysis, interactiveLesson, questionBank, lessonPlan) so teachers
 * have instant gameplay even offline or in demo mode.
 */
export function buildFallbackEducationalGame(
  project: LessonProject,
  ageGroup: GameAgeGroup,
  gameType: EducationalGameType,
  lang: AppLanguage,
  difficulty?: GameDifficulty
): EducationalGame {
  const isRtl = lang === 'ar';
  const profile = AGE_GROUP_PROFILES[ageGroup];
  const resolvedDiff = difficulty || recommendedDifficultyForAge(ageGroup);
  const nowIso = new Date().toISOString();

  const concepts = project.analysis?.concepts || [];
  const flashcards = project.interactiveLesson?.flashcards || [];
  const dragPairs = project.interactiveLesson?.dragMatchActivity?.pairs || [];
  const mcqs = project.interactiveLesson?.mcqQuestions || [];
  const qBank = project.questionBank || [];
  const stages = project.lessonPlan?.contentStages || [];
  const objectives = project.lessonPlan?.objectives || [];

  const baseGame: EducationalGame = {
    id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: isRtl
      ? `${GAME_TYPE_LIST.find((g) => g.id === gameType)?.titleAr || 'لعبة الدرس'}: ${project.title}`
      : `${GAME_TYPE_LIST.find((g) => g.id === gameType)?.titleEn || 'Lesson Game'}: ${project.title}`,
    subtitle: isRtl
      ? `لعبة تفاعلية مكيّفة لـ ${profile.labelAr} (${profile.ageRangeAr})`
      : `Interactive game tailored for ${profile.labelEn} (${profile.ageRangeEn})`,
    ageGroup,
    difficulty: resolvedDiff,
    gameType,
    themeColor: gameType === 'mini_millionaire' ? '#0B1F3A' : profile.accentHex,
    enableTimer: resolvedDiff === 'hard' ? true : profile.defaultEnableTimer,
    timePerTurnSeconds:
      resolvedDiff === 'easy'
        ? Math.min(60, profile.defaultTimeSeconds + 15)
        : resolvedDiff === 'hard'
        ? Math.max(15, profile.defaultTimeSeconds - 8)
        : profile.defaultTimeSeconds,
    enableLives: profile.defaultEnableLives,
    maxLives: profile.defaultMaxLives,
    enableSound: true,
    enableHints: true,
    teacherNotes: isRtl
      ? `صُمّمت اللعبة لمستوى ${profile.labelAr} (${profile.gradesAr}). يمكنك تشغيلها جماعيًا على لوح الصف أو فرديًا عبر رابط المشاركة.`
      : `Tailored for ${profile.labelEn} (${profile.gradesEn}). Play whole-class on the board or share with students.`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (gameType === 'memory_match') {
    const pairs: GameMemoryPair[] = [];
    const seen = new Set<string>();

    for (const c of concepts) {
      const a = c.term.trim().slice(0, 70);
      const b = c.definition.trim().slice(0, ageGroup === 'early_primary' ? 75 : 120);
      if (a && b && !seen.has(a)) {
        seen.add(a);
        pairs.push({
          id: `mp_${pairs.length + 1}`,
          cardA: a,
          cardB: b,
          explanation: `${a}: ${b}`,
          pageRef: c.pageRef,
        });
      }
    }
    for (const p of dragPairs) {
      if (pairs.length >= profile.defaultItemCount) break;
      const a = p.left.trim().slice(0, 70);
      const b = p.right.trim().slice(0, 110);
      if (a && b && !seen.has(a)) {
        seen.add(a);
        pairs.push({
          id: `mp_${pairs.length + 1}`,
          cardA: a,
          cardB: b,
          explanation: `${a} ⇄ ${b}`,
        });
      }
    }
    for (const f of flashcards) {
      if (pairs.length >= profile.defaultItemCount) break;
      const a = f.front.trim().slice(0, 70);
      const b = f.back.trim().slice(0, 110);
      if (a && b && !seen.has(a)) {
        seen.add(a);
        pairs.push({
          id: `mp_${pairs.length + 1}`,
          cardA: a,
          cardB: b,
          explanation: f.back.trim().slice(0, 150),
          pageRef: f.pageRef,
        });
      }
    }
    for (const st of stages) {
      if (pairs.length >= 4) break;
      const a = st.title.trim().slice(0, 60);
      const b = (st.keyPoints[0] || st.summary).trim().slice(0, 100);
      if (a && b && !seen.has(a)) {
        seen.add(a);
        pairs.push({
          id: `mp_${pairs.length + 1}`,
          cardA: a,
          cardB: b,
          explanation: st.summary.trim().slice(0, 150),
          pageRef: st.pageRef,
        });
      }
    }
    while (pairs.length < 4) {
      const idx = pairs.length + 1;
      pairs.push({
        id: `mp_${idx}`,
        cardA: isRtl ? `مفهوم أساسي ${idx}` : `Key Concept ${idx}`,
        cardB: isRtl ? `فكرة مرتبطة بدرس ${project.title}` : `Core idea from ${project.title}`,
        explanation: isRtl ? 'مراجعة أساسية لأفكار الدرس.' : 'Core lesson review.',
      });
    }
    baseGame.memoryPairs = pairs.slice(0, profile.defaultItemCount);
    return baseGame;
  }

  if (gameType === 'concept_sort') {
    // Check if electronicCompetition has a categorization question we can adapt directly
    const existingCat = project.electronicCompetition?.questions?.find(
      (q) => q.type === 'categorization' && (q.categories?.length || 0) >= 2 && (q.categorizationItems?.length || 0) >= 4
    );
    if (existingCat && existingCat.categories && existingCat.categorizationItems) {
      const colors = ['#0F766E', '#1D4ED8', '#B45309'];
      baseGame.sortBuckets = existingCat.categories.slice(0, 3).map((label, idx) => ({
        id: `bkt_${idx + 1}`,
        label,
        color: colors[idx % colors.length],
      }));
      baseGame.sortItems = existingCat.categorizationItems.map((it, idx) => ({
        id: `si_${idx + 1}`,
        text: it.text,
        bucketIndex: Math.min(baseGame.sortBuckets!.length - 1, Math.max(0, it.categoryIndex)),
        explanation: existingCat.pedagogicalFeedback || (isRtl ? 'ينتمي هذا العنصر إلى هذه الفئة وفق نص الدرس.' : 'Belongs to this category per lesson.'),
      }));
      return baseGame;
    }

    const buckets: GameSortBucket[] =
      stages.length >= 2
        ? stages.slice(0, ageGroup === 'early_primary' ? 2 : Math.min(3, stages.length)).map((st, idx) => ({
            id: `bkt_${idx + 1}`,
            label: st.title.trim().slice(0, 42),
            color: ['#0F766E', '#1D4ED8', '#B45309'][idx % 3],
          }))
        : [
            { id: 'bkt_1', label: isRtl ? 'عبارات صحيحة من الدرس' : 'Accurate Lesson Facts', color: '#0F766E' },
            { id: 'bkt_2', label: isRtl ? 'تحتاج تصحيحًا / غير دقيقة' : 'Needs Correction', color: '#B45309' },
          ];

    const items: GameSortItem[] = [];
    if (stages.length >= 2) {
      buckets.forEach((bkt, bIdx) => {
        const st = stages[bIdx];
        const pts = st?.keyPoints?.length ? st.keyPoints : [st?.summary || project.title];
        pts.slice(0, 3).forEach((pt) => {
          items.push({
            id: `si_${items.length + 1}`,
            text: pt.trim().slice(0, 110),
            bucketIndex: bIdx,
            explanation: isRtl ? `يرتبط هذا العنصر بمحور «${bkt.label}».` : `Relates to "${bkt.label}".`,
            pageRef: st?.pageRef,
          });
        });
      });
    } else {
      const tfs = project.interactiveLesson?.trueFalseQuestions || [];
      tfs.slice(0, 6).forEach((tf) => {
        items.push({
          id: `si_${items.length + 1}`,
          text: tf.statement.trim().slice(0, 115),
          bucketIndex: tf.isTrue ? 0 : 1,
          explanation: tf.explanation,
          pageRef: tf.pageRef,
        });
      });
    }

    if (items.length < 4) {
      concepts.slice(0, 4).forEach((c, idx) => {
        items.push({
          id: `si_${items.length + 1}`,
          text: `${c.term}: ${c.definition.slice(0, 70)}`,
          bucketIndex: idx % buckets.length,
          explanation: c.definition.slice(0, 140),
        });
      });
    }
    baseGame.sortBuckets = buckets;
    baseGame.sortItems = items.slice(0, 10);
    return baseGame;
  }

  if (gameType === 'treasure_path') {
    const stations: GamePathStation[] = [];
    const maxOpts = ageGroup === 'early_primary' ? 3 : 4;

    for (const q of mcqs) {
      if (stations.length >= profile.defaultItemCount) break;
      let opts = q.options.slice(0, maxOpts);
      let cIdx = q.correctIndex;
      if (cIdx >= opts.length && q.options[cIdx]) {
        opts = [q.options[cIdx], ...q.options.filter((_, i) => i !== cIdx).slice(0, maxOpts - 1)];
        cIdx = 0;
      }
      stations.push({
        id: `st_${stations.length + 1}`,
        title: isRtl ? `المحطة ${stations.length + 1}` : `Station ${stations.length + 1}`,
        challenge: q.question,
        options: opts,
        correctIndex: Math.max(0, Math.min(opts.length - 1, cIdx)),
        hint: isRtl ? 'تذكّر الأفكار الأساسية التي ناقشناها في الدرس.' : 'Recall the main concept covered in the lesson.',
        rewardFact: q.feedback || (isRtl ? 'أحسنت! خطوة رائعة نحو الكنز المعرفي.' : 'Well done! Moving closer to the treasure.'),
        pageRef: q.pageRef,
      });
    }

    for (const q of qBank) {
      if (stations.length >= profile.defaultItemCount) break;
      if (q.type === 'mcq' && q.options && q.options.length >= 2) {
        const opts = q.options.slice(0, maxOpts);
        const foundIdx = opts.findIndex((o) => o.trim() === q.answer.trim());
        stations.push({
          id: `st_${stations.length + 1}`,
          title: isRtl ? `محطة التحدي ${stations.length + 1}` : `Challenge ${stations.length + 1}`,
          challenge: q.question,
          options: opts,
          correctIndex: foundIdx >= 0 ? foundIdx : 0,
          hint: isRtl ? 'اقرأ السؤال بتمعن واستبعد الخيار الأبعد عن نص الدرس.' : 'Read carefully and eliminate unlikely choices.',
          rewardFact: q.explanation || q.answer,
          pageRef: q.pageRef,
        });
      } else if (q.type === 'true_false') {
        const isTrueAns = /صح|نعم|true|صحيح/i.test(q.answer);
        stations.push({
          id: `st_${stations.length + 1}`,
          title: isRtl ? `محطة التحقق ${stations.length + 1}` : `Check ${stations.length + 1}`,
          challenge: q.question,
          options: isRtl ? ['عبارة صحيحة ✓', 'عبارة خاطئة ✗'] : ['True ✓', 'False ✗'],
          correctIndex: isTrueAns ? 0 : 1,
          hint: isRtl ? 'تحقق من دقة المعلومة مقارنة بالكتاب المدرسي.' : 'Check this statement against the lesson text.',
          rewardFact: q.explanation || q.answer,
          pageRef: q.pageRef,
        });
      }
    }

    while (stations.length < 4) {
      const idx = stations.length;
      const obj = objectives[idx]?.text || project.title;
      stations.push({
        id: `st_${idx + 1}`,
        title: isRtl ? `المحطة ${idx + 1}` : `Station ${idx + 1}`,
        challenge: isRtl ? `أي من العبارات التالية ينسجم مع هدف الدرس: «${obj.slice(0, 75)}»؟` : `Which statement aligns with: "${obj.slice(0, 75)}"?`,
        options: isRtl
          ? ['تطبيق الفكرة بدقة وفق محتوى الدرس', 'تجاهل شواهد الدرس والاعتماد على التخمين', 'مخالفة المفهوم الأساسي للدرس']
          : ['Apply the idea accurately per the lesson', 'Guess without lesson evidence', 'Contradict the main lesson concept'],
        correctIndex: 0,
        hint: isRtl ? 'اختر العبارة الأكثر التزامًا بأهداف الدرس.' : 'Pick the statement aligned with lesson objectives.',
        rewardFact: isRtl ? 'ممتاز! تابِع التقدّم في خريطة الدرس.' : 'Great work! Continue on the map.',
      });
    }

    baseGame.pathStations = stations.slice(0, profile.defaultItemCount);
    return baseGame;
  }

  if (gameType === 'mini_millionaire') {
    const mQs: GameMillionaireQuestion[] = [];
    const targetLen = Math.min(8, Math.max(5, profile.defaultItemCount));

    const pushCandidate = (
      question: string,
      rawOptions: string[],
      correctIndex: number,
      hint: string,
      explanation: string,
      pageRef?: string
    ) => {
      if (mQs.length >= targetLen) return;
      const opts = rawOptions.slice(0, 4);
      while (opts.length < 4) {
        opts.push(isRtl ? `خيار إضافي ${opts.length + 1}` : `Choice ${opts.length + 1}`);
      }
      const lvl = mQs.length;
      mQs.push({
        id: `mq_${lvl + 1}`,
        level: lvl + 1,
        prize: MILLIONAIRE_PRIZE_LADDER[Math.min(MILLIONAIRE_PRIZE_LADDER.length - 1, lvl)] || 1000,
        question,
        options: opts,
        correctIndex: Math.max(0, Math.min(3, correctIndex)),
        hint,
        explanation,
        pageRef,
      });
    };

    for (const q of mcqs) {
      pushCandidate(
        q.question,
        q.options,
        q.correctIndex,
        isRtl ? 'تذكّر الفكرة الرئيسية التي وردت في نص الدرس.' : 'Recall the main concept in the lesson.',
        q.feedback || (isRtl ? 'إجابة صحيحة تقرّبك من المليون المعرفي!' : 'Correct! Climbing the ladder!'),
        q.pageRef
      );
    }

    for (const q of qBank) {
      if (q.type === 'mcq' && q.options && q.options.length >= 2) {
        const foundIdx = q.options.findIndex((o) => o.trim() === q.answer.trim());
        pushCandidate(
          q.question,
          q.options,
          foundIdx >= 0 ? foundIdx : 0,
          isRtl ? 'استبعد الخيارين الأبعد عن مفاهيم الدرس.' : 'Eliminate choices furthest from the lesson.',
          q.explanation || q.answer,
          q.pageRef
        );
      }
    }

    for (const c of concepts) {
      if (mQs.length >= targetLen) break;
      const distractors = concepts
        .filter((other) => other.term !== c.term)
        .slice(0, 3)
        .map((other) => other.term);
      while (distractors.length < 3) {
        distractors.push(isRtl ? `مفهوم مغاير ${distractors.length + 1}` : `Other term ${distractors.length + 1}`);
      }
      const opts = [c.term, ...distractors];
      pushCandidate(
        isRtl ? `ما المصطلح الذي يُقصد به: «${c.definition.slice(0, 140)}»؟` : `Which term matches: "${c.definition.slice(0, 140)}"?`,
        opts,
        0,
        isRtl ? `يبدأ بالحرف «${c.term.trim()[0] || ''}».` : `Starts with "${c.term.trim()[0] || ''}".`,
        `${c.term}: ${c.definition}`,
        c.pageRef
      );
    }

    while (mQs.length < 5) {
      const idx = mQs.length;
      const obj = objectives[idx]?.text || project.title;
      pushCandidate(
        isRtl ? `أي خيار يعبّر بدقة عن محور درس «${project.title}» (${obj.slice(0, 65)})؟` : `Which option accurately reflects "${project.title}"?`,
        isRtl
          ? [
              'الالتزام بالمفهوم والشواهد الواردة في الدرس',
              'الاعتماد على معلومة غير مرتبطة بالدرس',
              'تجاهل الأمثلة التطبيقية للدرس',
              'الخلط بين المفاهيم المتعارضة',
            ]
          : [
              'Applying the lesson concept and evidence accurately',
              'Using unrelated outside guesses',
              'Ignoring lesson examples',
              'Conflicting conceptual definitions',
            ],
        0,
        isRtl ? 'اختر العبارة الأكثر دقة والتزامًا بالدرس.' : 'Choose the most accurate lesson-grounded statement.',
        isRtl ? 'أحسنت! خطوة ثابتة نحو قمة السلّم.' : 'Great choice! Moving up the ladder.'
      );
    }

    if (mQs.length > 0) {
      mQs[mQs.length - 1].prize = 1000000;
    }
    baseGame.millionaireQuestions = mQs;
    return baseGame;
  }

  // word_builder
  const puzzles: GameWordPuzzle[] = [];
  const seenWords = new Set<string>();
  const addWordCandidate = (wordRaw: string, clue: string, hint: string, category?: string, pageRef?: string) => {
    const cleaned = cleanWordForTiles(wordRaw);
    const compact = cleaned.replace(/\s+/g, '');
    if (compact.length < 3 || compact.length > 16 || seenWords.has(compact)) return;
    seenWords.add(compact);
    puzzles.push({
      id: `wp_${puzzles.length + 1}`,
      clue: clue.trim().slice(0, 200),
      answerWord: cleaned,
      hint: hint.trim().slice(0, 140),
      category,
      pageRef,
    });
  };

  for (const c of concepts) {
    const firstWord = cleanWordForTiles(c.term).split(' ').slice(0, 2).join(' ');
    addWordCandidate(
      firstWord,
      c.definition,
      isRtl ? `يبدأ بالحرف «${firstWord[0] || ''}» ومن مفاهيم الدرس الأساسية.` : `Starts with "${firstWord[0] || ''}".`,
      isRtl ? 'مصطلح من الدرس' : 'Lesson Term',
      c.pageRef
    );
  }
  for (const fb of project.interactiveLesson?.fillBlankQuestions || []) {
    addWordCandidate(
      fb.correctAnswer,
      fb.sentenceWithBlank,
      fb.hint || (isRtl ? 'أكمل الفراغ بالمصطلح المناسب من الدرس.' : 'Complete the blank with the lesson term.'),
      isRtl ? 'إكمال مفهوم' : 'Fill Concept'
    );
  }
  for (const f of flashcards) {
    if (puzzles.length >= profile.defaultItemCount) break;
    const candidate = cleanWordForTiles(f.front).split(' ').slice(0, 2).join(' ');
    addWordCandidate(
      candidate,
      f.back,
      isRtl ? `مصطلح يتكوّن من ${candidate.replace(/\s+/g, '').length} أحرف.` : `${candidate.replace(/\s+/g, '').length} letters.`,
      isRtl ? 'بطاقة معرفية' : 'Key Term',
      f.pageRef
    );
  }
  if (puzzles.length === 0) {
    const titleWord = cleanWordForTiles(project.title).split(' ').find((w) => w.length >= 3) || (isRtl ? 'الدرس' : 'Lesson');
    puzzles.push({
      id: 'wp_1',
      clue: isRtl ? `الكلمة المحورية في عنوان درسنا اليوم (${project.subject})` : `Central keyword from today's lesson (${project.subject})`,
      answerWord: titleWord,
      hint: isRtl ? `تبدأ بحرف «${titleWord[0]}»` : `Starts with "${titleWord[0]}"`,
      category: isRtl ? 'عنوان الدرس' : 'Lesson Title',
    });
  }

  baseGame.wordPuzzles = puzzles.slice(0, profile.defaultItemCount);
  return baseGame;
}

// Gentle Web Audio API Synthesizer (zero external audio file dependencies)
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playGameSound(
  kind: 'click' | 'flip' | 'match' | 'correct' | 'wrong' | 'win',
  enabled: boolean
): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'click' || kind === 'flip') {
      tone(520, 0, 0.08, 'triangle', 0.05);
    } else if (kind === 'match' || kind === 'correct') {
      tone(523.25, 0, 0.12, 'sine', 0.08);
      tone(659.25, 0.09, 0.16, 'sine', 0.08);
    } else if (kind === 'wrong') {
      tone(280, 0, 0.14, 'triangle', 0.06);
      tone(220, 0.1, 0.18, 'triangle', 0.05);
    } else if (kind === 'win') {
      tone(523.25, 0, 0.13, 'sine', 0.08);
      tone(659.25, 0.11, 0.13, 'sine', 0.08);
      tone(783.99, 0.22, 0.15, 'sine', 0.08);
      tone(1046.5, 0.35, 0.28, 'sine', 0.09);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Exports a self-contained offline HTML5 playable game file for classroom projection without internet.
 */
export function downloadStandaloneGameHtml(
  project: LessonProject,
  game: EducationalGame,
  lang: AppLanguage
): void {
  const isRtl = lang === 'ar';
  const profile = AGE_GROUP_PROFILES[game.ageGroup] || AGE_GROUP_PROFILES.upper_primary;
  const serializedGame = JSON.stringify(game).replace(/</g, '\\u003c');

  const html = `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(game.title)}</title>
<style>
  * { box-sizing: border-box; font-family: 'Cairo', 'Tajawal', system-ui, -apple-system, sans-serif; }
  body { margin: 0; background: ${profile.surfaceBg}; color: #0B1F3A; min-height: 100vh; display: flex; flex-direction: column; }
  header { background: #0B1F3A; color: #fff; padding: 14px 22px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; border-bottom: 3px solid #C6A253; }
  .badge { font-size: 12px; color: #E5C97B; font-weight: 700; }
  h1 { margin: 2px 0 0; font-size: 20px; }
  .hud { display: flex; gap: 14px; align-items: center; font-weight: 800; font-size: 14px; }
  .hud span { background: rgba(255,255,255,0.12); padding: 6px 12px; border-radius: 10px; }
  main { flex: 1; max-width: 960px; width: 100%; margin: 24px auto; padding: 0 16px 32px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 24px; box-shadow: 0 6px 24px rgba(11,31,58,0.06); }
  .btn { cursor: pointer; border: none; border-radius: 12px; padding: 12px 20px; font-weight: 800; font-size: 15px; transition: transform .15s, opacity .15s; }
  .btn:hover { transform: translateY(-1px); }
  .btn-primary { background: ${profile.accentHex}; color: #fff; }
  .btn-outline { background: #fff; color: #0B1F3A; border: 2px solid #cbd5e1; }
  .grid-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; margin-top: 16px; }
  .mem-card { min-height: 112px; padding: 14px; border-radius: 16px; border: 2px solid #cbd5e1; background: #0B1F3A; color: #fff; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; text-align: center; font-size: ${game.ageGroup === 'early_primary' ? '17px' : '14px'}; }
  .mem-card.open { background: #fff; color: #0B1F3A; border-color: ${profile.accentHex}; }
  .mem-card.matched { background: #ECFDF5; color: #065F46; border-color: #10B981; cursor: default; }
  .opt-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 16px; }
  .opt-btn { text-align: start; padding: 14px 16px; border-radius: 14px; border: 2px solid #e2e8f0; background: #fff; font-size: ${game.ageGroup === 'early_primary' ? '18px' : '15px'}; font-weight: 700; cursor: pointer; color: #0B1F3A; }
  .opt-btn:hover { border-color: ${profile.accentHex}; background: #F8FAFC; }
  .feedback { margin-top: 16px; padding: 14px 16px; border-radius: 12px; font-weight: 700; font-size: 14px; }
  .fb-ok { background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }
  .fb-err { background: #FEF2F2; color: #991B1B; border: 1px solid #FECACA; }
  .tiles { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 16px; }
  .tile { min-width: 48px; height: 48px; padding: 0 12px; border-radius: 12px; border: 2px solid ${profile.accentHex}; background: #fff; color: #0B1F3A; font-size: 20px; font-weight: 800; cursor: pointer; }
  .slot { min-width: 46px; height: 48px; border-radius: 12px; border: 2px dashed #94a3b8; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 800; background: #F8FAFC; cursor: pointer; }
  .slot.filled { border-style: solid; border-color: #0B1F3A; background: #FEF9C3; }
</style>
</head>
<body>
<header>
  <div>
    <div class="badge">${escapeHtml(project.subject)} · ${escapeHtml(isRtl ? profile.labelAr : profile.labelEn)} (${escapeHtml(isRtl ? profile.ageRangeAr : profile.ageRangeEn)})</div>
    <h1>${escapeHtml(game.title)}</h1>
  </div>
  <div class="hud">
    <span id="hud-score">${isRtl ? 'النقاط' : 'Score'}: 0</span>
    <span id="hud-progress">0 / 0</span>
    <button class="btn btn-outline" style="padding:6px 12px;font-size:13px" onclick="startGame()">${isRtl ? 'إعادة اللعب' : 'Restart'}</button>
  </div>
</header>
<main><div id="stage" class="card"></div></main>
<script>
const GAME = ${serializedGame};
const IS_RTL = ${isRtl ? 'true' : 'false'};
let score = 0;
let idx = 0;

function setHud(progText) {
  document.getElementById('hud-score').textContent = (IS_RTL ? 'النقاط: ' : 'Score: ') + score;
  document.getElementById('hud-progress').textContent = progText;
}

function renderWin(msg) {
  document.getElementById('stage').innerHTML =
    '<div style="text-align:center;padding:24px">' +
    '<div style="font-size:44px">🏆</div>' +
    '<h2>' + (IS_RTL ? 'أحسنت! أتممت اللعبة بنجاح' : 'Well Done! Game Complete') + '</h2>' +
    '<p style="color:#475569;font-weight:700">' + msg + '</p>' +
    '<p style="font-size:24px;font-weight:900;color:${profile.accentHex}">' + score + ' ' + (IS_RTL ? 'نقطة' : 'pts') + '</p>' +
    '<button class="btn btn-primary" onclick="startGame()">' + (IS_RTL ? 'العب مجددًا' : 'Play Again') + '</button>' +
    '</div>';
}

function startGame() {
  score = 0;
  idx = 0;
  if (GAME.gameType === 'memory_match') runMemory();
  else if (GAME.gameType === 'concept_sort') runSort();
  else if (GAME.gameType === 'treasure_path') runTreasure();
  else if (GAME.gameType === 'mini_millionaire') runMillionaire();
  else runWord();
}

function runMillionaire() {
  const qs = GAME.millionaireQuestions || [];
  let fb = '';
  let answered = false;
  function draw() {
    setHud((idx + 1) + ' / ' + qs.length);
    if (idx >= qs.length) return renderWin(IS_RTL ? 'مبارك! وصلت إلى المليون المعرفي!' : 'Congratulations! You won the Million!');
    const q = qs[idx];
    document.getElementById('stage').innerHTML =
      '<div style="font-size:13px;font-weight:800;color:#A58032">' + (IS_RTL ? 'السؤال ' : 'Question ') + (idx + 1) + ' · ' + q.prize.toLocaleString() + ' ' + (IS_RTL ? 'نقطة' : 'pts') + '</div>' +
      '<h2 style="margin:8px 0 14px">' + q.question + '</h2>' +
      '<div class="opt-grid">' + q.options.map((o, oi) => '<button class="opt-btn" onclick="window._ansMil(' + oi + ')">' + o + '</button>').join('') + '</div>' +
      fb +
      (answered ? '<div style="margin-top:14px"><button class="btn btn-primary" onclick="window._nextMil()">' + (IS_RTL ? 'السؤال التالي' : 'Next Question') + '</button></div>' : '');
  }
  window._ansMil = function(oi) {
    if (answered) return;
    answered = true;
    const q = qs[idx];
    if (oi === q.correctIndex) {
      score = q.prize;
      fb = '<div class="feedback fb-ok">★ ' + (q.explanation || '') + '</div>';
    } else {
      fb = '<div class="feedback fb-err">' + (IS_RTL ? 'الإجابة الصحيحة: ' : 'Correct: ') + q.options[q.correctIndex] + '</div>';
    }
    draw();
  };
  window._nextMil = function() { idx++; answered = false; fb = ''; draw(); };
  draw();
}

function runMemory() {
  const pairs = GAME.memoryPairs || [];
  const deck = [];
  pairs.forEach((p, i) => {
    deck.push({ uid: 'a'+i, pid: i, text: p.cardA, exp: p.explanation, matched: false });
    deck.push({ uid: 'b'+i, pid: i, text: p.cardB, exp: p.explanation, matched: false });
  });
  deck.sort(() => Math.random() - 0.5);
  let open = [];
  let matchedCount = 0;
  let lastExp = '';
  let lock = false;
  function draw() {
    setHud(matchedCount + ' / ' + pairs.length);
    if (matchedCount === pairs.length && pairs.length > 0) return renderWin(IS_RTL ? 'طابقت جميع بطاقات الدرس!' : 'Matched all lesson pairs!');
    const html = (lastExp ? '<div class="feedback fb-ok">' + lastExp + '</div>' : '') +
      '<div class="grid-cards">' +
      deck.map((c, i) => {
        const isOpen = open.includes(i) || c.matched;
        return '<button class="mem-card ' + (c.matched ? 'matched' : isOpen ? 'open' : '') + '" onclick="window._flip(' + i + ')">' + (isOpen ? c.text : '✦') + '</button>';
      }).join('') + '</div>';
    document.getElementById('stage').innerHTML = html;
  }
  window._flip = function(i) {
    if (lock || deck[i].matched || open.includes(i)) return;
    open.push(i);
    draw();
    if (open.length === 2) {
      lock = true;
      const [a, b] = open;
      if (deck[a].pid === deck[b].pid) {
        deck[a].matched = deck[b].matched = true;
        matchedCount++;
        score += 100;
        lastExp = deck[a].exp || '';
        open = [];
        lock = false;
        draw();
      } else {
        setTimeout(() => { open = []; lock = false; draw(); }, 900);
      }
    }
  };
  draw();
}

function runSort() {
  const items = (GAME.sortItems || []).slice().sort(() => Math.random() - 0.5);
  const buckets = GAME.sortBuckets || [];
  let fb = '';
  function draw() {
    setHud(idx + ' / ' + items.length);
    if (idx >= items.length) return renderWin(IS_RTL ? 'أنهيت تصنيف جميع مفاهيم الدرس!' : 'Sorted all lesson concepts!');
    const cur = items[idx];
    document.getElementById('stage').innerHTML =
      '<div style="text-align:center"><p style="color:#64748b;font-weight:700">' + (IS_RTL ? 'اختر السلة المناسبة لهذه البطاقة:' : 'Choose the right bucket:') + '</p>' +
      '<div style="font-size:20px;font-weight:900;padding:22px;background:#F8FAFC;border:2px solid #cbd5e1;border-radius:16px;margin:12px 0">' + cur.text + '</div>' +
      '<div class="opt-grid">' + buckets.map((b, bi) => '<button class="btn btn-primary" style="background:' + b.color + '" onclick="window._pickBucket(' + bi + ')">' + b.label + '</button>').join('') + '</div>' +
      fb + '</div>';
  }
  window._pickBucket = function(bi) {
    const cur = items[idx];
    if (bi === cur.bucketIndex) {
      score += 100;
      fb = '<div class="feedback fb-ok">✓ ' + (cur.explanation || '') + '</div>';
    } else {
      fb = '<div class="feedback fb-err">✗ ' + (cur.explanation || '') + '</div>';
    }
    idx++;
    draw();
  };
  draw();
}

function runTreasure() {
  const stations = GAME.pathStations || [];
  let fb = '';
  let answered = false;
  function draw() {
    setHud((idx + 1) + ' / ' + stations.length);
    if (idx >= stations.length) return renderWin(IS_RTL ? 'وصلت إلى الكنز المعرفي للدرس!' : 'You reached the lesson treasure!');
    const st = stations[idx];
    document.getElementById('stage').innerHTML =
      '<div style="font-size:13px;font-weight:800;color:${profile.accentHex}">' + st.title + '</div>' +
      '<h2 style="margin:8px 0 14px">' + st.challenge + '</h2>' +
      '<div class="opt-grid">' + st.options.map((o, oi) => '<button class="opt-btn" onclick="window._ansSt(' + oi + ')">' + o + '</button>').join('') + '</div>' +
      fb +
      (answered ? '<div style="margin-top:14px"><button class="btn btn-primary" onclick="window._nextSt()">' + (IS_RTL ? 'المحطة التالية' : 'Next Station') + '</button></div>' : '');
  }
  window._ansSt = function(oi) {
    if (answered) return;
    answered = true;
    const st = stations[idx];
    if (oi === st.correctIndex) {
      score += 120;
      fb = '<div class="feedback fb-ok">★ ' + (st.rewardFact || '') + '</div>';
    } else {
      fb = '<div class="feedback fb-err">' + (IS_RTL ? 'الإجابة الصحيحة: ' : 'Correct: ') + st.options[st.correctIndex] + '</div>';
    }
    draw();
  };
  window._nextSt = function() { idx++; answered = false; fb = ''; draw(); };
  draw();
}

function runWord() {
  const puzzles = GAME.wordPuzzles || [];
  let chosen = [];
  let pool = [];
  let fb = '';
  function loadPuzzle() {
    if (idx >= puzzles.length) return renderWin(IS_RTL ? 'ركّبت جميع مصطلحات الدرس!' : 'Built all lesson terms!');
    const letters = puzzles[idx].answerWord.replace(/\\s+/g, '').split('');
    pool = letters.map((ch, i) => ({ ch, id: i, used: false })).sort(() => Math.random() - 0.5);
    chosen = [];
    fb = '';
    draw();
  }
  function draw() {
    setHud((idx + 1) + ' / ' + puzzles.length);
    const p = puzzles[idx];
    const targetLen = p.answerWord.replace(/\\s+/g, '').length;
    let slotsHtml = '';
    for (let i = 0; i < targetLen; i++) {
      slotsHtml += '<button class="slot ' + (chosen[i] ? 'filled' : '') + '" onclick="window._rmTile(' + i + ')">' + (chosen[i] ? chosen[i].ch : '') + '</button>';
    }
    document.getElementById('stage').innerHTML =
      '<div style="text-align:center"><h2>' + p.clue + '</h2>' +
      '<div class="tiles">' + slotsHtml + '</div>' +
      '<div class="tiles">' + pool.map((t, ti) => '<button class="tile" ' + (t.used ? 'disabled style="opacity:.25"' : '') + ' onclick="window._addTile(' + ti + ')">' + t.ch + '</button>').join('') + '</div>' +
      fb + '</div>';
  }
  window._addTile = function(ti) {
    if (pool[ti].used) return;
    const p = puzzles[idx];
    const target = p.answerWord.replace(/\\s+/g, '');
    pool[ti].used = true;
    chosen.push(pool[ti]);
    if (chosen.length === target.length) {
      const built = chosen.map((c) => c.ch).join('');
      if (built === target) {
        score += 120;
        idx++;
        return loadPuzzle();
      } else {
        fb = '<div class="feedback fb-err">' + (IS_RTL ? 'جرّب ترتيب الحروف مجددًا!' : 'Try rearranging the letters!') + '</div>';
      }
    }
    draw();
  };
  window._rmTile = function(si) {
    if (!chosen[si]) return;
    chosen[si].used = false;
    chosen.splice(si, 1);
    fb = '';
    draw();
  };
  loadPuzzle();
}

startGame();
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (game.title || project.title || 'lesson_game')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .slice(0, 60);
  a.href = url;
  a.download = `${safeName}_game.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
