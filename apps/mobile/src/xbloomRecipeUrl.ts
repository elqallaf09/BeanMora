/** Recognize published xBloom shares without rewriting their encoded identifiers. */
export function isXBloomRecipeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://share-h5.xbloom.com' || url.username || url.password) return false;
    return (url.pathname === '/' && !!url.searchParams.get('id')) ||
      (url.pathname === '/recipe' && !!url.searchParams.get('recipeId'));
  } catch {
    return false;
  }
}

/** Read the same public recipe IDs used by the global sharing page's Open the app button. */
export async function resolveXBloomRecipe(url: string, request: typeof fetch = fetch): Promise<{ tableId: string; creatorId: string } | null> {
  if (!isXBloomRecipeUrl(url)) return null;
  const share = new URL(url);
  const id = share.searchParams.get('id');
  if (share.pathname !== '/' || !id || !/^[A-Za-z0-9+/=_-]{8,128}$/.test(id)) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await request('https://client-api.xbloom.com/RecipeDetail.html', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Referer: 'https://share-h5.xbloom.com/' },
      body: JSON.stringify({ tableIdOfRSA: id, interfaceVersion: 19700101, skey: 'testskey' }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (data?.result !== 'success') return null;
    const tableId = publishedId(data.recipeVo?.tableId);
    const creatorId = publishedId(data.recipeVo?.creatorId);
    return tableId && creatorId ? { tableId, creatorId } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function publishedId(value: unknown): string | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
  return typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value)) ? value : null;
}
