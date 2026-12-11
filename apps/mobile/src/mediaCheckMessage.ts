import { MediaCheckError } from './core/community-social';

/** What to tell the member when the coffee check refused or could not run. */
export function mediaCheckMessage(error: unknown, ar: boolean, L: (a: string, e: string) => string): string | null {
  if (!(error instanceof MediaCheckError)) return null;
  const T = (a: string, e: string) => (ar ? a : L(a, e));
  if (error.code === 'MEDIA_CHECK_UNAVAILABLE') return T('تعذّر فحص الصورة أو الفيديو الآن. حاول مرة أخرى بعد قليل.', 'Could not check the photo or video right now. Try again shortly.');
  const reason = ar ? error.reasonAr : error.reasonEn || error.reasonAr;
  return T('BeanMora للقهوة فقط: ننشر صور وفيديوهات القهوة والبن والمكاين والمعدات والكافيهات وطاولات القهوة.', 'BeanMora is for coffee only: photos and videos of coffee, beans, machines, equipment, cafés and coffee tables.')
    + (reason ? ' ' + reason : '');
}
