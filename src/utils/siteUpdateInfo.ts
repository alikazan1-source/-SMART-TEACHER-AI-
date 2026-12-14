import type { AppLanguage } from '../types/lesson';

declare const __APP_LAST_UPDATED__: string | undefined;

export const SITE_LAST_UPDATED_ISO: string =
  typeof __APP_LAST_UPDATED__ === 'string' && __APP_LAST_UPDATED__.trim().length > 0
    ? __APP_LAST_UPDATED__
    : new Date().toISOString();

export interface SiteUpdateNote {
  id: string;
  ar: string;
  en: string;
}

export const LATEST_SITE_UPDATES: SiteUpdateNote[] = [
  {
    id: 'inapp-messaging-darkmode-backup',
    ar: 'توحيد الوضع الليلي في شاشات المنصة، وتحسين الرسائل الفورية داخل التطبيق مع تصفية غير المقروء، وإضافة النسخ الاحتياطي الكامل لمكتبة الدروس.',
    en: 'Unified dark mode across workspace views, upgraded real-time in-app messaging with unread filtering, and added full library backup & restore.',
  },
  {
    id: 'print-studio-qr-watermark',
    ar: 'إضافة وضع الطباعة الرسمي بترويسة وتذييل المدرسة، والعلامة المائية لملفات PDF، وتصدير رمز QR السريع للطلاب، وشريط التحكم بحجم خط القراءة.',
    en: 'Added school-branded Print Studio, custom PDF watermarks, instant student QR export modal, and an interactive reading font-size slider.',
  },
  {
    id: 'slide-media-and-arabic-audio',
    ar: 'تزويد العروض التقديمية بصور وأيقونات متنوّعة ملائمة لموضوع الدرس، وتطوير التلخيص الصوتي العربي لخطة الدرس بدقة أعلى.',
    en: 'Enriched presentations with topic-matched external icons and imagery, plus improved native Arabic lesson audio briefings.',
  },
];

export function formatSiteLastUpdated(lang: AppLanguage): string {
  const date = new Date(SITE_LAST_UPDATED_ISO);
  if (Number.isNaN(date.getTime())) {
    return SITE_LAST_UPDATED_ISO;
  }

  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LB' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString(lang === 'ar' ? 'ar' : 'en-US');
  }
}
