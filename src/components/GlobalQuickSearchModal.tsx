import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Bot,
  Calendar,
  CornerDownLeft,
  FileQuestion,
  Folder,
  FolderDown,
  FolderOpen,
  Gamepad2,
  Layers,
  MessageSquare,
  Network,
  Palette,
  Plus,
  Presentation,
  QrCode,
  Search,
  Settings,
  Shield,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';

interface GlobalQuickSearchModalProps {
  open: boolean;
  lang: AppLanguage;
  projects: LessonProject[];
  folders: LessonFolder[];
  isAdmin: boolean;
  activeProject?: LessonProject | null;
  onClose: () => void;
  onOpenProject: (project: LessonProject, tab?: WorkspaceTab) => void;
  onSwitchActiveProjectTab?: (tab: WorkspaceTab) => void;
  onSelectFolder: (folderId: string) => void;
  onNavigateSection: (section: string) => void;
}

interface SearchResultItem {
  id: string;
  group: 'active_modules' | 'lessons' | 'questions' | 'folders' | 'commands';
  title: string;
  subtitle: string;
  meta?: string;
  icon: React.ReactNode;
  action: () => void;
}

export const GlobalQuickSearchModal: React.FC<GlobalQuickSearchModalProps> = ({
  open,
  lang,
  projects,
  folders,
  isAdmin,
  activeProject = null,
  onClose,
  onOpenProject,
  onSwitchActiveProjectTab,
  onSelectFolder,
  onNavigateSection,
}) => {
  const isRtl = lang === 'ar';
  const [queryText, setQueryText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = queryText.trim().toLowerCase();
    const list: SearchResultItem[] = [];

    // 0. If a lesson is currently open, offer instant jump to its modules
    if (activeProject && onSwitchActiveProjectTab) {
      const cleanActiveTitle = stripAdaptedTitleSuffix(activeProject.title) || activeProject.title;
      const activeTabs: Array<{
        tab: WorkspaceTab;
        titleAr: string;
        titleEn: string;
        keywords: string;
        icon: React.ReactNode;
      }> = [
        { tab: 'plan', titleAr: 'نموذج التحضير المعتمد', titleEn: 'Lesson Prep Plan', keywords: 'plan prep تحضير خطة', icon: <BookOpen className="w-4 h-4 text-blue-600" /> },
        { tab: 'interactive', titleAr: 'الدرس التفاعلي', titleEn: 'Interactive Lesson', keywords: 'interactive تفاعلي', icon: <Layers className="w-4 h-4 text-teal-600" /> },
        { tab: 'presentation', titleAr: 'عرض PowerPoint والشرائح', titleEn: 'PowerPoint Slides', keywords: 'pptx slides عرض شرائح', icon: <Presentation className="w-4 h-4 text-amber-600" /> },
        { tab: 'competition', titleAr: 'المسابقة الإلكترونية', titleEn: 'Electronic Competition', keywords: 'competition quiz مسابقة', icon: <Trophy className="w-4 h-4 text-emerald-600" /> },
        { tab: 'game', titleAr: 'الألعاب التفاعلية', titleEn: 'Educational Games', keywords: 'game العاب لعبة', icon: <Gamepad2 className="w-4 h-4 text-violet-600" /> },
        { tab: 'mindmap', titleAr: 'الخريطة الذهنية والبطاقات', titleEn: 'Mind Map & Cards', keywords: 'mindmap flashcards خريطة بطاقات', icon: <Network className="w-4 h-4 text-cyan-600" /> },
        { tab: 'questions', titleAr: 'بنك أسئلة هذا الدرس', titleEn: 'Lesson Question Bank', keywords: 'questions exam اسئلة', icon: <FileQuestion className="w-4 h-4 text-rose-600" /> },
        { tab: 'assistant', titleAr: 'مساعد الحصة الذكي', titleEn: 'Smart Lesson Assistant', keywords: 'assistant ai chat مساعد ذكي', icon: <Bot className="w-4 h-4 text-teal-700" /> },
        { tab: 'downloads', titleAr: 'النتائج والتنزيلات لهذا الدرس', titleEn: 'Lesson Results & Exports', keywords: 'downloads export pdf word تنزيلات تصدير', icon: <FolderDown className="w-4 h-4 text-indigo-600" /> },
      ];

      for (const mod of activeTabs) {
        if (
          !q ||
          mod.titleAr.toLowerCase().includes(q) ||
          mod.titleEn.toLowerCase().includes(q) ||
          mod.keywords.toLowerCase().includes(q)
        ) {
          list.push({
            id: `active_mod_${mod.tab}`,
            group: 'active_modules',
            title: isRtl ? mod.titleAr : mod.titleEn,
            subtitle: cleanActiveTitle,
            icon: mod.icon,
            action: () => {
              onSwitchActiveProjectTab(mod.tab);
              onClose();
            },
          });
        }
      }
    }

    // 1. Matching lessons (up to 6)
    const matchedProjects = projects
      .filter((p) => {
        if (!q) return p.status !== 'archived';
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.subject || '').toLowerCase().includes(q) ||
          (p.grade || '').toLowerCase().includes(q) ||
          (p.stage || '').toLowerCase().includes(q) ||
          (p.lessonPlan?.objectives || []).some((obj) => obj.text.toLowerCase().includes(q))
        );
      })
      .slice(0, q ? 8 : 5);

    for (const proj of matchedProjects) {
      const slidesCount = proj.presentation?.slides?.length || 0;
      const questionsCount = proj.questionBank?.length || 0;
      list.push({
        id: `lesson_${proj.id}`,
        group: 'lessons',
        title: stripAdaptedTitleSuffix(proj.title) || proj.title,
        subtitle: [proj.subject, proj.grade || proj.stage].filter(Boolean).join(' · '),
        meta: isRtl
          ? `${slidesCount} شريحة · ${questionsCount} سؤال`
          : `${slidesCount} slides · ${questionsCount} Q`,
        icon: <BookOpen className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75]" />,
        action: () => {
          onOpenProject(proj, 'hub');
          onClose();
        },
      });
    }

    // 2. Matching questions across all lessons (when user types >= 2 chars)
    if (q.length >= 2) {
      let qHits = 0;
      for (const proj of projects) {
        if (qHits >= 6) break;
        const bank = proj.questionBank || [];
        for (let i = 0; i < bank.length; i++) {
          if (qHits >= 6) break;
          const item = bank[i];
          if (
            (item.question || '').toLowerCase().includes(q) ||
            (item.answer || '').toLowerCase().includes(q) ||
            (item.bloomLevel || '').toLowerCase().includes(q)
          ) {
            list.push({
              id: `question_${proj.id}_${item.id || i}`,
              group: 'questions',
              title: item.question,
              subtitle: `${proj.title} · ${proj.subject}`,
              meta: item.bloomLevel || '',
              icon: <FileQuestion className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />,
              action: () => {
                onOpenProject(proj, 'questions');
                onClose();
              },
            });
            qHits += 1;
          }
        }
      }
    }

    // 3. Matching smart folders
    const matchedFolders = folders
      .filter((f) => !q || f.name.toLowerCase().includes(q) || (f.description || '').toLowerCase().includes(q))
      .slice(0, q ? 5 : 3);
    for (const folder of matchedFolders) {
      const count = projects.filter((p) => p.folderId === folder.id).length;
      list.push({
        id: `folder_${folder.id}`,
        group: 'folders',
        title: folder.name,
        subtitle: folder.description || (isRtl ? 'مجلد دروس ذكي' : 'Smart lesson folder'),
        meta: isRtl ? `${count} درس` : `${count} lessons`,
        icon: <Folder className="w-4 h-4 text-[#A58032]" />,
        action: () => {
          onSelectFolder(folder.id);
          onClose();
        },
      });
    }

    // 4. Quick navigation commands
    const commands: Array<{
      id: string;
      titleAr: string;
      titleEn: string;
      subAr: string;
      subEn: string;
      keywords: string;
      section: string;
      icon: React.ReactNode;
    }> = [
      {
        id: 'cmd_new',
        titleAr: 'إنشاء درس جديد بالذكاء الاصطناعي',
        titleEn: 'Create New AI Lesson',
        subAr: 'رفع ملف PDF أو صور صفحات الكتاب وتوليد الحقيبة الكاملة',
        subEn: 'Upload PDF or textbook photos to build a full lesson kit',
        keywords: 'new create lesson pdf انشاء جديد تحضير درس',
        section: 'new',
        icon: <Plus className="w-4 h-4 text-[#A58032]" />,
      },
      {
        id: 'cmd_library',
        titleAr: 'مكتبة الدروس',
        titleEn: 'Lesson Library',
        subAr: 'استعراض وتنظيم كافة دروسك ومجلداتك',
        subEn: 'Browse and organize all lessons and folders',
        keywords: 'library lessons مكتبة دروس ارشيف',
        section: 'library',
        icon: <FolderOpen className="w-4 h-4 text-[#0B1F3A] dark:text-slate-200" />,
      },
      {
        id: 'cmd_presentations',
        titleAr: 'العروض التقديمية (PowerPoint)',
        titleEn: 'Presentations (PowerPoint)',
        subAr: 'تصفح وتصدير العروض التقديمية المكتملة',
        subEn: 'Browse and export ready PowerPoint decks',
        keywords: 'pptx slides presentation عروض تقديمية شرائح باوربوينت',
        section: 'presentations',
        icon: <Presentation className="w-4 h-4 text-amber-700 dark:text-amber-400" />,
      },
      {
        id: 'cmd_questions',
        titleAr: 'بنك الأسئلة الشامل',
        titleEn: 'Global Question Bank',
        subAr: 'تصفية حسب تصنيف بلوم وتصدير Excel وCSV',
        subEn: 'Filter by Bloom taxonomy and export Excel/CSV',
        keywords: 'question bank bloom exam اسئلة بنك اختبارات بلوم',
        section: 'questions',
        icon: <FileQuestion className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />,
      },
      {
        id: 'cmd_interactive',
        titleAr: 'الدروس التفاعلية',
        titleEn: 'Interactive Lessons',
        subAr: 'تشغيل الدروس التفاعلية وتصدير HTML',
        subEn: 'Launch interactive lessons and HTML exports',
        keywords: 'interactive html تفاعلي',
        section: 'interactive',
        icon: <Layers className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />,
      },
      {
        id: 'cmd_messages',
        titleAr: 'مركز الرسائل الجماعية والإشعارات',
        titleEn: 'Group Messages & Broadcasts',
        subAr: 'التواصل مع الزملاء ومتابعة تحديثات الإدارة',
        subEn: 'Teacher broadcasts and admin updates',
        keywords: 'messages chat broadcast رسائل جماعية اشعارات',
        section: 'messages',
        icon: <MessageSquare className="w-4 h-4 text-[#0B1F3A] dark:text-slate-200" />,
      },
      {
        id: 'cmd_planner',
        titleAr: 'الخطة السنوية الذكية',
        titleEn: 'Smart Annual Planner',
        subAr: 'توزيع المنهج والجدولة الأسبوعية للحصص',
        subEn: 'Curriculum pacing and weekly schedule',
        keywords: 'planner calendar annual خطة سنوية تقويم جدول',
        section: 'calendar',
        icon: <Calendar className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        id: 'cmd_student_tools',
        titleAr: 'أدوات الطلاب ومولّد رموز QR',
        titleEn: 'Student Tools & QR Badges',
        subAr: 'توليد وطباعة بطاقات QR جماعية وروابط الدخول المباشر للطلاب',
        subEn: 'Generate printable bulk QR badges and live student links',
        keywords: 'qr student tools badges print طلاب رمز باركود بطاقات',
        section: 'student-tools',
        icon: <QrCode className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />,
      },
      {
        id: 'cmd_downloads',
        titleAr: 'النتائج والتنزيلات الشاملة',
        titleEn: 'Results & Downloads Center',
        subAr: 'تصدير PDF وWord وPowerPoint وZIP لجميع الدروس',
        subEn: 'Export PDF, Word, PowerPoint, and ZIP files across lessons',
        keywords: 'downloads exports pdf word pptx zip نتائج تنزيلات تصدير',
        section: 'downloads',
        icon: <FolderDown className="w-4 h-4 text-blue-700 dark:text-blue-400" />,
      },
      {
        id: 'cmd_lesson_bank',
        titleAr: 'بنك الحصص والبحث بالآية والحديث',
        titleEn: 'Smart Lesson Bank',
        subAr: 'تصفح بنك الحصص والبحث الذكي في النصوص والموضوعات',
        subEn: 'Browse shared lessons and smart topic search',
        keywords: 'bank quran ayah hadith بنك حصص اية حديث بحث',
        section: 'lesson-bank',
        icon: <Archive className="w-4 h-4 text-teal-700 dark:text-teal-400" />,
      },
      {
        id: 'cmd_templates',
        titleAr: 'قوالب العروض التقديمية',
        titleEn: 'Presentation Templates',
        subAr: 'اختيار هوية وتصميم الشرائح لبدء درس جديد',
        subEn: 'Pick slide themes and visual templates for lessons',
        keywords: 'templates design theme قوالب عروض تصميم',
        section: 'templates',
        icon: <Palette className="w-4 h-4 text-amber-700 dark:text-amber-400" />,
      },
      {
        id: 'cmd_invite',
        titleAr: 'دعوة الزملاء والمعلمين',
        titleEn: 'Invite Colleagues',
        subAr: 'مشاركة رابط الدعوة والعمل التعاوني مع الزملاء',
        subEn: 'Share referral links and collaborate with colleagues',
        keywords: 'invite colleague share دعوة زملاء مشاركة',
        section: 'invite',
        icon: <UserPlus className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />,
      },
      {
        id: 'cmd_settings',
        titleAr: 'إعدادات الحساب والمدرسة',
        titleEn: 'Account & School Settings',
        subAr: 'تعديل الاسم والشعار واللغة والمظهر',
        subEn: 'Update profile, school logo, language, and theme',
        keywords: 'settings profile theme اعدادات حساب مدرسة',
        section: 'settings',
        icon: <Settings className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      },
    ];

    if (isAdmin) {
      commands.push({
        id: 'cmd_admin',
        titleAr: 'لوحة تحكم مدير المنصة',
        titleEn: 'Admin Control Console',
        subAr: 'المتواجدون الآن، ملفات المعلمين، وكافة الدروس',
        subEn: 'Online teachers, directory, and all lessons',
        keywords: 'admin online مدير متواجدين معلمين',
        section: 'admin',
        icon: <Shield className="w-4 h-4 text-[#A58032]" />,
      });
    }

    for (const cmd of commands) {
      if (
        !q ||
        cmd.titleAr.toLowerCase().includes(q) ||
        cmd.titleEn.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
      ) {
        list.push({
          id: cmd.id,
          group: 'commands',
          title: isRtl ? cmd.titleAr : cmd.titleEn,
          subtitle: isRtl ? cmd.subAr : cmd.subEn,
          icon: cmd.icon,
          action: () => {
            onNavigateSection(cmd.section);
            onClose();
          },
        });
      }
    }

    return list;
  }, [
    queryText,
    projects,
    folders,
    isAdmin,
    isRtl,
    activeProject,
    onOpenProject,
    onSwitchActiveProjectTab,
    onSelectFolder,
    onNavigateSection,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
        );
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        results[activeIndex].action();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, onClose]);

  if (!open) return null;

  const groupLabels: Record<SearchResultItem['group'], string> = {
    active_modules: isRtl ? 'أقسام الدرس المفتوح حاليًا' : 'Current Lesson Modules',
    lessons: isRtl ? 'الدروس والمشاريع' : 'Lessons & Projects',
    questions: isRtl ? 'بنك الأسئلة' : 'Question Bank',
    folders: isRtl ? 'المجلدات الذكية' : 'Smart Folders',
    commands: isRtl ? 'انتقال سريع في المنصة' : 'Quick Navigation',
  };

  let lastRenderedGroup: SearchResultItem['group'] | null = null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-[2px] pt-[10vh] px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'بحث سريع في المنصة' : 'Quick platform search'}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
      >
        {/* Search Input Bar */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <Search className="w-5 h-5 text-[#A58032] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={
              isRtl
                ? 'ابحث في الدروس، بنك الأسئلة، المجلدات، أو انتقل لقسم...'
                : 'Search lessons, question bank, folders, or jump to a section...'
            }
            className="flex-1 bg-transparent text-sm text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5 py-0.5"
            >
              {isRtl ? 'مسح' : 'Clear'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {results.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1.5">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'لا توجد نتائج مطابقة' : 'No matching results'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'جرّب البحث بعنوان درس أو مادة دراسية أو كلمة من سؤال.'
                  : 'Try searching by lesson title, subject, or question text.'}
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const showGroupHeader = item.group !== lastRenderedGroup;
              lastRenderedGroup = item.group;
              const isSelected = idx === activeIndex;

              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="px-4 py-2 bg-[#F7F9FC] dark:bg-slate-950/60 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {groupLabels[item.group]}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.action}
                    className={`w-full px-4 py-3 text-start flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-[#F8F3E6]/90 dark:bg-slate-800'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {item.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-white truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.meta && (
                        <span className="hidden sm:inline text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                          {item.meta}
                        </span>
                      )}
                      {isSelected && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-[#A58032]" />
                      )}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="px-4 py-2.5 bg-[#F7F9FC] dark:bg-slate-950/70 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {isRtl ? 'استخدم الأسهم للتنقل و Enter للفتح' : 'Use arrow keys to navigate and Enter to open'}
          </span>
          <span className="font-mono-num">ESC · Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
