export type AppLanguage = 'ar' | 'en';

export type ProjectStatus = 'draft' | 'analyzing' | 'ready' | 'archived';

export type SourceOrigin = 'source' | 'ai_suggestion';

export interface TeacherAppearancePreference {
  mode: 'light' | 'dark';
  colorPreset:
    | 'navy_gold'
    | 'emerald_gold'
    | 'indigo_amber'
    | 'plum_gold'
    | 'slate_teal'
    | 'burgundy_gold'
    | 'custom';
  customColors?: {
    primary: string;
    accent: string;
    canvasLight: string;
  };
  fontId:
    | 'ibm_plex_arabic'
    | 'kufi_arabic'
    | 'naskh_arabic'
    | 'tajawal_cairo'
    | 'almarai'
    | 'readex_pro'
    | 'amiri';
  fontScale: number;
  comfortableReading?: boolean;
}

export interface TeacherProfile {
  uid: string;
  displayName: string;
  email: string;
  fileNumber?: string;
  schoolName?: string;
  schoolLogoDataUrl?: string;
  specialty?: string;
  preferredLanguage: AppLanguage;
  defaultDuration: number;
  role: 'teacher' | 'admin';
  accountStatus?: 'active' | 'suspended';
  planTier: 'starter' | 'pro' | 'institution';
  aiGenerationsCount: number;
  appearance?: TeacherAppearancePreference;
  onboardingCompleted?: boolean;
  customPublicUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherDirectoryEntry {
  id: string;
  fullName: string;
  email: string;
  emailLower: string;
  fileNumber: string;
  department?: string;
  schoolName?: string;
  status: 'active' | 'suspended';
  planTier: 'starter' | 'pro' | 'institution';
  linkedUid?: string;
  notes?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformSettings {
  platformName: string;
  restrictLoginToRegisteredTeachers: boolean;
  allowPublicSharing: boolean;
  defaultDurationMinutes: number;
  maxSlidesLimit: number;
  maintenanceNotice?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string;
  grantedByUid: string;
  createdAt?: unknown;
}

export type TeacherMessageCategory = 'app_update' | 'private_message' | 'announcement';
export type TeacherMessageDeliveryMode = 'smtp' | 'resend' | 'in_app_only' | 'partial';

export interface TeacherMessageRecord {
  id: string;
  senderUid: string;
  senderName: string;
  category: TeacherMessageCategory;
  audienceType: 'all' | 'selected';
  recipientUids: string[];
  recipientCount: number;
  subject: string;
  body: string;
  showInApp: boolean;
  emailDeliveryMode: TeacherMessageDeliveryMode;
  emailSentCount: number;
  emailFailedCount: number;
  createdAt?: unknown;
}

export type GroupMessageTopic = 'general' | 'curriculum' | 'activity_idea' | 'announcement';

export interface GroupMessageRecord {
  id: string;
  senderUid: string;
  senderName: string;
  senderSchool?: string;
  senderRole: 'teacher' | 'admin';
  visibility: 'teachers';
  topic: GroupMessageTopic;
  subject: string;
  body: string;
  pinned: boolean;
  createdAt?: unknown;
}

export interface SourceFileMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  pageCount: number;
  unreadablePages: number[];
}

export interface AnalyzedObjective {
  text: string;
  domain: 'cognitive' | 'skill' | 'affective';
  pageRef: string;
  origin: SourceOrigin;
}

export interface AnalyzedConcept {
  term: string;
  definition: string;
  pageRef: string;
  origin: SourceOrigin;
}

export interface AnalyzedExample {
  text: string;
  context?: string;
  pageRef: string;
  origin?: SourceOrigin;
}

export interface AnalyzedSourceQuestion {
  question: string;
  questionType?: string;
  pageRef: string;
}

export interface AnalyzedQuote {
  text: string;
  pageRef: string;
  requiresTeacherReview?: boolean;
  note?: string;
}

export interface PageReferenceEntry {
  pageNumber: number;
  pageLabel: string;
  sectionTitle: string;
  contentType: 'text' | 'scanned_image' | 'table' | 'diagram' | 'mixed';
  keyTopics: string[];
  readability: 'clear' | 'partial' | 'unreadable';
}

export interface LessonExecutiveSummary {
  headline: string;
  overview: string;
  keyHighlights: string[];
  teachingFocus?: string;
  generatedAt?: string;
}

export interface SourceAnalysis {
  suggestedTitle: string;
  suggestedSubject: string;
  suggestedStage: string;
  suggestedGrade: string;
  suggestedLessonType: string;
  isReligiousSubject: boolean;
  sourceTypeDetected?: 'text_pdf' | 'scanned_pdf' | 'image_ocr' | 'text_document' | 'mixed';
  ocrApplied?: boolean;
  summary: string;
  executiveSummary?: LessonExecutiveSummary;
  pageCountEstimate: number;
  unreadablePages: number[];
  unreadablePagesReport: string;
  extractedObjectives?: AnalyzedObjective[];
  mainIdeas: { title: string; details: string; pageRef: string }[];
  concepts: AnalyzedConcept[];
  examples: AnalyzedExample[];
  sourceQuestions: AnalyzedSourceQuestion[];
  quotes: AnalyzedQuote[];
  pageReferences?: PageReferenceEntry[];
  suggestedObjectives: string[];
  sourceVerificationNote: string;
}

export interface LessonObjective {
  id: string;
  domain: 'cognitive' | 'skill' | 'affective';
  text: string;
  origin: SourceOrigin;
  pageRef?: string;
}

export interface TimelineBlock {
  id: string;
  phase: string;
  minutes: number;
  teacherRole: string;
  studentRole: string;
  strategy: string;
}

export interface LessonActivity {
  id: string;
  title: string;
  mode: 'individual' | 'group' | 'pairs';
  minutes: number;
  instructions: string;
  expectedOutcome: string;
  origin: SourceOrigin;
}

export interface OfficialPrepTableRow {
  id: string;
  objective: string;
  bloomLevel: string;
  method: string;
  stepsAndActivities: string;
  examplesAndCitations: string;
  aidsAndDocuments: string;
  minutes: number;
  assessment: string;
  origin?: SourceOrigin;
  pageRef?: string;
}

export interface OfficialLessonPrepForm {
  subject: string;
  lessonTitle: string;
  grade: string;
  date: string;
  teacherName?: string;
  durationMinutes: number;
  thinkingLevel: string;
  rows: OfficialPrepTableRow[];
  homeworkActivities: string[];
  teacherNotes: string[];
}

export interface LessonAssistantMessage {
  id: string;
  role: 'teacher' | 'assistant';
  text: string;
  citations?: string[];
  suggestedFollowUps?: string[];
  createdAt: string;
}

export interface LessonPlan {
  officialPrepForm?: OfficialLessonPrepForm;
  objectives: LessonObjective[];
  warmUp: {
    hook: string;
    minutes: number;
    teacherPrompt: string;
    origin: SourceOrigin;
  };
  priorKnowledge: {
    questions: string[];
    connectionNote: string;
  };
  contentStages: {
    id: string;
    title: string;
    summary: string;
    keyPoints: string[];
    pageRef: string;
    origin: SourceOrigin;
  }[];
  strategies: string[];
  activities: LessonActivity[];
  realLifeApplications: string[];
  criticalQuestions: { question: string; expectedInsight: string; origin: SourceOrigin }[];
  formativeAssessment: string[];
  summativeAssessment: string[];
  homework: {
    optional: boolean;
    task: string;
    estimatedMinutes: number;
  };
  timeline: TimelineBlock[];
}

export interface MCQQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  feedback: string;
  pageRef?: string;
  origin: SourceOrigin;
}

export interface TrueFalseQuestion {
  id: string;
  statement: string;
  isTrue: boolean;
  explanation: string;
  pageRef?: string;
  origin: SourceOrigin;
}

export interface FillBlankQuestion {
  id: string;
  sentenceWithBlank: string;
  correctAnswer: string;
  hint: string;
  origin: SourceOrigin;
}

export interface OrderingActivity {
  id: string;
  prompt: string;
  correctOrder: string[];
  origin: SourceOrigin;
}

export interface DragMatchActivity {
  id: string;
  prompt: string;
  pairs: { id: string; left: string; right: string }[];
  origin: SourceOrigin;
}

export type EmbeddedResourceProvider =
  | 'youtube'
  | 'wordwall'
  | 'vimeo'
  | 'genially'
  | 'liveworksheets'
  | 'learningapps'
  | 'padlet'
  | 'google_slides'
  | 'google_forms'
  | 'canva'
  | 'geogebra'
  | 'phet'
  | 'desmos'
  | 'h5p'
  | 'educaplay'
  | 'quizizz'
  | 'kahoot'
  | 'custom';

export interface InteractiveEmbeddedResource {
  id: string;
  title: string;
  description?: string;
  originalUrl: string;
  embedUrl: string;
  provider: EmbeddedResourceProvider;
  aspectRatio?: '16:9' | '4:3' | 'tall';
  placement?: 'dedicated' | 'opening' | 'stage';
  targetStageId?: string;
  addedAt?: string;
}

export interface InteractiveLesson {
  openingScreen: {
    headline: string;
    subtitle: string;
    hookQuestion: string;
    estimatedMinutes: number;
  };
  stages: {
    id: string;
    title: string;
    body: string;
    keyTakeaway: string;
    visualDiagramType: 'concept_map' | 'process_flow' | 'comparison' | 'timeline';
    visualItems: string[];
    pageRef: string;
    origin: SourceOrigin;
  }[];
  flashcards: {
    id: string;
    front: string;
    back: string;
    pageRef?: string;
    imageUrl?: string;
    imageAttribution?: string;
    imageDataUrl?: string;
  }[];
  revealCards: { id: string; prompt: string; answer: string; pageRef?: string }[];
  conceptMap: {
    centerNode: string;
    branches: { title: string; children: string[] }[];
  };
  mcqQuestions: MCQQuestion[];
  trueFalseQuestions: TrueFalseQuestion[];
  fillBlankQuestions: FillBlankQuestion[];
  orderingActivity: OrderingActivity;
  dragMatchActivity: DragMatchActivity;
  competitionChallenge: {
    title: string;
    teamAName: string;
    teamBName: string;
    rounds: { id: string; question: string; options: string[]; correctIndex: number; points: number }[];
  };
  embeddedResources?: InteractiveEmbeddedResource[];
  passingScore: number;
}

export type SlideLayoutType =
  | 'cover'
  | 'section_divider'
  | 'objectives'
  | 'warmup'
  | 'content_split'
  | 'multi_column'
  | 'comparison_vs'
  | 'kpi_spotlight'
  | 'bloom_ladder'
  | 'pedagogical_arc'
  | 'evidence_pillars'
  | 'cause_effect'
  | 'quote_spotlight'
  | 'timeline_infographic'
  | 'cards_grid'
  | 'diagram_flow'
  | 'activity'
  | 'answer_feedback'
  | 'quiz'
  | 'summary'
  | 'assessment';

export type SlideQuoteAccentStyle = 'gold' | 'primary' | 'emerald';

export interface SlideQuoteCard {
  text: string;
  attribution?: string;
  accentStyle?: SlideQuoteAccentStyle;
}

export type SlidePedagogicalRole =
  | 'cover'
  | 'warmup'
  | 'objectives'
  | 'content'
  | 'inquiry_activity'
  | 'answer_feedback'
  | 'summary'
  | 'closing_question'
  | 'closing_answer';

export interface SlideVisualDirection {
  layoutSuggestion: string;
  mediaDescription: string;
  imagePrompt: string;
  colorCoding: string;
}

export type SlideChartType = 'bar' | 'pie' | 'doughnut' | 'line';

export interface SlideChartData {
  type: SlideChartType;
  title: string;
  labels: string[];
  values: number[];
  seriesName?: string;
  unit?: string;
}

export interface PresentationPedagogicalPlan {
  teachingStrategy: string;
  lessonSequence: string[];
  audienceMode: 'kids_lively' | 'general_balanced' | 'academic_formal';
  transitionPolicy?: 'subtle_fade' | 'clean_sequence' | 'none';
}

export interface PresentationSlide {
  id: string;
  slideNumber: number;
  layout: SlideLayoutType;
  slideRole?: SlidePedagogicalRole;
  title: string;
  subtitle?: string;
  /** Single focused core idea for this slide (One Idea Per Slide rule) */
  keyIdea?: string;
  /** Linked active teaching strategy (e.g., Discussion, Cooperative Learning, Problem Solving) */
  teachingStrategy?: string;
  sacredCitation?: string;
  bullets: string[];
  /** Optional quick check multiple-choice options for interactive thinking slides */
  quickCheckOptions?: string[];
  callout?: string;
  formativeQuestion?: string;
  /** Simple closing practice / homework task to consolidate learning */
  homeworkTask?: string;
  speakerNotes: string;
  visualSuggestion?: string;
  visualDirection?: SlideVisualDirection;
  visualAssetId?: string;
  iconId?: string;
  externalIconId?: string;
  customIconSvg?: string;
  illustrationSvg?: string;
  imageDataUrl?: string;
  imageUrl?: string;
  imageAttribution?: string;
  illustrationCaption?: string;
  chartData?: SlideChartData;
  tableData?: { headers: string[]; rows: string[][] };
  /** Preferred column count for multi-column layouts (2 or 3 columns) */
  columnCount?: 2 | 3;
  /** Optional custom accent quote card rendered on this slide */
  quoteCard?: SlideQuoteCard;
  /** Override whether the structured lesson timeline strip appears on this slide (defaults to DesignConfig setting) */
  showTimelineStrip?: boolean;
  pageRef?: string;
  origin: SourceOrigin;
}

export interface PresentationDeck {
  pedagogicalPlan?: PresentationPedagogicalPlan;
  slides: PresentationSlide[];
}

export interface QuestionBankItem {
  id: string;
  type: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer';
  bloomLevel: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate';
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
  pageRef?: string;
  origin: SourceOrigin;
}

export type PresentationTemplateId =
  | 'royal_navy'
  | 'islamic_emerald_arch'
  | 'najaf_turquoise_dome'
  | 'islamic_lantern_minimal'
  | 'modern_mint_infographic'
  | 'pedagogical_infographic_pro'
  | 'andalusian_cream_arch'
  | 'academic_ivory'
  | 'modern_slate'
  | 'vibrant_youth'
  | 'minimal_clean'
  | 'midnight_aurora'
  | 'terracotta_heritage'
  | 'sapphire_geometric'
  | 'botanical_sage'
  | 'crimson_editorial';

export type PresentationTemplateCategory = 'islamic' | 'modern' | 'academic' | 'creative';

export type SlideTemplateLayoutStyle =
  | 'editorial_split'
  | 'centered_arch'
  | 'side_ribbon'
  | 'modern_cards'
  | 'dark_spotlight'
  | 'magazine_bold';

export type PptxTransitionStyle = 'fade' | 'push_rtl' | 'wipe_rtl' | 'none';

export interface DesignConfig {
  templateId: PresentationTemplateId;
  layoutStyle?: SlideTemplateLayoutStyle;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: 'Cairo' | 'Tajawal' | 'Plus Jakarta Sans' | 'Arial' | 'Tahoma' | 'Sakkal Majalla';
  fontSize: 'compact' | 'standard' | 'large';
  slideDensity: 'light' | 'balanced' | 'detailed';
  imageStyle: 'editorial' | 'diagrammatic' | 'minimal';
  motionLevel: 'none' | 'subtle' | 'dynamic';
  visualTone: 'formal' | 'academic' | 'youthful' | 'simplified';
  /** Render a structured lesson timeline progress infographic strip across all content slides in PPTX */
  includeSlideTimelineRibbon?: boolean;
  /** Enable automatic multi-column card layouts on dense slides in PPTX */
  autoMultiColumn?: boolean;
  /** Default accent palette for custom quote cards across slides */
  accentQuoteStyle?: SlideQuoteAccentStyle;
  /** Native OOXML PowerPoint slide transition style injected into exported .pptx */
  pptxTransition?: PptxTransitionStyle;
  /** Automatically insert sleek high-contrast section divider slides before major pedagogical phases */
  includeSectionDividers?: boolean;
  /** Prevent consecutive identical content layouts by choreographing varied native infographics */
  autoChoreographLayouts?: boolean;
  /** Automatically split overly dense slides (>6 long bullets) into balanced continuation slides */
  autoSplitDenseSlides?: boolean;
  /** Optional teacher/school branding overrides applied to Cover & Slide Masters */
  schoolNameOverride?: string;
  teacherNameOverride?: string;
  schoolLogoDataUrl?: string;
}

export interface QualityAudit {
  sourceAlignmentScore: number;
  accuracySummary: string;
  religiousSafetyChecked: boolean;
  religiousSafetyWarning?: string;
  timingValid: boolean;
  totalPlannedMinutes: number;
  slideDensityOk: boolean;
  languageCheckPassed: boolean;
  issues: { severity: 'info' | 'warning'; area: string; message: string }[];
  checkedAt: string;
}

export type CompetitionFormat =
  | 'quiz_arena'
  | 'jeopardy_grid'
  | 'million_ladder'
  | 'team_relay';

export type CompetitionQuestionType =
  | 'single_choice'
  | 'multi_select'
  | 'true_false_justify'
  | 'case_scenario'
  | 'sequencing'
  | 'matching'
  | 'categorization';

export type AssessmentPurpose =
  | 'diagnostic'
  | 'formative'
  | 'summative'
  | 'enrichment';

export type CompetitionBloomLevel =
  | 'remember'
  | 'understand'
  | 'apply'
  | 'analyze'
  | 'evaluate'
  | 'create';

export interface CompetitionTeam {
  id: string;
  name: string;
  color: string;
}

export interface CompetitionQuestion {
  id: string;
  type: CompetitionQuestionType;
  category: string;
  bloomLevel: CompetitionBloomLevel;
  assessmentPurpose: AssessmentPurpose;
  difficulty: 'easy' | 'medium' | 'hard';
  points: number;
  timeLimitSeconds: number;
  scenarioContext?: string;
  prompt: string;
  // For single_choice, multi_select, case_scenario
  options?: string[];
  correctIndex?: number;
  correctIndices?: number[];
  // For true_false_justify
  isTrue?: boolean;
  justification?: string;
  // For sequencing (correct order from first to last)
  sequenceItems?: string[];
  // For matching
  matchingPairs?: { id: string; left: string; right: string }[];
  // For categorization
  categories?: string[];
  categorizationItems?: { id: string; text: string; categoryIndex: number }[];
  // Modern assessment scaffolding & feedback
  hint?: string;
  pedagogicalFeedback: string;
  learningOutcome?: string;
  pageRef?: string;
  origin: SourceOrigin;
}

export interface ElectronicCompetition {
  id: string;
  title: string;
  subtitle: string;
  format: CompetitionFormat;
  playMode: 'teams' | 'individual';
  teams: CompetitionTeam[];
  defaultTimePerQuestion: number;
  enableSpeedBonus: boolean;
  enableLifelines: boolean;
  enableSoundEffects: boolean;
  showInstantFeedback: boolean;
  passingPercentage: number;
  pedagogicalNote?: string;
  questions: CompetitionQuestion[];
  formativeQuizzes?: FormativeQuizCheckpoint[];
  createdAt?: string;
  updatedAt?: string;
}

export type FormativeCollaborationMode =
  | 'individual'
  | 'peer_assessment'
  | 'group_work'
  | 'group_and_peer';

export interface FormativePeerCriterion {
  id: string;
  label: string;
}

export interface FormativeQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  feedback: string;
  bloomLevel?: CompetitionBloomLevel;
  difficulty?: 'easy' | 'medium' | 'hard';
  timeLimitSeconds: number;
  points: number;
  pageRef?: string;
}

export interface FormativeQuizCheckpoint {
  id: string;
  title: string;
  instructions?: string;
  triggerAfterScreenId: string;
  triggerStageLabel: string;
  collaborationMode: FormativeCollaborationMode;
  enablePeerAssessment: boolean;
  enableGroupWork: boolean;
  groupNames: string[];
  discussionSeconds: number;
  peerCriteria: FormativePeerCriterion[];
  requirePeerComment?: boolean;
  questions: FormativeQuizQuestion[];
  createdAt: string;
  updatedAt?: string;
}

export type GameAgeGroup =
  | 'early_primary'
  | 'upper_primary'
  | 'middle_school'
  | 'high_school_hawza';

export type GameDifficulty = 'easy' | 'medium' | 'hard';

export type EducationalGameType =
  | 'memory_match'
  | 'concept_sort'
  | 'treasure_path'
  | 'word_builder'
  | 'mini_millionaire';

export interface GameMemoryPair {
  id: string;
  cardA: string;
  cardB: string;
  explanation: string;
  pageRef?: string;
}

export interface GameSortBucket {
  id: string;
  label: string;
  color: string;
}

export interface GameSortItem {
  id: string;
  text: string;
  bucketIndex: number;
  explanation: string;
  pageRef?: string;
}

export interface GamePathStation {
  id: string;
  title: string;
  challenge: string;
  options: string[];
  correctIndex: number;
  hint: string;
  rewardFact: string;
  pageRef?: string;
}

export interface GameWordPuzzle {
  id: string;
  clue: string;
  answerWord: string;
  hint: string;
  category?: string;
  pageRef?: string;
}

export interface GameMillionaireQuestion {
  id: string;
  level: number;
  prize: number;
  question: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
  pageRef?: string;
}

export interface EducationalGame {
  id: string;
  title: string;
  subtitle: string;
  ageGroup: GameAgeGroup;
  difficulty?: GameDifficulty;
  gameType: EducationalGameType;
  themeColor: string;
  enableTimer: boolean;
  timePerTurnSeconds: number;
  enableLives: boolean;
  maxLives: number;
  enableSound: boolean;
  enableHints: boolean;
  teacherNotes?: string;
  memoryPairs?: GameMemoryPair[];
  sortBuckets?: GameSortBucket[];
  sortItems?: GameSortItem[];
  pathStations?: GamePathStation[];
  wordPuzzles?: GameWordPuzzle[];
  millionaireQuestions?: GameMillionaireQuestion[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SharedSubmission {
  id: string;
  shareToken: string;
  projectId: string;
  studentName: string;
  activityType: 'game' | 'competition';
  activityTitle: string;
  score: number;
  accuracyPct: number;
  totalItems: number;
  elapsedSeconds: number;
  missedItems?: string[];
  createdAt?: unknown;
}

export type ReelStyleTone = 'storytelling' | 'inspiring' | 'summary' | 'question_hook';
export type ReelVisualTheme =
  | 'royal_navy'
  | 'emerald_heritage'
  | 'warm_parchment'
  | 'midnight_gold'
  | 'ocean_teal'
  | 'burgundy_academic';
export type ReelLayoutTemplateId =
  | 'editorial_classic'
  | 'split_magazine'
  | 'arch_heritage'
  | 'minimal_chalkboard'
  | 'bold_cinema'
  | 'flash_quiz_cards'
  | 'story_wisdom'
  | 'quiz_countdown_30s'
  | 'three_facts_compare';
export type ReelVoiceName = 'Kore' | 'Charon' | 'Zephyr' | 'Puck' | 'Fenrir';
export type ReelAspectRatio = '9:16' | '1:1' | '16:9';
export type ReelResolutionPreset = '1080p' | '720p';
export type ReelTransitionStyle = 'crossfade' | 'slide_rtl' | 'zoom_reveal' | 'none';
export type ReelAmbientBedId = 'none' | 'calm_pad' | 'warm_chime' | 'focus_pulse';

export interface EducationalReelScene {
  id: string;
  kind: 'hook' | 'overview' | 'key_point' | 'value' | 'challenge' | 'outro';
  badge: string;
  headline: string;
  caption: string;
  narration: string;
  durationSeconds: number;
  highlightKeyword?: string;
  visualPrompt?: string;
  /** Optional revealed answer for quiz_countdown_30s challenge scenes */
  quizAnswerReveal?: string;
}

export interface EducationalReel {
  id: string;
  title: string;
  subtitle: string;
  tone: ReelStyleTone;
  visualTheme: ReelVisualTheme;
  layoutTemplate?: ReelLayoutTemplateId;
  voiceName: ReelVoiceName;
  targetAudience: string;
  coreConcepts?: string[];
  targetDurationSeconds?: number;
  scenes: EducationalReelScene[];
  closingCallToAction: string;
  socialCaption: string;
  hashtags: string[];
  showOfficialBranding: boolean;
  aspectRatio?: ReelAspectRatio;
  resolution?: ReelResolutionPreset;
  fps?: 30 | 60;
  transitionStyle?: ReelTransitionStyle;
  karaokeCaptions?: boolean;
  ambientBed?: ReelAmbientBedId;
  customSchoolName?: string;
  customTeacherName?: string;
  createdAt: string;
}

export type LessonFolderColor = 'navy' | 'gold' | 'emerald' | 'indigo' | 'rose' | 'teal';

export interface LessonFolder {
  id: string;
  ownerId: string;
  name: string;
  color: LessonFolderColor;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LessonScheduleMeta {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  className?: string;
  calendarMilestone?: string;
  reminderMinutesBefore?: number;
}

export interface LessonCollaborator {
  uid: string;
  displayName: string;
  role: 'editor';
  joinedAt: string;
}

export interface LastEditedByMeta {
  uid: string;
  displayName: string;
  editId: string;
  at: string;
}

export interface ProjectPresenceMember {
  uid: string;
  projectId: string;
  displayName: string;
  activeTab: string;
  isOwner: boolean;
  updatedAt?: unknown;
}

export interface CollabInviteRecord {
  token: string;
  projectId: string;
  ownerId: string;
  ownerName: string;
  lessonTitle: string;
  subject: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectIndexSummary {
  slidesCount: number;
  questionsCount: number;
  stagesCount: number;
  hasLessonPlan: boolean;
  hasInteractive: boolean;
  hasCompetition: boolean;
  hasGame: boolean;
  hasReel: boolean;
  summaryHeadline?: string;
  summaryOverview?: string;
  summaryHighlights?: string[];
  summaryFocus?: string;
  summaryIsAi?: boolean;
  planRowsCount?: number;
  planCompletionPercent?: number;
  auditScore?: number;
  conceptsCount?: number;
  quotesCount?: number;
  competitionCount?: number;
  reelScenesCount?: number;
  templateId?: PresentationTemplateId;
  fontFamily?: DesignConfig['fontFamily'];
}

export interface LessonProject {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  stage: string;
  grade: string;
  semester: string;
  durationMinutes: number;
  studentLevel: string;
  language: AppLanguage;
  lessonType: string;
  requestedSlides: number;
  interactivityLevel: string;
  teachingStyle: string;
  status: ProjectStatus;
  folderId?: string;
  scheduledSession?: LessonScheduleMeta;
  sourceFile?: SourceFileMeta;
  analysis?: SourceAnalysis;
  lessonPlan?: LessonPlan;
  interactiveLesson?: InteractiveLesson;
  presentation?: PresentationDeck;
  electronicCompetition?: ElectronicCompetition;
  educationalGame?: EducationalGame;
  educationalReel?: EducationalReel;
  questionBank?: QuestionBankItem[];
  designConfig: DesignConfig;
  qualityAudit?: QualityAudit;
  isShared: boolean;
  shareToken?: string;
  collaborationEnabled?: boolean;
  collabToken?: string;
  collaboratorUids?: string[];
  collaborators?: Record<string, LessonCollaborator>;
  lastEditedBy?: LastEditedByMeta;
  revisionCount: number;
  isDemoSample?: boolean;
  /** Client-only flag indicating this record came from the lightweight index and full content will hydrate on open. */
  isLightweightIndex?: boolean;
  /** Compact summary metrics stored in /users/{uid}/projectIndex so dashboard cards render without full docs. */
  indexSummary?: ProjectIndexSummary;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectRevision {
  id: string;
  projectId: string;
  ownerId: string;
  label: string;
  snapshot: {
    lessonPlan?: LessonPlan;
    presentation?: PresentationDeck;
    interactiveLesson?: InteractiveLesson;
    electronicCompetition?: ElectronicCompetition;
    educationalGame?: EducationalGame;
    educationalReel?: EducationalReel;
    designConfig?: DesignConfig;
  };
  createdAt?: unknown;
}

export interface ProjectAssetMeta {
  id: string;
  projectId: string;
  ownerId: string;
  kind: 'source' | 'pptx' | 'html';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl?: string;
  createdAt?: unknown;
}

export type RequestedLessonOutput =
  | 'plan'
  | 'assistant'
  | 'interactive'
  | 'presentation'
  | 'flashcards'
  | 'mindmap'
  | 'competition'
  | 'game'
  | 'reel'
  | 'questions';

export const ALL_LESSON_OUTPUTS: RequestedLessonOutput[] = [
  'plan',
  'assistant',
  'interactive',
  'presentation',
  'flashcards',
  'mindmap',
  'competition',
  'game',
  'reel',
  'questions',
];

export interface NewProjectFormInput {
  title: string;
  subject: string;
  stage: string;
  grade: string;
  semester: string;
  durationMinutes: number;
  studentLevel: string;
  language: AppLanguage;
  lessonType: string;
  requestedSlides: number;
  interactivityLevel: string;
  teachingStyle: string;
  rawTextNotes?: string;
}

export interface SitePresenceRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'teacher' | 'admin';
  schoolName?: string;
  currentSection: string;
  activeLessonTitle?: string;
  status: 'online' | 'away';
  lastSeenAt?: unknown;
}

export interface RecentCommunityLesson {
  id: string;
  projectId: string;
  ownerId: string;
  authorName: string;
  schoolName?: string;
  visibility: 'teachers';
  title: string;
  subject: string;
  stage?: string;
  grade?: string;
  semester?: string;
  durationMinutes: number;
  language: AppLanguage;
  slidesCount: number;
  questionsCount: number;
  hasInteractive: boolean;
  hasCompetition: boolean;
  hasGame: boolean;
  lessonPlan?: LessonPlan;
  interactiveLesson?: InteractiveLesson;
  presentation?: PresentationDeck;
  electronicCompetition?: ElectronicCompetition;
  educationalGame?: EducationalGame;
  educationalReel?: EducationalReel;
  questionBank?: QuestionBankItem[];
  designConfig?: DesignConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}
