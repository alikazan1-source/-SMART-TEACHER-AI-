import React from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { classifyError, trackError, type ActionableFeedback } from '../services/errorService';

interface State {
  hasError: boolean;
  feedback: ActionableFeedback | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, feedback: null };
  }

  static getDerivedStateFromError(error: Error): State {
    const feedback = classifyError(error, {
      operation: 'react:render-boundary',
      category: 'runtime',
    });
    return { hasError: true, feedback };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    trackError(error, {
      operation: 'react:render-boundary',
      category: 'runtime',
      notifyUser: false,
      meta: {
        hasComponentStack: Boolean(info?.componentStack),
      },
    });
  }

  render() {
    if (this.state.hasError) {
      const isEn = typeof document !== 'undefined' && document.documentElement.dir === 'ltr';
      const feedback = this.state.feedback;
      const title = feedback
        ? isEn
          ? feedback.titleEn
          : feedback.titleAr
        : isEn
          ? 'An unexpected error occurred'
          : 'حدث خطأ غير متوقع أثناء التشغيل';
      const message = feedback
        ? isEn
          ? feedback.messageEn
          : feedback.messageAr
        : isEn
          ? 'Your saved lessons remain safe in the cloud.'
          : 'بيانات دروسك المحفوظة آمنة في السحابة.';
      const steps = feedback ? (isEn ? feedback.stepsEn : feedback.stepsAr) : [];

      return (
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#A58032] dark:text-[#D8BA75] mb-1">
                  {isEn ? 'Recovery Assistant' : 'مساعد الاستعادة'}
                </p>
                <h1 className="text-lg font-bold text-[#0B1F3A] dark:text-slate-100">{title}</h1>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>

            {steps.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                  {isEn ? 'Recommended steps:' : 'خطوات مقترحة للحل:'}
                </p>
                <ul className="space-y-1.5">
                  {steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#A58032] dark:text-[#D8BA75]" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132C4E] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isEn ? 'Reload Workspace' : 'إعادة تحميل المنصة'}</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
