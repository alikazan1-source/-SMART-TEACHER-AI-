import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Maximize2,
  Minimize2,
  Network,
  Plus,
  Printer,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Layers,
  ChevronLeft,
  ChevronRight,
  RotateCw,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';

interface InteractiveMindMapAndFlashcardsProps {
  project: LessonProject;
  lang: AppLanguage;
  schoolName?: string;
  onNotify?: (message: string) => void;
}

type BranchCategory = 'ideas' | 'concepts' | 'quotes' | 'objectives' | 'custom';

interface MindMapNode {
  id: string;
  label: string;
  detail: string;
  pageRef?: string;
}

interface MindMapBranch {
  id: string;
  category: BranchCategory;
  title: string;
  color: string;
  softBg: string;
  nodes: MindMapNode[];
}

type FlashcardCategory = 'concept' | 'quote' | 'idea' | 'question' | 'custom';

interface StudyFlashcard {
  id: string;
  category: FlashcardCategory;
  front: string;
  back: string;
  hint?: string;
  pageRef?: string;
}

type MindMapLayoutStyle = 'radial' | 'org_hierarchy' | 'horizontal_fishbone' | 'tree';
type MindMapNodeShape = 'rounded' | 'pill' | 'sharp';
type MindMapColorThemeId =
  | 'royal_academic'
  | 'emerald_heritage'
  | 'ocean_breeze'
  | 'warm_terracotta'
  | 'violet_studio'
  | 'monochrome_ink';

interface MindMapColorTheme {
  id: MindMapColorThemeId;
  labelAr: string;
  labelEn: string;
  centerBg: string;
  centerBorder: string;
  centerSubText: string;
  canvasTint: string;
  leafBg: string;
  leafText: string;
  branchColors: string[];
}

const MIND_MAP_THEMES: Record<MindMapColorThemeId, MindMapColorTheme> = {
  royal_academic: {
    id: 'royal_academic',
    labelAr: 'الأكاديمي الملكي',
    labelEn: 'Royal Academic',
    centerBg: '#0B1F3A',
    centerBorder: '#C6A253',
    centerSubText: '#D8BA75',
    canvasTint: '#F8FAFC',
    leafBg: '#FFFFFF',
    leafText: '#0B1F3A',
    branchColors: ['#1D4ED8', '#0F766E', '#A58032', '#7C3AED', '#0369A1'],
  },
  emerald_heritage: {
    id: 'emerald_heritage',
    labelAr: 'التراثي الزمردي',
    labelEn: 'Emerald Heritage',
    centerBg: '#064E3B',
    centerBorder: '#D8BA75',
    centerSubText: '#FDE68A',
    canvasTint: '#F2FBF7',
    leafBg: '#FFFFFF',
    leafText: '#064E3B',
    branchColors: ['#047857', '#0F766E', '#B45309', '#15803D', '#0E7490'],
  },
  ocean_breeze: {
    id: 'ocean_breeze',
    labelAr: 'أزرق المحيط',
    labelEn: 'Ocean Breeze',
    centerBg: '#0C4A6E',
    centerBorder: '#38BDF8',
    centerSubText: '#BAE6FD',
    canvasTint: '#F0F9FF',
    leafBg: '#FFFFFF',
    leafText: '#0C4A6E',
    branchColors: ['#0284C7', '#0891B2', '#4F46E5', '#0D9488', '#1D4ED8'],
  },
  warm_terracotta: {
    id: 'warm_terracotta',
    labelAr: 'الترابي الدافئ',
    labelEn: 'Warm Terracotta',
    centerBg: '#431407',
    centerBorder: '#F59E0B',
    centerSubText: '#FCD34D',
    canvasTint: '#FFFBEB',
    leafBg: '#FFFFFF',
    leafText: '#431407',
    branchColors: ['#B45309', '#9A3412', '#4D7C0F', '#BE123C', '#A16207'],
  },
  violet_studio: {
    id: 'violet_studio',
    labelAr: 'البنفسجي الإبداعي',
    labelEn: 'Creative Violet',
    centerBg: '#3B0764',
    centerBorder: '#E879F9',
    centerSubText: '#F5D0FE',
    canvasTint: '#FAF5FF',
    leafBg: '#FFFFFF',
    leafText: '#3B0764',
    branchColors: ['#7C3AED', '#A21CAF', '#2563EB', '#DB2777', '#0891B2'],
  },
  monochrome_ink: {
    id: 'monochrome_ink',
    labelAr: 'حبر الطباعة الأنيق',
    labelEn: 'Editorial Ink',
    centerBg: '#18181B',
    centerBorder: '#CA8A04',
    centerSubText: '#EAB308',
    canvasTint: '#FAFAFA',
    leafBg: '#FFFFFF',
    leafText: '#18181B',
    branchColors: ['#27272A', '#475569', '#334155', '#52525B', '#1E293B'],
  },
};

interface PersistedStudyPack {
  branches: MindMapBranch[];
  flashcards: StudyFlashcard[];
  masteredIds: string[];
  reviewIds: string[];
  layoutStyle?: MindMapLayoutStyle;
  colorThemeId?: MindMapColorThemeId;
  nodeShape?: MindMapNodeShape;
}

const STORAGE_PREFIX = 'smart_teacher_mindmap_flashcards_v1_';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trimLabel(text: string, maxLen = 42): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function buildInitialBranches(project: LessonProject, isRtl: boolean): MindMapBranch[] {
  const branches: MindMapBranch[] = [];

  const mainIdeas = project.analysis?.mainIdeas || [];
  if (mainIdeas.length > 0) {
    branches.push({
      id: 'branch_ideas',
      category: 'ideas',
      title: isRtl ? 'الأفكار الرئيسة' : 'Main Ideas',
      color: '#1D4ED8',
      softBg: '#EFF6FF',
      nodes: mainIdeas.slice(0, 6).map((idea, idx) => ({
        id: `idea_${idx}`,
        label: trimLabel(idea.title, 38),
        detail: idea.details || idea.title,
        pageRef: idea.pageRef,
      })),
    });
  }

  const concepts = project.analysis?.concepts || [];
  if (concepts.length > 0) {
    branches.push({
      id: 'branch_concepts',
      category: 'concepts',
      title: isRtl ? 'المفاهيم والمصطلحات' : 'Key Concepts',
      color: '#0F766E',
      softBg: '#F0FDFA',
      nodes: concepts.slice(0, 6).map((c, idx) => ({
        id: `concept_${idx}`,
        label: trimLabel(c.term, 36),
        detail: c.definition || c.term,
        pageRef: c.pageRef,
      })),
    });
  }

  const quotes = project.analysis?.quotes || [];
  if (quotes.length > 0) {
    branches.push({
      id: 'branch_quotes',
      category: 'quotes',
      title: isRtl ? 'الشواهد والآيات' : 'Verses & Citations',
      color: '#A58032',
      softBg: '#FEFCE8',
      nodes: quotes.slice(0, 5).map((q, idx) => ({
        id: `quote_${idx}`,
        label: trimLabel(q.text, 38),
        detail: q.text,
        pageRef: q.pageRef,
      })),
    });
  }

  const objectives =
    project.analysis?.extractedObjectives?.map((o) => ({
      text: o.text,
      pageRef: o.pageRef,
    })) ||
    project.lessonPlan?.objectives?.map((o) => ({
      text: o.text,
      pageRef: undefined,
    })) ||
    [];

  if (objectives.length > 0) {
    branches.push({
      id: 'branch_objectives',
      category: 'objectives',
      title: isRtl ? 'الأهداف ونواتج التعلم' : 'Learning Objectives',
      color: '#7C3AED',
      softBg: '#F5F3FF',
      nodes: objectives.slice(0, 5).map((obj, idx) => ({
        id: `obj_${idx}`,
        label: trimLabel(obj.text, 38),
        detail: obj.text,
        pageRef: obj.pageRef,
      })),
    });
  }

  // Fallback from presentation slides or lesson stages if analysis fields are sparse
  if (branches.length === 0) {
    const slides = project.presentation?.slides || [];
    const stages = project.interactiveLesson?.stages || [];
    const fallbackNodes: MindMapNode[] =
      slides.length > 0
        ? slides.slice(0, 6).map((s, idx) => ({
            id: `slide_${idx}`,
            label: trimLabel(s.title, 38),
            detail: (s.bullets || []).join(' · ') || s.title,
          }))
        : stages.slice(0, 6).map((st, idx) => ({
            id: `stage_${idx}`,
            label: trimLabel(st.title, 38),
            detail: st.body || st.keyTakeaway || st.title,
          }));

    branches.push({
      id: 'branch_overview',
      category: 'ideas',
      title: isRtl ? 'محاور الدرس' : 'Lesson Pillars',
      color: '#1D4ED8',
      softBg: '#EFF6FF',
      nodes:
        fallbackNodes.length > 0
          ? fallbackNodes
          : [
              {
                id: 'default_1',
                label: trimLabel(project.title, 38),
                detail: project.analysis?.summary || project.title,
              },
            ],
    });
  }

  return branches;
}

function buildInitialFlashcards(project: LessonProject, isRtl: boolean): StudyFlashcard[] {
  const cards: StudyFlashcard[] = [];
  const seenFronts = new Set<string>();

  const pushCard = (card: StudyFlashcard) => {
    const key = card.front.trim().toLowerCase();
    if (!key || !card.back.trim() || seenFronts.has(key)) return;
    seenFronts.add(key);
    cards.push(card);
  };

  // 1. Concepts -> Term / Definition
  (project.analysis?.concepts || []).forEach((c, idx) => {
    pushCard({
      id: `fc_concept_${idx}`,
      category: 'concept',
      front: c.term,
      back: c.definition,
      hint: isRtl ? 'مفهوم ومصطلح أساسي' : 'Core Concept',
      pageRef: c.pageRef,
    });
  });

  // 2. Quotes / Verses -> Quote / Context & Page Reference
  (project.analysis?.quotes || []).forEach((q, idx) => {
    pushCard({
      id: `fc_quote_${idx}`,
      category: 'quote',
      front: isRtl ? `أكمل أو اشرح دلالة الشاهد:\n«${trimLabel(q.text, 70)}»` : `Explain the citation:\n"${trimLabel(q.text, 70)}"`,
      back: `${q.text}${q.pageRef ? `\n(${q.pageRef})` : ''}`,
      hint: isRtl ? 'شاهد / آية / نص موثّق' : 'Verified Citation',
      pageRef: q.pageRef,
    });
  });

  // 3. Existing interactive lesson flashcards if available
  (project.interactiveLesson?.flashcards || []).forEach((fc, idx) => {
    pushCard({
      id: `fc_il_${idx}`,
      category: 'concept',
      front: fc.front,
      back: fc.back,
      hint: isRtl ? 'بطاقة مراجعة من الدرس التفاعلي' : 'Interactive Lesson Card',
    });
  });

  // 4. Main Ideas -> Idea Title / Explanation
  (project.analysis?.mainIdeas || []).forEach((idea, idx) => {
    pushCard({
      id: `fc_idea_${idx}`,
      category: 'idea',
      front: isRtl ? `وضّح الفكرة الرئيسة: ${idea.title}` : `Explain main idea: ${idea.title}`,
      back: idea.details,
      hint: isRtl ? 'فكرة رئيسة في الدرس' : 'Lesson Main Idea',
      pageRef: idea.pageRef,
    });
  });

  // 5. Question Bank -> Question / Model Answer
  (project.questionBank || []).slice(0, 8).forEach((q, idx) => {
    pushCard({
      id: `fc_q_${idx}`,
      category: 'question',
      front: q.question,
      back: `${q.answer}${q.explanation ? `\n\n${q.explanation}` : ''}`,
      hint: q.bloomLevel
        ? isRtl
          ? `سؤال مراجعة · مستوى بلوم: ${q.bloomLevel}`
          : `Review Q · Bloom: ${q.bloomLevel}`
        : isRtl
        ? 'سؤال مراجعة قبل الاختبار'
        : 'Pre-Exam Review Question',
    });
  });

  return cards;
}

function loadPersistedPack(projectId: string): PersistedStudyPack | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedStudyPack;
    if (!parsed || !Array.isArray(parsed.branches) || !Array.isArray(parsed.flashcards)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePersistedPack(projectId: string, pack: PersistedStudyPack): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, JSON.stringify(pack));
  } catch {
    // Ignore storage quota errors
  }
}

function printHtmlViaHiddenIframe(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1500);
    }
  }, 350);
}

export const InteractiveMindMapAndFlashcards: React.FC<InteractiveMindMapAndFlashcardsProps> = ({
  project,
  lang,
  schoolName,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [subMode, setSubMode] = useState<'mindmap' | 'flashcards'>('mindmap');
  const [layoutStyle, setLayoutStyle] = useState<MindMapLayoutStyle>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.layoutStyle || 'radial';
  });
  const [colorThemeId, setColorThemeId] = useState<MindMapColorThemeId>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.colorThemeId && MIND_MAP_THEMES[saved.colorThemeId] ? saved.colorThemeId : 'royal_academic';
  });
  const [nodeShape, setNodeShape] = useState<MindMapNodeShape>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.nodeShape || 'rounded';
  });
  const [zoom, setZoom] = useState(1);
  const [smartboardMode, setSmartboardMode] = useState(false);

  const activeTheme = MIND_MAP_THEMES[colorThemeId] || MIND_MAP_THEMES.royal_academic;

  const [branches, setBranches] = useState<MindMapBranch[]>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.branches?.length ? saved.branches : buildInitialBranches(project, isRtl);
  });
  const [flashcards, setFlashcards] = useState<StudyFlashcard[]>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.flashcards?.length ? saved.flashcards : buildInitialFlashcards(project, isRtl);
  });
  const [masteredIds, setMasteredIds] = useState<string[]>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.masteredIds || [];
  });
  const [reviewIds, setReviewIds] = useState<string[]>(() => {
    const saved = loadPersistedPack(project.id);
    return saved?.reviewIds || [];
  });

  const [selectedNode, setSelectedNode] = useState<{
    branchTitle: string;
    branchColor: string;
    node: MindMapNode;
  } | null>(null);

  // Add custom mind-map node form
  const [showAddNodeForm, setShowAddNodeForm] = useState(false);
  const [newNodeBranchId, setNewNodeBranchId] = useState('');
  const [newNodeLabel, setNewNodeLabel] = useState('');
  const [newNodeDetail, setNewNodeDetail] = useState('');

  // Flashcards interactive state
  const [cardFilter, setCardFilter] = useState<'all' | FlashcardCategory | 'needs_review'>('all');
  const [currentCardIdx, setCurrentCardIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showAddCardForm, setShowAddCardForm] = useState(false);
  const [newCardFront, setNewCardFront] = useState('');
  const [newCardBack, setNewCardBack] = useState('');
  const [newCardCategory, setNewCardCategory] = useState<FlashcardCategory>('concept');

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reload pack when project changes
  useEffect(() => {
    const saved = loadPersistedPack(project.id);
    setBranches(saved?.branches?.length ? saved.branches : buildInitialBranches(project, isRtl));
    setFlashcards(saved?.flashcards?.length ? saved.flashcards : buildInitialFlashcards(project, isRtl));
    setMasteredIds(saved?.masteredIds || []);
    setReviewIds(saved?.reviewIds || []);
    if (saved?.layoutStyle) setLayoutStyle(saved.layoutStyle);
    if (saved?.colorThemeId && MIND_MAP_THEMES[saved.colorThemeId]) setColorThemeId(saved.colorThemeId);
    if (saved?.nodeShape) setNodeShape(saved.nodeShape);
    setSelectedNode(null);
    setCurrentCardIdx(0);
    setIsFlipped(false);
  }, [project.id, isRtl]);

  // Persist changes to localStorage
  useEffect(() => {
    savePersistedPack(project.id, {
      branches,
      flashcards,
      masteredIds,
      reviewIds,
      layoutStyle,
      colorThemeId,
      nodeShape,
    });
  }, [project.id, branches, flashcards, masteredIds, reviewIds, layoutStyle, colorThemeId, nodeShape]);

  // Dynamically apply active color palette across branches
  const themedBranches = useMemo(
    () =>
      branches.map((branch, idx) => ({
        ...branch,
        color: activeTheme.branchColors[idx % activeTheme.branchColors.length],
      })),
    [branches, activeTheme]
  );

  const handleShuffleMindMapLook = () => {
    const visualLayouts: MindMapLayoutStyle[] = ['radial', 'org_hierarchy', 'horizontal_fishbone'];
    const allThemes = Object.keys(MIND_MAP_THEMES) as MindMapColorThemeId[];
    const allShapes: MindMapNodeShape[] = ['rounded', 'pill', 'sharp'];

    const nextLayout =
      visualLayouts[(visualLayouts.indexOf(layoutStyle === 'tree' ? 'radial' : layoutStyle) + 1) % visualLayouts.length];
    const nextTheme =
      allThemes[(allThemes.indexOf(colorThemeId) + 1) % allThemes.length];
    const nextShape =
      allShapes[(allShapes.indexOf(nodeShape) + 1) % allShapes.length];

    setLayoutStyle(nextLayout);
    setColorThemeId(nextTheme);
    setNodeShape(nextShape);
    onNotify?.(
      isRtl
        ? `تم تبديل شكل وألوان الخريطة الذهنية إلى: ${MIND_MAP_THEMES[nextTheme].labelAr}`
        : `Mind map style switched to: ${MIND_MAP_THEMES[nextTheme].labelEn}`
    );
  };

  const filteredFlashcards = useMemo(() => {
    if (cardFilter === 'all') return flashcards;
    if (cardFilter === 'needs_review') {
      const reviewSet = new Set(reviewIds);
      const masteredSet = new Set(masteredIds);
      return flashcards.filter((c) => reviewSet.has(c.id) || !masteredSet.has(c.id));
    }
    return flashcards.filter((c) => c.category === cardFilter);
  }, [flashcards, cardFilter, reviewIds, masteredIds]);

  useEffect(() => {
    if (currentCardIdx >= filteredFlashcards.length) {
      setCurrentCardIdx(0);
      setIsFlipped(false);
    }
  }, [filteredFlashcards.length, currentCardIdx]);

  const currentCard = filteredFlashcards[currentCardIdx] || null;
  const masteredCount = flashcards.filter((c) => masteredIds.includes(c.id)).length;
  const masteryPct = flashcards.length > 0 ? Math.round((masteredCount / flashcards.length) * 100) : 0;

  // Compute radial SVG coordinates for crisp visualization
  const radialGeometry = useMemo(() => {
    const width = 1040;
    const height = 680;
    const cx = width / 2;
    const cy = height / 2;
    const branchRadiusX = 250;
    const branchRadiusY = 175;
    const leafRadiusX = 430;
    const leafRadiusY = 285;

    const totalBranches = Math.max(1, themedBranches.length);
    const positionedBranches = themedBranches.map((branch, bIdx) => {
      const angle = (bIdx / totalBranches) * Math.PI * 2 - Math.PI / 2;
      const bx = cx + Math.cos(angle) * branchRadiusX;
      const by = cy + Math.sin(angle) * branchRadiusY;

      const nodeCount = Math.max(1, branch.nodes.length);
      const arcSpread = Math.min(1.15, (Math.PI * 1.7) / totalBranches);
      const positionedNodes = branch.nodes.map((node, nIdx) => {
        const offsetRatio = nodeCount === 1 ? 0 : nIdx / (nodeCount - 1) - 0.5;
        const leafAngle = angle + offsetRatio * arcSpread;
        const lx = cx + Math.cos(leafAngle) * leafRadiusX;
        const ly = cy + Math.sin(leafAngle) * leafRadiusY;
        return { node, x: lx, y: ly };
      });

      return { branch, x: bx, y: by, nodes: positionedNodes };
    });

    return { width, height, cx, cy, branches: positionedBranches };
  }, [themedBranches]);

  // Compute Top-Down Hierarchical Org Chart SVG coordinates
  const orgHierarchyGeometry = useMemo(() => {
    const colCount = Math.max(1, themedBranches.length);
    const colW = 240;
    const padX = 40;
    const width = Math.max(1040, colCount * colW + padX * 2);
    const maxNodes = Math.max(2, ...themedBranches.map((b) => b.nodes.length));
    const rootY = 74;
    const branchY = 198;
    const firstLeafY = 292;
    const leafGapY = 66;
    const height = Math.max(600, firstLeafY + maxNodes * leafGapY + 40);
    const cx = width / 2;
    const totalColsW = (colCount - 1) * colW;
    const startX = cx - totalColsW / 2;

    const positionedBranches = themedBranches.map((branch, bIdx) => {
      const bx = colCount === 1 ? cx : startX + bIdx * colW;
      const positionedNodes = branch.nodes.map((node, nIdx) => ({
        node,
        x: bx,
        y: firstLeafY + nIdx * leafGapY,
      }));
      return { branch, x: bx, y: branchY, nodes: positionedNodes };
    });

    return { width, height, cx, rootY, branchY, branches: positionedBranches };
  }, [themedBranches]);

  // Compute Horizontal Split / Fishbone Wing SVG coordinates (balanced left & right wings)
  const horizontalWingGeometry = useMemo(() => {
    const width = 1160;
    const cx = width / 2;
    const rightGroup: MindMapBranch[] = [];
    const leftGroup: MindMapBranch[] = [];
    themedBranches.forEach((b, i) => {
      if (i % 2 === 0) rightGroup.push(b);
      else leftGroup.push(b);
    });

    const computeSide = (sideBranches: MindMapBranch[], dir: 1 | -1) => {
      let cursorY = 70;
      const items = sideBranches.map((branch) => {
        const count = Math.max(1, branch.nodes.length);
        const blockH = Math.max(116, count * 58 + 26);
        const by = cursorY + blockH / 2;
        const bx = cx + dir * 245;
        const leafStartY = by - ((count - 1) * 56) / 2;
        const positionedNodes = branch.nodes.map((node, nIdx) => ({
          node,
          x: cx + dir * 455,
          y: leafStartY + nIdx * 56,
        }));
        cursorY += blockH + 26;
        return { branch, dir, x: bx, y: by, nodes: positionedNodes };
      });
      return { items, totalH: cursorY + 40 };
    };

    const rightSide = computeSide(rightGroup, 1);
    const leftSide = computeSide(leftGroup, -1);
    const height = Math.max(620, rightSide.totalH, leftSide.totalH);
    const cy = height / 2;

    // Vertically center each wing relative to canvas center
    const shiftItems = (
      items: ReturnType<typeof computeSide>['items'],
      totalH: number
    ) => {
      const offsetY = (height - totalH) / 2;
      return items.map((item) => ({
        ...item,
        y: item.y + offsetY,
        nodes: item.nodes.map((n) => ({ ...n, y: n.y + offsetY })),
      }));
    };

    return {
      width,
      height,
      cx,
      cy,
      branches: [
        ...shiftItems(rightSide.items, rightSide.totalH),
        ...shiftItems(leftSide.items, leftSide.totalH),
      ],
    };
  }, [themedBranches]);

  const leafRx = nodeShape === 'pill' ? 22 : nodeShape === 'sharp' ? 3 : 12;
  const branchRx = nodeShape === 'pill' ? 22 : nodeShape === 'sharp' ? 4 : 16;
  const centerRx = nodeShape === 'pill' ? 32 : nodeShape === 'sharp' ? 6 : 20;
  const isSvgMode = layoutStyle !== 'tree';

  const handleResetDefaults = () => {
    const freshBranches = buildInitialBranches(project, isRtl);
    const freshCards = buildInitialFlashcards(project, isRtl);
    setBranches(freshBranches);
    setFlashcards(freshCards);
    setMasteredIds([]);
    setReviewIds([]);
    setSelectedNode(null);
    setCurrentCardIdx(0);
    setIsFlipped(false);
    onNotify?.(
      isRtl
        ? 'تمت استعادة الخريطة الذهنية وبطاقات المراجعة من محتوى الدرس الأصلي.'
        : 'Mind map and flashcards restored from original lesson content.'
    );
  };

  const handleAddNode = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newNodeLabel.trim();
    if (!label) return;
    const targetBranchId = newNodeBranchId || branches[0]?.id;
    const node: MindMapNode = {
      id: `custom_node_${Date.now()}`,
      label: trimLabel(label, 42),
      detail: newNodeDetail.trim() || label,
    };

    setBranches((prev) =>
      prev.map((b) => (b.id === targetBranchId ? { ...b, nodes: [...b.nodes, node] } : b))
    );
    setNewNodeLabel('');
    setNewNodeDetail('');
    setShowAddNodeForm(false);
    onNotify?.(isRtl ? 'تمت إضافة العنصر الجديد إلى الخريطة الذهنية.' : 'Node added to mind map.');
  };

  const handleDeleteNode = (branchId: string, nodeId: string) => {
    setBranches((prev) =>
      prev.map((b) =>
        b.id === branchId ? { ...b, nodes: b.nodes.filter((n) => n.id !== nodeId) } : b
      )
    );
    if (selectedNode?.node.id === nodeId) setSelectedNode(null);
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgRef.current);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (project.title || 'mindmap').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 50);
    a.href = url;
    a.download = `${safeTitle}_mindmap.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify?.(isRtl ? 'تم تنزيل الخريطة الذهنية بصيغة SVG عالية الدقة.' : 'High-resolution SVG mind map downloaded.');
  };

  const handlePrintMindMap = () => {
    const dir = isRtl ? 'rtl' : 'ltr';
    const svgMarkup = svgRef.current ? new XMLSerializer().serializeToString(svgRef.current) : '';
    const branchesHtml = themedBranches
      .map(
        (b) => `
      <div class="branch-card" style="border-top: 4px solid ${b.color}">
        <h3 style="color:${b.color}">${escapeHtml(b.title)}</h3>
        <ul>
          ${b.nodes
            .map(
              (n) =>
                `<li><strong>${escapeHtml(n.label)}</strong>${
                  n.detail && n.detail !== n.label ? `<div class="detail">${escapeHtml(n.detail)}</div>` : ''
                }</li>`
            )
            .join('')}
        </ul>
      </div>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(project.title)} - ${isRtl ? 'الخريطة الذهنية' : 'Mind Map'}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: 'Cairo', 'Tajawal', Arial, sans-serif; color: #0B1F3A; margin: 0; padding: 0; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0B1F3A; padding-bottom: 8px; margin-bottom: 12px; }
  .header h1 { margin: 0; font-size: 18px; }
  .meta { font-size: 11px; color: #475569; }
  .svg-wrap { width: 100%; border: 1px solid #E2E8F0; border-radius: 12px; padding: 8px; background: #F8FAFC; margin-bottom: 14px; }
  .svg-wrap svg { width: 100%; height: auto; max-height: 360px; display: block; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .branch-card { border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #fff; break-inside: avoid; }
  .branch-card h3 { margin: 0 0 6px; font-size: 13px; }
  .branch-card ul { margin: 0; padding-inline-start: 16px; font-size: 11px; line-height: 1.55; }
  .branch-card li { margin-bottom: 4px; }
  .detail { color: #475569; font-size: 10px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(project.title)} — ${isRtl ? 'الخريطة الذهنية التفاعلية' : 'Visual Mind Map'}</h1>
      <div class="meta">${escapeHtml(project.subject)}${project.grade ? ` · ${escapeHtml(project.grade)}` : ''}${schoolName ? ` · ${escapeHtml(schoolName)}` : ''}</div>
    </div>
  </div>
  ${svgMarkup ? `<div class="svg-wrap">${svgMarkup}</div>` : ''}
  <div class="grid">${branchesHtml}</div>
</body>
</html>`;
    printHtmlViaHiddenIframe(html);
  };

  const handlePrintFlashcardsSheet = () => {
    const dir = isRtl ? 'rtl' : 'ltr';
    const cardsHtml = flashcards
      .map(
        (c, idx) => `
      <div class="card-pair">
        <div class="card front">
          <div class="tag">${isRtl ? `بطاقة ${idx + 1} · الوجه الأمامي` : `Card ${idx + 1} · Front`}</div>
          <div class="content">${escapeHtml(c.front).replace(/\n/g, '<br/>')}</div>
          ${c.hint ? `<div class="hint">${escapeHtml(c.hint)}</div>` : ''}
        </div>
        <div class="card back">
          <div class="tag">${isRtl ? `بطاقة ${idx + 1} · الإجابة / الشرح` : `Card ${idx + 1} · Answer`}</div>
          <div class="content">${escapeHtml(c.back).replace(/\n/g, '<br/>')}</div>
        </div>
      </div>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(project.title)} - ${isRtl ? 'بطاقات المراجعة' : 'Study Flashcards'}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: 'Cairo', 'Tajawal', Arial, sans-serif; color: #0B1F3A; margin: 0; }
  .header { border-bottom: 2px solid #0B1F3A; padding-bottom: 8px; margin-bottom: 14px; }
  .header h1 { margin: 0; font-size: 17px; }
  .header p { margin: 4px 0 0; font-size: 11px; color: #475569; }
  .card-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; break-inside: avoid; }
  .card { border: 1.5px dashed #94A3B8; border-radius: 10px; padding: 12px; min-height: 92px; display: flex; flex-direction: column; justify-content: space-between; }
  .front { background: #F8FAFC; border-color: #0B1F3A; }
  .back { background: #FFFDF7; border-color: #A58032; }
  .tag { font-size: 10px; font-weight: 700; color: #64748B; margin-bottom: 6px; }
  .content { font-size: 12px; line-height: 1.6; font-weight: 600; }
  .hint { font-size: 10px; color: #A58032; margin-top: 6px; }
</style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(project.title)} — ${isRtl ? 'بطاقات المراجعة السريعة قبل الاختبار' : 'Pre-Exam Study Flashcards'}</h1>
    <p>${escapeHtml(project.subject)}${project.grade ? ` · ${escapeHtml(project.grade)}` : ''} · ${isRtl ? 'قصّ البطاقات على الخط المتقطع واستخدمها للمراجعة الفردية أو الثنائية.' : 'Cut along dashed borders for individual or pair study.'}</p>
  </div>
  ${cardsHtml}
</body>
</html>`;
    printHtmlViaHiddenIframe(html);
  };

  const handleShuffleCards = () => {
    setFlashcards((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setCurrentCardIdx(0);
    setIsFlipped(false);
  };

  const handleMarkCard = (cardId: string, status: 'mastered' | 'review') => {
    if (status === 'mastered') {
      setMasteredIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
      setReviewIds((prev) => prev.filter((id) => id !== cardId));
    } else {
      setReviewIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
      setMasteredIds((prev) => prev.filter((id) => id !== cardId));
    }
    setIsFlipped(false);
    if (filteredFlashcards.length > 1) {
      setCurrentCardIdx((prev) => (prev + 1) % filteredFlashcards.length);
    }
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCardFront.trim() || !newCardBack.trim()) return;
    const card: StudyFlashcard = {
      id: `fc_custom_${Date.now()}`,
      category: newCardCategory,
      front: newCardFront.trim(),
      back: newCardBack.trim(),
      hint: isRtl ? 'بطاقة مضافة بواسطة المعلّم' : 'Teacher custom card',
    };
    setFlashcards((prev) => [card, ...prev]);
    setNewCardFront('');
    setNewCardBack('');
    setShowAddCardForm(false);
    setCardFilter('all');
    setCurrentCardIdx(0);
    setIsFlipped(false);
    onNotify?.(isRtl ? 'تمت إضافة بطاقة المراجعة بنجاح.' : 'Flashcard added.');
  };

  const handleDeleteCard = (cardId: string) => {
    setFlashcards((prev) => prev.filter((c) => c.id !== cardId));
    setMasteredIds((prev) => prev.filter((id) => id !== cardId));
    setReviewIds((prev) => prev.filter((id) => id !== cardId));
    setIsFlipped(false);
  };

  const categoryLabels: Record<FlashcardCategory, string> = {
    concept: isRtl ? 'المفاهيم والمصطلحات' : 'Concepts',
    quote: isRtl ? 'الشواهد والآيات' : 'Verses & Quotes',
    idea: isRtl ? 'الأفكار الرئيسة' : 'Main Ideas',
    question: isRtl ? 'أسئلة مراجعة' : 'Review Qs',
    custom: isRtl ? 'بطاقات المعلّم' : 'Custom',
  };

  return (
    <div
      className={
        smartboardMode
          ? 'fixed inset-0 z-50 bg-[#F7F9FC] dark:bg-slate-950 overflow-y-auto p-4 sm:p-6 space-y-5'
          : 'space-y-5'
      }
    >
      {/* Studio Top Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shrink-0">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'الخريطة الذهنية التفاعلية وبطاقات المراجعة'
                  : 'Interactive Mind Map & Study Flashcards'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'خريطة بصرية للسبورة الذكية والطباعة + بطاقات مراجعة سريعة للمصطلحات والشواهد قبل الاختبار.'
                  : 'Printable smartboard mind map plus interactive pre-exam study flashcards.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sub-mode Toggle */}
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSubMode('mindmap')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                subMode === 'mindmap'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A]'
              }`}
            >
              <Network className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'الخريطة الذهنية' : 'Mind Map'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('flashcards')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                subMode === 'flashcards'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>
                {isRtl ? `بطاقات المراجعة (${flashcards.length})` : `Flashcards (${flashcards.length})`}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSmartboardMode((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253]"
          >
            {smartboardMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>
              {smartboardMode
                ? isRtl
                  ? 'إنهاء وضع السبورة'
                  : 'Exit Smartboard'
                : isRtl
                ? 'وضع السبورة الذكية'
                : 'Smartboard Mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title={isRtl ? 'إعادة التوليد من بيانات الدرس' : 'Reset from lesson data'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isRtl ? 'إعادة ضبط' : 'Reset'}</span>
          </button>
        </div>
      </div>

      {/* MODE 1: INTERACTIVE VISUAL MIND MAP */}
      {subMode === 'mindmap' ? (
        <div className="space-y-4">
          {/* Mind Map Toolbar: Shapes, Node Geometry, Color Palettes & Actions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* 4 Visual Shape Layouts */}
                <div className="flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
                  {(
                    [
                      { id: 'radial', ar: 'شعاعية', en: 'Radial' },
                      { id: 'org_hierarchy', ar: 'هرمية شجرية', en: 'Hierarchy' },
                      { id: 'horizontal_fishbone', ar: 'أفقية متفرّعة', en: 'Horizontal' },
                      { id: 'tree', ar: 'بطاقات تفصيلية', en: 'Cards' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setLayoutStyle(item.id)}
                      className={`px-2.5 py-1.5 rounded-md font-bold transition-colors whitespace-nowrap ${
                        layoutStyle === item.id
                          ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {isRtl ? item.ar : item.en}
                    </button>
                  ))}
                </div>

                {/* Zoom controls for all 3 SVG modes */}
                {isSvgMode && (
                  <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      aria-label="Zoom out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono-num font-bold px-1.5 text-[#0B1F3A] dark:text-slate-200">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                      aria-label="Zoom in"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleShuffleMindMapLook}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C6A253]/70 bg-[#FFFDF8] dark:bg-amber-950/25 text-[#0B1F3A] dark:text-amber-200 text-xs font-bold hover:bg-[#F8F3E6] transition-colors whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
                  <span>{isRtl ? 'تبديل الشكل والألوان' : 'Shuffle Style & Colors'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNewNodeBranchId(branches[0]?.id || '');
                    setShowAddNodeForm((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/35 text-cyan-900 dark:text-cyan-200 text-xs font-bold hover:bg-cyan-100 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إضافة فرع/عقدة' : 'Add Node'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSvgMode && (
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#A58032]" />
                    <span>{isRtl ? 'تنزيل SVG' : 'Export SVG'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrintMindMap}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 text-[#D8BA75]" />
                  <span>{isRtl ? 'طباعة الخريطة (A4)' : 'Print Mind Map'}</span>
                </button>
              </div>
            </div>

            {/* Secondary Style Row: 6 Curated Color Palettes + 3 Node Shapes */}
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'لوحة الألوان:' : 'Color Palette:'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.values(MIND_MAP_THEMES) as MindMapColorTheme[]).map((palette) => {
                    const active = colorThemeId === palette.id;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        onClick={() => setColorThemeId(palette.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-100'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                        }`}
                      >
                        <span className="flex items-center -space-x-1 rtl:space-x-reverse">
                          <span
                            className="w-3 h-3 rounded-full border border-white dark:border-slate-900"
                            style={{ backgroundColor: palette.centerBg }}
                          />
                          <span
                            className="w-3 h-3 rounded-full border border-white dark:border-slate-900"
                            style={{ backgroundColor: palette.branchColors[0] }}
                          />
                          <span
                            className="w-3 h-3 rounded-full border border-white dark:border-slate-900"
                            style={{ backgroundColor: palette.branchColors[1] }}
                          />
                        </span>
                        <span>{isRtl ? palette.labelAr : palette.labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {isSvgMode && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'شكل العقد:' : 'Node Shape:'}
                  </span>
                  <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]">
                    {(
                      [
                        { id: 'rounded', ar: 'ناعم', en: 'Rounded' },
                        { id: 'pill', ar: 'بيضاوي', en: 'Pill' },
                        { id: 'sharp', ar: 'هندسي', en: 'Sharp' },
                      ] as const
                    ).map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => setNodeShape(sh.id)}
                        className={`px-2 py-1 rounded-md font-bold transition-colors whitespace-nowrap ${
                          nodeShape === sh.id
                            ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isRtl ? sh.ar : sh.en}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Add Node Inline Form */}
          {showAddNodeForm && (
            <form
              onSubmit={handleAddNode}
              className="bg-[#FFFDF8] dark:bg-slate-900 border border-[#C6A253]/50 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                  {isRtl ? 'المحور الرئيسي' : 'Branch'}
                </label>
                <select
                  value={newNodeBranchId}
                  onChange={(e) => setNewNodeBranchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                  {isRtl ? 'عنوان العقدة *' : 'Node Title *'}
                </label>
                <input
                  type="text"
                  required
                  value={newNodeLabel}
                  onChange={(e) => setNewNodeLabel(e.target.value)}
                  placeholder={isRtl ? 'مثال: شروط الوضوء' : 'e.g. Core Concept'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                  {isRtl ? 'الشرح المختصر عند النقر' : 'Detail on click'}
                </label>
                <input
                  type="text"
                  value={newNodeDetail}
                  onChange={(e) => setNewNodeDetail(e.target.value)}
                  placeholder={isRtl ? 'تفصيل أو شاهد مختصر...' : 'Brief explanation...'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="md:col-span-2 flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
                >
                  {isRtl ? 'إضافة' : 'Add'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddNodeForm(false)}
                  className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* Mind Map Canvas */}
          {isSvgMode ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div
                className="overflow-auto p-3 sm:p-4 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]"
                style={{ backgroundColor: activeTheme.canvasTint }}
              >
                <div
                  className="mx-auto transition-transform duration-200 origin-center"
                  style={{
                    width: `${Math.round(
                      (layoutStyle === 'org_hierarchy'
                        ? orgHierarchyGeometry.width
                        : layoutStyle === 'horizontal_fishbone'
                        ? horizontalWingGeometry.width
                        : radialGeometry.width) * zoom
                    )}px`,
                    minWidth: '100%',
                  }}
                >
                  {layoutStyle === 'radial' && (
                    <svg
                      ref={svgRef}
                      viewBox={`0 0 ${radialGeometry.width} ${radialGeometry.height}`}
                      className="w-full h-auto select-none"
                      style={{ direction: isRtl ? 'rtl' : 'ltr' }}
                    >
                      <defs>
                        <filter id="nodeShadow" x="-10%" y="-10%" width="120%" height="130%">
                          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0B1F3A" floodOpacity="0.12" />
                        </filter>
                      </defs>

                      {/* Curved Connectors: Center -> Branches -> Leaves */}
                      {radialGeometry.branches.map(({ branch, x: bx, y: by, nodes }) => (
                        <g key={`edges_${branch.id}`}>
                          <path
                            d={`M ${radialGeometry.cx} ${radialGeometry.cy} Q ${(radialGeometry.cx + bx) / 2} ${radialGeometry.cy} ${bx} ${by}`}
                            fill="none"
                            stroke={branch.color}
                            strokeWidth="3.2"
                            strokeOpacity="0.6"
                          />
                          {nodes.map(({ node, x: lx, y: ly }) => (
                            <path
                              key={`edge_${node.id}`}
                              d={`M ${bx} ${by} Q ${(bx + lx) / 2} ${by} ${lx} ${ly}`}
                              fill="none"
                              stroke={branch.color}
                              strokeWidth="1.8"
                              strokeDasharray="4 3"
                              strokeOpacity="0.55"
                            />
                          ))}
                        </g>
                      ))}

                      {/* Leaf Nodes */}
                      {radialGeometry.branches.map(({ branch, nodes }) =>
                        nodes.map(({ node, x: lx, y: ly }) => {
                          const isSelected = selectedNode?.node.id === node.id;
                          return (
                            <g
                              key={node.id}
                              transform={`translate(${lx}, ${ly})`}
                              onClick={() =>
                                setSelectedNode({
                                  branchTitle: branch.title,
                                  branchColor: branch.color,
                                  node,
                                })
                              }
                              className="cursor-pointer"
                            >
                              <rect
                                x="-88"
                                y="-22"
                                width="176"
                                height="44"
                                rx={leafRx}
                                fill={isSelected ? branch.color : activeTheme.leafBg}
                                stroke={branch.color}
                                strokeWidth={isSelected ? '2.5' : '1.6'}
                                filter="url(#nodeShadow)"
                              />
                              <text
                                x="0"
                                y="4"
                                textAnchor="middle"
                                fill={isSelected ? '#FFFFFF' : activeTheme.leafText}
                                fontSize="11.5"
                                fontWeight="700"
                                fontFamily="Cairo, Tajawal, sans-serif"
                              >
                                {trimLabel(node.label, 24)}
                              </text>
                            </g>
                          );
                        })
                      )}

                      {/* Branch Category Nodes */}
                      {radialGeometry.branches.map(({ branch, x: bx, y: by }) => (
                        <g key={branch.id} transform={`translate(${bx}, ${by})`}>
                          <rect
                            x="-80"
                            y="-22"
                            width="160"
                            height="44"
                            rx={branchRx}
                            fill={branch.color}
                            filter="url(#nodeShadow)"
                          />
                          <text
                            x="0"
                            y="5"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="13"
                            fontWeight="800"
                            fontFamily="Cairo, Tajawal, sans-serif"
                          >
                            {trimLabel(branch.title, 20)}
                          </text>
                        </g>
                      ))}

                      {/* Center Lesson Core Node */}
                      <g transform={`translate(${radialGeometry.cx}, ${radialGeometry.cy})`}>
                        <rect
                          x="-112"
                          y="-36"
                          width="224"
                          height="72"
                          rx={centerRx}
                          fill={activeTheme.centerBg}
                          stroke={activeTheme.centerBorder}
                          strokeWidth="3"
                          filter="url(#nodeShadow)"
                        />
                        <text
                          x="0"
                          y="-4"
                          textAnchor="middle"
                          fill={activeTheme.centerSubText}
                          fontSize="11"
                          fontWeight="700"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.subject, 26)}
                        </text>
                        <text
                          x="0"
                          y="17"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="14"
                          fontWeight="800"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.title, 26)}
                        </text>
                      </g>
                    </svg>
                  )}

                  {layoutStyle === 'org_hierarchy' && (
                    <svg
                      ref={svgRef}
                      viewBox={`0 0 ${orgHierarchyGeometry.width} ${orgHierarchyGeometry.height}`}
                      className="w-full h-auto select-none"
                      style={{ direction: isRtl ? 'rtl' : 'ltr' }}
                    >
                      <defs>
                        <filter id="orgShadow" x="-10%" y="-10%" width="120%" height="130%">
                          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0B1F3A" floodOpacity="0.12" />
                        </filter>
                      </defs>

                      {/* Top Orthogonal Spine from Root to Branches */}
                      {orgHierarchyGeometry.branches.map(({ branch, x: bx, y: by, nodes }) => {
                        const midY = (orgHierarchyGeometry.rootY + 38 + by - 22) / 2;
                        const lastLeafY = nodes.length > 0 ? nodes[nodes.length - 1].y : by;
                        return (
                          <g key={`org_edges_${branch.id}`}>
                            <path
                              d={`M ${orgHierarchyGeometry.cx} ${orgHierarchyGeometry.rootY + 36} L ${orgHierarchyGeometry.cx} ${midY} L ${bx} ${midY} L ${bx} ${by - 22}`}
                              fill="none"
                              stroke={branch.color}
                              strokeWidth="2.8"
                              strokeOpacity="0.65"
                            />
                            {nodes.length > 0 && (
                              <line
                                x1={bx}
                                y1={by + 22}
                                x2={bx}
                                y2={lastLeafY}
                                stroke={branch.color}
                                strokeWidth="2"
                                strokeOpacity="0.45"
                              />
                            )}
                          </g>
                        );
                      })}

                      {/* Leaf Nodes stacked under each branch */}
                      {orgHierarchyGeometry.branches.map(({ branch, nodes }) =>
                        nodes.map(({ node, x: lx, y: ly }) => {
                          const isSelected = selectedNode?.node.id === node.id;
                          return (
                            <g
                              key={node.id}
                              transform={`translate(${lx}, ${ly})`}
                              onClick={() =>
                                setSelectedNode({
                                  branchTitle: branch.title,
                                  branchColor: branch.color,
                                  node,
                                })
                              }
                              className="cursor-pointer"
                            >
                              <rect
                                x="-102"
                                y="-22"
                                width="204"
                                height="44"
                                rx={leafRx}
                                fill={isSelected ? branch.color : activeTheme.leafBg}
                                stroke={branch.color}
                                strokeWidth={isSelected ? '2.5' : '1.6'}
                                filter="url(#orgShadow)"
                              />
                              <text
                                x="0"
                                y="4"
                                textAnchor="middle"
                                fill={isSelected ? '#FFFFFF' : activeTheme.leafText}
                                fontSize="11.5"
                                fontWeight="700"
                                fontFamily="Cairo, Tajawal, sans-serif"
                              >
                                {trimLabel(node.label, 28)}
                              </text>
                            </g>
                          );
                        })
                      )}

                      {/* Branch Header Nodes */}
                      {orgHierarchyGeometry.branches.map(({ branch, x: bx, y: by }) => (
                        <g key={branch.id} transform={`translate(${bx}, ${by})`}>
                          <rect
                            x="-96"
                            y="-22"
                            width="192"
                            height="44"
                            rx={branchRx}
                            fill={branch.color}
                            filter="url(#orgShadow)"
                          />
                          <text
                            x="0"
                            y="5"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="13"
                            fontWeight="800"
                            fontFamily="Cairo, Tajawal, sans-serif"
                          >
                            {trimLabel(branch.title, 22)}
                          </text>
                        </g>
                      ))}

                      {/* Top Root Lesson Node */}
                      <g transform={`translate(${orgHierarchyGeometry.cx}, ${orgHierarchyGeometry.rootY})`}>
                        <rect
                          x="-150"
                          y="-36"
                          width="300"
                          height="72"
                          rx={centerRx}
                          fill={activeTheme.centerBg}
                          stroke={activeTheme.centerBorder}
                          strokeWidth="3"
                          filter="url(#orgShadow)"
                        />
                        <text
                          x="0"
                          y="-4"
                          textAnchor="middle"
                          fill={activeTheme.centerSubText}
                          fontSize="11.5"
                          fontWeight="700"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.subject, 34)}
                        </text>
                        <text
                          x="0"
                          y="18"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="15"
                          fontWeight="800"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.title, 34)}
                        </text>
                      </g>
                    </svg>
                  )}

                  {layoutStyle === 'horizontal_fishbone' && (
                    <svg
                      ref={svgRef}
                      viewBox={`0 0 ${horizontalWingGeometry.width} ${horizontalWingGeometry.height}`}
                      className="w-full h-auto select-none"
                      style={{ direction: isRtl ? 'rtl' : 'ltr' }}
                    >
                      <defs>
                        <filter id="wingShadow" x="-10%" y="-10%" width="120%" height="130%">
                          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0B1F3A" floodOpacity="0.12" />
                        </filter>
                      </defs>

                      {/* Smooth Cubic S-Curves from Center Hub to Left & Right Wings */}
                      {horizontalWingGeometry.branches.map(({ branch, dir, x: bx, y: by, nodes }) => (
                        <g key={`wing_edges_${branch.id}`}>
                          <path
                            d={`M ${horizontalWingGeometry.cx + dir * 108} ${horizontalWingGeometry.cy} C ${horizontalWingGeometry.cx + dir * 165} ${horizontalWingGeometry.cy}, ${bx - dir * 115} ${by}, ${bx - dir * 82} ${by}`}
                            fill="none"
                            stroke={branch.color}
                            strokeWidth="3.2"
                            strokeOpacity="0.65"
                          />
                          {nodes.map(({ node, x: lx, y: ly }) => (
                            <path
                              key={`wing_edge_${node.id}`}
                              d={`M ${bx + dir * 82} ${by} C ${bx + dir * 125} ${by}, ${lx - dir * 125} ${ly}, ${lx - dir * 94} ${ly}`}
                              fill="none"
                              stroke={branch.color}
                              strokeWidth="1.9"
                              strokeOpacity="0.52"
                            />
                          ))}
                        </g>
                      ))}

                      {/* Wing Leaf Nodes */}
                      {horizontalWingGeometry.branches.map(({ branch, nodes }) =>
                        nodes.map(({ node, x: lx, y: ly }) => {
                          const isSelected = selectedNode?.node.id === node.id;
                          return (
                            <g
                              key={node.id}
                              transform={`translate(${lx}, ${ly})`}
                              onClick={() =>
                                setSelectedNode({
                                  branchTitle: branch.title,
                                  branchColor: branch.color,
                                  node,
                                })
                              }
                              className="cursor-pointer"
                            >
                              <rect
                                x="-94"
                                y="-20"
                                width="188"
                                height="40"
                                rx={leafRx}
                                fill={isSelected ? branch.color : activeTheme.leafBg}
                                stroke={branch.color}
                                strokeWidth={isSelected ? '2.5' : '1.6'}
                                filter="url(#wingShadow)"
                              />
                              <text
                                x="0"
                                y="4"
                                textAnchor="middle"
                                fill={isSelected ? '#FFFFFF' : activeTheme.leafText}
                                fontSize="11.5"
                                fontWeight="700"
                                fontFamily="Cairo, Tajawal, sans-serif"
                              >
                                {trimLabel(node.label, 26)}
                              </text>
                            </g>
                          );
                        })
                      )}

                      {/* Wing Branch Nodes */}
                      {horizontalWingGeometry.branches.map(({ branch, x: bx, y: by }) => (
                        <g key={branch.id} transform={`translate(${bx}, ${by})`}>
                          <rect
                            x="-82"
                            y="-22"
                            width="164"
                            height="44"
                            rx={branchRx}
                            fill={branch.color}
                            filter="url(#wingShadow)"
                          />
                          <text
                            x="0"
                            y="5"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="12.5"
                            fontWeight="800"
                            fontFamily="Cairo, Tajawal, sans-serif"
                          >
                            {trimLabel(branch.title, 20)}
                          </text>
                        </g>
                      ))}

                      {/* Center Spine Hub Node */}
                      <g transform={`translate(${horizontalWingGeometry.cx}, ${horizontalWingGeometry.cy})`}>
                        <rect
                          x="-108"
                          y="-42"
                          width="216"
                          height="84"
                          rx={centerRx}
                          fill={activeTheme.centerBg}
                          stroke={activeTheme.centerBorder}
                          strokeWidth="3"
                          filter="url(#wingShadow)"
                        />
                        <text
                          x="0"
                          y="-6"
                          textAnchor="middle"
                          fill={activeTheme.centerSubText}
                          fontSize="11"
                          fontWeight="700"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.subject, 24)}
                        </text>
                        <text
                          x="0"
                          y="17"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="14"
                          fontWeight="800"
                          fontFamily="Cairo, Tajawal, sans-serif"
                        >
                          {trimLabel(project.title, 24)}
                        </text>
                      </g>
                    </svg>
                  )}
                </div>
              </div>

              {/* Selected Node Inspector Strip */}
              <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60">
                {selectedNode ? (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white"
                          style={{ backgroundColor: selectedNode.branchColor }}
                        >
                          {selectedNode.branchTitle}
                        </span>
                        <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                          {selectedNode.node.label}
                        </h3>
                        {selectedNode.node.pageRef && (
                          <span className="text-[11px] font-mono-num text-[#A58032] font-bold">
                            ({selectedNode.node.pageRef})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {selectedNode.node.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNode(null)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#A58032] shrink-0" />
                    <span>
                      {isRtl
                        ? 'اضغط على أي عقدة في الخريطة الذهنية لعرض شرحها التفصيلي الكامل على السبورة.'
                        : 'Click any node in the mind map to display its full classroom explanation.'}
                    </span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            /* Hierarchical Editable Tree View (Themed with Active Color Palette) */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {themedBranches.map((branch) => (
                <div
                  key={branch.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
                >
                  <div
                    className="px-4 py-3 text-white flex items-center justify-between"
                    style={{ backgroundColor: branch.color }}
                  >
                    <h3 className="text-sm font-extrabold">{branch.title}</h3>
                    <span className="text-[11px] font-mono-num bg-white/20 px-2 py-0.5 rounded-full font-bold">
                      {branch.nodes.length}
                    </span>
                  </div>
                  <div className="p-4 space-y-2.5">
                    {branch.nodes.map((node) => (
                      <div
                        key={node.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex items-start justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                              {node.label}
                            </p>
                            {node.pageRef && (
                              <span className="text-[10px] font-mono-num text-[#A58032] font-bold">
                                {node.pageRef}
                              </span>
                            )}
                          </div>
                          {node.detail && node.detail !== node.label && (
                            <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                              {node.detail}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteNode(branch.id, node.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          aria-label={isRtl ? 'حذف العقدة' : 'Delete node'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* MODE 2: INTERACTIVE STUDY FLASHCARDS */
        <div className="space-y-4">
          {/* Mastery Progress & Controls */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isRtl ? `الكل (${flashcards.length})` : `All (${flashcards.length})` },
                    { id: 'concept', label: categoryLabels.concept },
                    { id: 'quote', label: categoryLabels.quote },
                    { id: 'idea', label: categoryLabels.idea },
                    { id: 'question', label: categoryLabels.question },
                    {
                      id: 'needs_review',
                      label: isRtl ? 'تحتاج مراجعة' : 'Needs Review',
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setCardFilter(f.id);
                      setCurrentCardIdx(0);
                      setIsFlipped(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      cardFilter === f.id
                        ? 'bg-[#0B1F3A] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleShuffleCards}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Shuffle className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'خلط عشوائي' : 'Shuffle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddCardForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-900 text-xs font-bold hover:bg-cyan-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'بطاقة جديدة' : 'New Card'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintFlashcardsSheet}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
                >
                  <Printer className="w-3.5 h-3.5 text-[#D8BA75]" />
                  <span>{isRtl ? 'طباعة بطاقات قابلة للقص' : 'Print Cut-Out Cards'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  {isRtl ? 'مستوى إتقان بطاقات المراجعة' : 'Flashcards Mastery Progress'}
                </span>
                <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                  {masteredCount} / {flashcards.length} ({masteryPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${masteryPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Add Custom Flashcard Form */}
          {showAddCardForm && (
            <form
              onSubmit={handleAddCard}
              className="bg-[#FFFDF8] dark:bg-slate-900 border border-[#C6A253]/50 rounded-xl p-4 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                    {isRtl ? 'التصنيف' : 'Category'}
                  </label>
                  <select
                    value={newCardCategory}
                    onChange={(e) => setNewCardCategory(e.target.value as FlashcardCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="concept">{categoryLabels.concept}</option>
                    <option value="quote">{categoryLabels.quote}</option>
                    <option value="idea">{categoryLabels.idea}</option>
                    <option value="question">{categoryLabels.question}</option>
                    <option value="custom">{categoryLabels.custom}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                    {isRtl ? 'الوجه الأمامي (المصطلح / السؤال / الشاهد) *' : 'Front (Term / Prompt) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newCardFront}
                    onChange={(e) => setNewCardFront(e.target.value)}
                    placeholder={isRtl ? 'مثال: ما المقصود بالتقوى؟' : 'e.g. Define term...'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                    {isRtl ? 'الوجه الخلفي (التعريف / الإجابة النموذجية) *' : 'Back (Answer / Definition) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newCardBack}
                    onChange={(e) => setNewCardBack(e.target.value)}
                    placeholder={isRtl ? 'الإجابة الواضحة للطالب...' : 'Clear student answer...'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCardForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
                >
                  {isRtl ? 'حفظ البطاقة' : 'Save Card'}
                </button>
              </div>
            </form>
          )}

          {/* Active Interactive Flip Card */}
          {currentCard ? (
            <div className="max-w-2xl mx-auto space-y-4">
              <button
                type="button"
                onClick={() => setIsFlipped((prev) => !prev)}
                className={`w-full min-h-[260px] rounded-2xl border-2 p-7 text-center flex flex-col items-center justify-between gap-4 shadow-sm transition-all duration-200 hover:shadow-md ${
                  isFlipped
                    ? 'bg-[#FFFDF8] dark:bg-slate-900 border-[#C6A253]'
                    : 'bg-[#0B1F3A] text-white border-[#C6A253]/60'
                }`}
              >
                <div className="w-full flex items-center justify-between text-xs">
                  <span
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      isFlipped
                        ? 'bg-[#F8F3E6] text-[#A58032]'
                        : 'bg-white/10 text-[#D8BA75]'
                    }`}
                  >
                    {categoryLabels[currentCard.category]}
                    {currentCard.pageRef ? ` · ${currentCard.pageRef}` : ''}
                  </span>
                  <span
                    className={`font-mono-num font-bold ${
                      isFlipped ? 'text-slate-500' : 'text-slate-300'
                    }`}
                  >
                    {currentCardIdx + 1} / {filteredFlashcards.length}
                  </span>
                </div>

                <div className="py-4 space-y-2 max-w-xl">
                  <p
                    className={`text-[11px] font-bold uppercase tracking-wide ${
                      isFlipped ? 'text-[#A58032]' : 'text-[#D8BA75]'
                    }`}
                  >
                    {isFlipped
                      ? isRtl
                        ? 'الإجابة / التعريف الموثّق'
                        : 'Verified Answer / Definition'
                      : isRtl
                      ? 'اختبر معلوماتك'
                      : 'Test Your Knowledge'}
                  </p>
                  <p
                    className={`text-lg sm:text-xl font-extrabold leading-relaxed whitespace-pre-line ${
                      isFlipped ? 'text-[#0B1F3A] dark:text-white' : 'text-white'
                    }`}
                  >
                    {isFlipped ? currentCard.back : currentCard.front}
                  </p>
                  {!isFlipped && currentCard.hint && (
                    <p className="text-xs text-slate-300 pt-1">{currentCard.hint}</p>
                  )}
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    isFlipped ? 'text-slate-500' : 'text-[#D8BA75]'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>
                    {isFlipped
                      ? isRtl
                        ? 'اضغط للعودة للسؤال'
                        : 'Tap to flip back'
                      : isRtl
                      ? 'اضغط لقلب البطاقة وإظهار الإجابة'
                      : 'Tap to flip and reveal answer'}
                  </span>
                </div>
              </button>

              {/* Card Navigation & Self-Assessment Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsFlipped(false);
                    setCurrentCardIdx((prev) =>
                      prev === 0 ? filteredFlashcards.length - 1 : prev - 1
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50"
                >
                  {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  <span>{isRtl ? 'السابقة' : 'Previous'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleMarkCard(currentCard.id, 'review')}
                    className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 transition-colors"
                  >
                    {isRtl ? 'أحتاج مراجعة لاحقًا' : 'Review Again'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkCard(currentCard.id, 'mastered')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isRtl ? 'أتقنتها' : 'Mastered'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsFlipped(false);
                    setCurrentCardIdx((prev) => (prev + 1) % filteredFlashcards.length);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50"
                >
                  <span>{isRtl ? 'التالية' : 'Next'}</span>
                  {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>

              {/* Compact All Cards Preview Grid */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2.5 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'جميع البطاقات في هذه المجموعة:' : 'All cards in this deck:'}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredFlashcards.map((card, idx) => {
                    const isMastered = masteredIds.includes(card.id);
                    const isActive = idx === currentCardIdx;
                    return (
                      <div
                        key={card.id}
                        className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                          isActive
                            ? 'border-[#0B1F3A] bg-[#F8FAFC] dark:bg-slate-800'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#C6A253]'
                        }`}
                        onClick={() => {
                          setCurrentCardIdx(idx);
                          setIsFlipped(false);
                        }}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {isMastered && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                            <p className="font-bold text-[#0B1F3A] dark:text-white truncate">{card.front}</p>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{card.back}</p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCard(card.id);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          aria-label={isRtl ? 'حذف البطاقة' : 'Delete card'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'لا توجد بطاقات ضمن هذا التصنيف حاليًا.' : 'No flashcards in this filter.'}
              </p>
              <button
                type="button"
                onClick={() => setCardFilter('all')}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold"
              >
                {isRtl ? 'عرض جميع البطاقات' : 'Show All Cards'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
