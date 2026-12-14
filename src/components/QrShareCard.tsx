import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Maximize2, QrCode, X } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

interface QrShareCardProps {
  url: string;
  title: string;
  lang: AppLanguage;
  compact?: boolean;
}

export const QrShareCard: React.FC<QrShareCardProps> = ({
  url,
  title,
  lang,
  compact = false,
}) => {
  const isRtl = lang === 'ar';
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [projectorOpen, setProjectorOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (!url || !qrDataUrl) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setProjectorOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap"
        >
          <QrCode className="w-3.5 h-3.5 text-[#A58032]" />
          <span>{isRtl ? 'رمز QR للصف' : 'Classroom QR'}</span>
        </button>
      ) : (
        <div className="p-4 rounded-xl bg-[#F7F9FC] border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
          <button
            type="button"
            onClick={() => setProjectorOpen(true)}
            className="bg-white p-2 rounded-xl border border-slate-200 shadow-xs shrink-0 hover:border-[#C6A253] transition-colors"
            title={isRtl ? 'تكبير للعرض على اللوح الصفي' : 'Enlarge for classroom board'}
          >
            <img
              src={qrDataUrl}
              alt={isRtl ? 'رمز الاستجابة السريعة للدرس' : 'Lesson QR Code'}
              className="w-28 h-28 object-contain"
            />
          </button>
          <div className="flex-1 min-w-0 space-y-2 text-center sm:text-start">
            <p className="text-xs font-extrabold text-[#0B1F3A]">
              {isRtl ? 'مسح فوري للطلبة عبر رمز QR' : 'Instant Student Scan (QR Code)'}
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {isRtl
                ? 'اعرض الرمز بملء الشاشة على لوح الصف ليمسحه الطلبة بهواتفهم ويدخلوا مباشرة إلى الدرس التفاعلي واللعبة والمسابقة.'
                : 'Project this QR code in fullscreen so students can scan and jump straight into the interactive lesson, game, or competition.'}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProjectorOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>{isRtl ? 'تكبير للعرض الصفي' : 'Project Fullscreen'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Classroom QR Projector Modal */}
      {projectorOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1F3A]/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProjectorOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-7 text-center space-y-5 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setProjectorOpen(false)}
              className="absolute top-4 end-4 p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pt-1">
              <p className="text-xs font-extrabold text-[#A58032]">
                {isRtl ? 'امسح الرمز للدخول إلى الدرس واللعبة التفاعلية' : 'Scan to Join Interactive Lesson & Game'}
              </p>
              <h3 className="text-lg font-black text-[#0B1F3A]">{title}</h3>
            </div>

            <div className="bg-[#F7F9FC] border-2 border-[#C6A253]/50 rounded-2xl p-5 inline-flex items-center justify-center">
              <img
                src={qrDataUrl}
                alt="QR Code"
                className="w-64 h-64 object-contain"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <code className="text-[11px] text-slate-600 truncate" dir="ltr">
                {url}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="px-3 py-1 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold shrink-0 whitespace-nowrap"
              >
                {copied ? (isRtl ? 'تم النسخ ✓' : 'Copied ✓') : isRtl ? 'نسخ' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
