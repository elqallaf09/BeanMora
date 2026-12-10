// Shared links open BeanMora on the same page: the app when it is installed
// (universal / app links on this host), otherwise the web app at the same path.
export const SHARE_HOST = 'https://beanmora-mobile.expo.app';
export type SharedKind = 'recipe' | 'bean' | 'product' | 'post';
const kinds: SharedKind[] = ['recipe', 'bean', 'product', 'post'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A web link for an item stored in BeanMora; null for local or generated items. */
export function shareUrl(kind: SharedKind, id: string | null | undefined): string | null {
  return id && uuid.test(id) ? `${SHARE_HOST}/${kind}/${id.toLowerCase()}` : null;
}

// On the web the app may run on its own host (a preview or a local build).
const webOrigin = () => typeof window !== 'undefined' && window.location?.origin ? window.location.origin : null;

/** Reads https://…/recipe/<id> on the share host, or beanmora://recipe/<id>. */
export function parseShareLink(url: string): { kind: SharedKind; id: string } | null {
  let path: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'beanmora:') path = '/' + parsed.host + parsed.pathname;
    else if (parsed.origin === SHARE_HOST || /^https:\/\/([a-z0-9-]+\.)?beanmora-mobile\.expo\.app$/.test(parsed.origin) || parsed.origin === webOrigin()) path = parsed.pathname;
    else return null;
  } catch { return null; }
  const [, kind, id, extra] = path.replace(/\/+$/, '').split('/');
  if (extra !== undefined || !kinds.includes(kind as SharedKind) || !id || !uuid.test(id)) return null;
  return { kind: kind as SharedKind, id: id.toLowerCase() };
}
