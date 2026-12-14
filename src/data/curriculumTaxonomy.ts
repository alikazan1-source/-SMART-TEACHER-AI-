export interface StageDefinition {
  id: 'primary' | 'middle' | 'high' | 'hawza';
  labelAr: string;
  labelEn: string;
  gradesAr: string[];
  gradesEn: string[];
}

export const CURRICULUM_STAGES: StageDefinition[] = [
  {
    id: 'primary',
    labelAr: 'المرحلة الابتدائية',
    labelEn: 'Primary School',
    gradesAr: [
      'الصف الأول',
      'الصف الثاني',
      'الصف الثالث',
      'الصف الرابع',
      'الصف الخامس',
    ],
    gradesEn: ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'],
  },
  {
    id: 'middle',
    labelAr: 'المرحلة المتوسطة',
    labelEn: 'Middle School',
    gradesAr: [
      'الصف السادس',
      'الصف السابع',
      'الصف الثامن',
      'الصف التاسع',
    ],
    gradesEn: ['Grade 6', 'Grade 7', 'Grade 8', 'Grade 9'],
  },
  {
    id: 'high',
    labelAr: 'المرحلة الثانوية',
    labelEn: 'High School',
    gradesAr: [
      'الصف العاشر',
      'الصف الحادي عشر',
      'الصف الثاني عشر',
    ],
    gradesEn: ['Grade 10', 'Grade 11', 'Grade 12'],
  },
  {
    id: 'hawza',
    labelAr: 'التعليم الحوزوي',
    labelEn: 'Hawza (Seminary)',
    gradesAr: ['مرحلة المقدمات', 'مرحلة السطوح', 'البحث الخارج'],
    gradesEn: ['Muqaddimat (Foundations)', 'Sutuh (Intermediate)', 'Bahth al-Kharij (Advanced)'],
  },
];

export const SEMESTERS_LIST = [
  { id: 'first', labelAr: 'الفصل الدراسي الأول', labelEn: 'First Semester' },
  { id: 'second', labelAr: 'الفصل الدراسي الثاني', labelEn: 'Second Semester' },
  { id: 'third', labelAr: 'الفصل الدراسي الثالث', labelEn: 'Third Semester' },
];

export const ALL_GRADES_AR: string[] = CURRICULUM_STAGES.flatMap((s) => s.gradesAr);

/**
 * Infers a canonical stage ID from free-text stage or grade strings so legacy
 * and AI-inferred lessons group accurately into stage folders.
 */
export function inferStageId(stage?: string, grade?: string): StageDefinition['id'] | 'other' {
  const combined = `${stage || ''} ${grade || ''}`.toLowerCase();

  // Check Hawza first
  if (
    combined.includes('حوز') ||
    combined.includes('المقدمات') ||
    combined.includes('السطوح') ||
    combined.includes('البحث الخارج') ||
    combined.includes('hawza') ||
    combined.includes('seminary') ||
    combined.includes('muqaddimat') ||
    combined.includes('sutuh') ||
    combined.includes('kharij')
  ) {
    return 'hawza';
  }

  // Check High School (Grades 10-12)
  if (
    combined.includes('ثانوي') ||
    combined.includes('ثانوية') ||
    combined.includes('العاشر') ||
    combined.includes('الحادي عشر') ||
    combined.includes('الثاني عشر') ||
    combined.includes('high') ||
    combined.includes('secondary') ||
    /\bgrade\s*1[0-2]\b/.test(combined)
  ) {
    return 'high';
  }

  // Check Middle School (Grades 6-9)
  if (
    combined.includes('متوسط') ||
    combined.includes('متوسطة') ||
    combined.includes('إعدادي') ||
    combined.includes('السادس') ||
    combined.includes('السابع') ||
    combined.includes('الثامن') ||
    combined.includes('التاسع') ||
    combined.includes('middle') ||
    /\bgrade\s*[6-9]\b/.test(combined)
  ) {
    return 'middle';
  }

  // Check Primary School (Grades 1-5)
  if (
    combined.includes('ابتدائي') ||
    combined.includes('ابتدائية') ||
    combined.includes('أساسي') ||
    combined.includes('الأول') ||
    combined.includes('الاول') ||
    combined.includes('الثاني') ||
    combined.includes('الثالث') ||
    combined.includes('الرابع') ||
    combined.includes('الخامس') ||
    combined.includes('primary') ||
    combined.includes('elementary') ||
    /\bgrade\s*[1-5]\b/.test(combined)
  ) {
    return 'primary';
  }

  return 'other';
}

export function findStageDefinition(stageLabelOrId: string): StageDefinition | undefined {
  return CURRICULUM_STAGES.find(
    (s) => s.id === stageLabelOrId || s.labelAr === stageLabelOrId || s.labelEn === stageLabelOrId
  );
}

export function getGradesForStage(stageLabelOrId: string, isRtl: boolean): string[] {
  const found = findStageDefinition(stageLabelOrId);
  if (!found) {
    return isRtl ? ALL_GRADES_AR : CURRICULUM_STAGES.flatMap((s) => s.gradesEn);
  }
  return isRtl ? found.gradesAr : found.gradesEn;
}

export function normalizeSemesterKey(semester?: string): 'first' | 'second' | 'third' | 'other' {
  const s = (semester || '').toLowerCase();
  if (s.includes('أول') || s.includes('اول') || s.includes('first') || s.includes('1')) return 'first';
  if (s.includes('ثان') || s.includes('second') || s.includes('2')) return 'second';
  if (s.includes('ثالث') || s.includes('third') || s.includes('3')) return 'third';
  return 'other';
}
