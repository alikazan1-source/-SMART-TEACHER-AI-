import React from 'react';

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_SCRIPT_RE = /[A-Za-z]/;

/**
 * Returns true if the given string contains any Arabic script characters.
 */
export function containsArabicScript(text: string): boolean {
  return ARABIC_SCRIPT_RE.test(text);
}

/**
 * Resolves the natural reading/writing direction for a chat message, paragraph, or input field.
 * Always returns 'rtl' when Arabic characters are present so Arabic text flows cleanly
 * from right to left even when mixed with numbers, punctuation, English terms, or an LTR UI.
 */
export function resolveChatTextDir(text: string, defaultRtl = true): 'rtl' | 'ltr' {
  const sample = (text || '').trim();
  if (!sample) return defaultRtl ? 'rtl' : 'ltr';
  if (ARABIC_SCRIPT_RE.test(sample)) return 'rtl';
  if (LATIN_SCRIPT_RE.test(sample)) return 'ltr';
  return defaultRtl ? 'rtl' : 'ltr';
}

/**
 * Safely renders simple inline bold (**text**) without raw HTML injection.
 */
function renderInlineSegments(line: string): React.ReactNode {
  if (!line.includes('**')) return line;
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-extrabold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface BidiChatTextProps {
  text: string;
  defaultRtl?: boolean;
  className?: string;
}

/**
 * Renders chat and message text with strict per-paragraph bidirectional (RTL/LTR) handling.
 * Guarantees Arabic paragraphs, bullet points, numbered lists, and mixed Arabic/English text
 * display right-to-left with properly anchored Arabic punctuation and comfortable line spacing.
 */
export const BidiChatText: React.FC<BidiChatTextProps> = ({
  text,
  defaultRtl = true,
  className = '',
}) => {
  const blockDir = resolveChatTextDir(text, defaultRtl);
  const rawLines = (text || '').split(/\r?\n/);

  return (
    <div
      dir={blockDir}
      className={`space-y-1.5 break-words ${
        blockDir === 'rtl'
          ? 'text-right chat-arabic-rtl'
          : 'text-left'
      } ${className}`}
    >
      {rawLines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1.5" aria-hidden="true" />;
        }

        const lineDir = resolveChatTextDir(trimmed, blockDir === 'rtl');
        const alignClass = lineDir === 'rtl' ? 'text-right chat-arabic-rtl' : 'text-left';

        // Match bullet list items (- , * , • )
        const bulletMatch = trimmed.match(/^([•*\-–—])\s+(.+)$/);
        if (bulletMatch) {
          const itemText = bulletMatch[2];
          return (
            <div
              key={idx}
              dir={lineDir}
              className={`flex items-start gap-2 leading-[1.85] ${alignClass}`}
            >
              <span aria-hidden="true" className="shrink-0 opacity-75 select-none">
                •
              </span>
              <span className="flex-1 min-w-0">{renderInlineSegments(itemText)}</span>
            </div>
          );
        }

        // Match numbered list items (1. , 1) , ١. )
        const numMatch = trimmed.match(/^([\d٠-٩]+[.)\-])\s+(.+)$/);
        if (numMatch) {
          const marker = numMatch[1];
          const itemText = numMatch[2];
          return (
            <div
              key={idx}
              dir={lineDir}
              className={`flex items-start gap-2 leading-[1.85] ${alignClass}`}
            >
              <span className="shrink-0 font-bold tabular-nums opacity-85 select-none">
                {marker}
              </span>
              <span className="flex-1 min-w-0">{renderInlineSegments(itemText)}</span>
            </div>
          );
        }

        // Match markdown heading prefixes (### Title)
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p
              key={idx}
              dir={lineDir}
              className={`font-extrabold leading-relaxed pt-0.5 ${alignClass}`}
            >
              {renderInlineSegments(headingMatch[1])}
            </p>
          );
        }

        return (
          <p
            key={idx}
            dir={lineDir}
            className={`leading-[1.85] ${alignClass}`}
          >
            {renderInlineSegments(rawLine)}
          </p>
        );
      })}
    </div>
  );
};
