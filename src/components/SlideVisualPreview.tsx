import React from 'react';
import type { DesignConfig, PresentationSlide, SlideChartData } from '../types/lesson';
import {
  buildContextualIllustrationSvg,
  normalizeSlideChartData,
  sanitizeIllustrationSvg,
} from '../services/slideVisualGenerator';
import { renderLibraryIconSvg, renderLibraryIllustrationSvg } from '../data/slideVisualLibrary';

interface SlideChartPreviewProps {
  chart: SlideChartData;
  design: DesignConfig;
  compact?: boolean;
  isRtl?: boolean;
}

const CHART_PALETTE_EXTRA = ['#0F766E', '#2563EB', '#D97706', '#475569'];

export const SlideChartPreview: React.FC<SlideChartPreviewProps> = ({
  chart,
  design,
  compact = false,
  isRtl = true,
}) => {
  const valid = normalizeSlideChartData(chart);
  if (!valid) return null;

  const colors = [design.primaryColor || '#0B1F3A', design.accentColor || '#C6A253', ...CHART_PALETTE_EXTRA];
  const maxVal = Math.max(...valid.values, 1);
  const totalVal = valid.values.reduce((acc, v) => acc + v, 0) || 1;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`w-full h-full bg-white rounded-lg border border-slate-200 flex flex-col justify-between overflow-hidden ${
        compact ? 'p-2' : 'p-3.5'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 mb-1">
        <p
          className={`font-bold truncate ${compact ? 'text-[10px]' : 'text-xs'}`}
          style={{ color: design.primaryColor }}
        >
          {valid.title}
        </p>
        {valid.unit && (
          <span className="text-[9px] font-semibold text-slate-400 shrink-0">{valid.unit}</span>
        )}
      </div>

      {/* Bar Chart */}
      {valid.type === 'bar' && (
        <div className="flex-1 flex flex-col justify-end min-h-0">
          <svg viewBox="0 0 320 155" className="w-full h-full max-h-44">
            {[0.25, 0.5, 0.75, 1].map((g) => {
              const y = 122 - g * 95;
              return (
                <line key={g} x1="16" y1={y} x2="304" y2={y} stroke="#E2E8F0" strokeWidth="1" />
              );
            })}
            <line x1="16" y1="122" x2="304" y2="122" stroke="#94A3B8" strokeWidth="1.2" />
            {valid.values.map((val, idx) => {
              const slotW = 288 / valid.values.length;
              const barW = Math.min(40, slotW * 0.58);
              const x = 16 + idx * slotW + (slotW - barW) / 2;
              const barH = Math.max(6, (val / maxVal) * 92);
              const y = 122 - barH;
              const fill = colors[idx % colors.length];
              return (
                <g key={idx}>
                  <rect x={x} y={y} width={barW} height={barH} rx="5" fill={fill} />
                  <text
                    x={x + barW / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#1E293B"
                  >
                    {val}
                  </text>
                  <text
                    x={x + barW / 2}
                    y="140"
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="600"
                    fill="#475569"
                  >
                    {valid.labels[idx].slice(0, 12)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Line Chart */}
      {valid.type === 'line' && (
        <div className="flex-1 flex flex-col justify-end min-h-0">
          <svg viewBox="0 0 320 155" className="w-full h-full max-h-44">
            {[0.25, 0.5, 0.75, 1].map((g) => {
              const y = 122 - g * 92;
              return (
                <line key={g} x1="22" y1={y} x2="298" y2={y} stroke="#E2E8F0" strokeWidth="1" />
              );
            })}
            <line x1="22" y1="122" x2="298" y2="122" stroke="#94A3B8" strokeWidth="1.2" />
            {(() => {
              const pts = valid.values.map((val, idx) => {
                const x =
                  valid.values.length === 1
                    ? 160
                    : 36 + (idx * 248) / (valid.values.length - 1);
                const y = 122 - (val / maxVal) * 90;
                return { x, y, val, label: valid.labels[idx] };
              });
              const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
              const areaD = `${pathD} L ${pts[pts.length - 1].x} 122 L ${pts[0].x} 122 Z`;
              return (
                <>
                  <path d={areaD} fill={design.accentColor || '#C6A253'} opacity="0.16" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={design.primaryColor || '#0B1F3A'}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((p, idx) => (
                    <g key={idx}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r="4.5"
                        fill={design.accentColor || '#C6A253'}
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                      />
                      <text
                        x={p.x}
                        y={p.y - 8}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill="#0F172A"
                      >
                        {p.val}
                      </text>
                      <text
                        x={p.x}
                        y="140"
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="600"
                        fill="#475569"
                      >
                        {p.label.slice(0, 11)}
                      </text>
                    </g>
                  ))}
                </>
              );
            })()}
          </svg>
        </div>
      )}

      {/* Pie & Doughnut Charts */}
      {(valid.type === 'pie' || valid.type === 'doughnut') && (
        <div className="flex-1 flex items-center gap-2 min-h-0">
          <svg viewBox="0 0 130 130" className={compact ? 'w-20 h-20 shrink-0' : 'w-28 h-28 shrink-0'}>
            {(() => {
              let startAngle = -Math.PI / 2;
              const cx = 65;
              const cy = 65;
              const r = 56;
              return valid.values.map((val, idx) => {
                const sliceAngle = (val / totalVal) * Math.PI * 2;
                const endAngle = startAngle + sliceAngle;
                const x1 = cx + r * Math.cos(startAngle);
                const y1 = cy + r * Math.sin(startAngle);
                const x2 = cx + r * Math.cos(endAngle);
                const y2 = cy + r * Math.sin(endAngle);
                const largeArc = sliceAngle > Math.PI ? 1 : 0;
                const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                startAngle = endAngle;
                return (
                  <path
                    key={idx}
                    d={d}
                    fill={colors[idx % colors.length]}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                );
              });
            })()}
            {valid.type === 'doughnut' && <circle cx="65" cy="65" r="28" fill="#FFFFFF" />}
          </svg>
          <div className="flex-1 space-y-1 min-w-0 overflow-hidden">
            {valid.labels.map((lbl, idx) => {
              const pct = Math.round((valid.values[idx] / totalVal) * 100);
              return (
                <div key={idx} className="flex items-center justify-between gap-1 text-[9.5px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    <span className="truncate text-slate-700 font-medium">{lbl}</span>
                  </div>
                  <span className="font-mono-num font-bold text-slate-800 shrink-0">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface SlideIllustrationPreviewProps {
  slide: PresentationSlide;
  subject: string;
  design: DesignConfig;
  className?: string;
}

/**
 * Safely displays either a teacher-uploaded image (imageDataUrl), an external title-matched
 * photo (imageUrl) with automatic fallback, a selected theme-adaptive illustration from the
 * curated SVG Library (visualAssetId), an AI-crafted SVG (illustrationSvg), or contextual artwork.
 */
export const SlideIllustrationPreview: React.FC<SlideIllustrationPreviewProps> = ({
  slide,
  subject,
  design,
  className = '',
}) => {
  const [externalFailed, setExternalFailed] = React.useState(false);

  React.useEffect(() => {
    setExternalFailed(false);
  }, [slide.imageUrl]);

  if (slide.imageDataUrl && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(slide.imageDataUrl)) {
    return (
      <img
        src={slide.imageDataUrl}
        alt={slide.illustrationCaption || slide.title}
        className={`w-full h-full object-contain rounded-lg ${className}`}
      />
    );
  }

  if (slide.imageUrl && /^https:\/\//i.test(slide.imageUrl) && !externalFailed) {
    return (
      <div className={`relative w-full h-full overflow-hidden rounded-lg bg-slate-100/80 ${className}`}>
        <img
          src={slide.imageUrl}
          alt={slide.illustrationCaption || slide.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setExternalFailed(true)}
          className="w-full h-full object-cover"
        />
        {slide.imageAttribution && (
          <span
            title={slide.imageAttribution}
            className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-slate-900/65 px-1.5 py-0.5 text-[8px] font-medium text-white/90 backdrop-blur-xs pointer-events-none"
          >
            {slide.imageAttribution}
          </span>
        )}
      </div>
    );
  }

  const isAnswer =
    slide.layout === 'answer_feedback' ||
    slide.slideRole === 'answer_feedback' ||
    slide.slideRole === 'closing_answer';

  const librarySvg = slide.visualAssetId
    ? renderLibraryIllustrationSvg(slide.visualAssetId, design, isAnswer)
    : null;

  const cleanSvg =
    sanitizeIllustrationSvg(librarySvg || slide.illustrationSvg) ||
    buildContextualIllustrationSvg(slide, subject, design);

  const svgSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;

  return (
    <img
      src={svgSrc}
      alt={slide.illustrationCaption || slide.title}
      className={`w-full h-full object-contain rounded-lg ${className}`}
    />
  );
};

interface SlideIconBadgePreviewProps {
  iconId?: string;
  customIconSvg?: string;
  design: DesignConfig;
  isAnswer?: boolean;
  sizeClass?: string;
  alt?: string;
}

function prepareExternalIconSvg(rawSvg: string, themeColor: string): string | null {
  const clean = sanitizeIllustrationSvg(rawSvg);
  if (!clean) return null;
  return clean.replace(/currentColor/gi, themeColor);
}

export const SlideIconBadgePreview: React.FC<SlideIconBadgePreviewProps> = ({
  iconId,
  customIconSvg,
  design,
  isAnswer = false,
  sizeClass = 'w-7 h-7',
  alt = 'Slide icon',
}) => {
  const themeColor = isAnswer ? '#0F766E' : design.primaryColor || '#0B1F3A';
  const accentColor = isAnswer ? '#10B981' : design.accentColor || '#C6A253';

  if (customIconSvg) {
    const tinted = prepareExternalIconSvg(customIconSvg, themeColor);
    if (tinted) {
      const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tinted)}`;
      return (
        <span
          className={`${sizeClass} shrink-0 inline-flex items-center justify-center rounded-lg p-1 border shadow-xs`}
          style={{
            backgroundColor: `${accentColor}1A`,
            borderColor: `${accentColor}55`,
          }}
        >
          <img
            src={src}
            alt={alt}
            className="w-full h-full object-contain"
          />
        </span>
      );
    }
  }

  if (!iconId) return null;
  const svg = renderLibraryIconSvg(iconId, design, isAnswer);
  if (!svg) return null;
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return (
    <img
      src={src}
      alt={alt}
      className={`${sizeClass} shrink-0 object-contain rounded-md`}
    />
  );
};
