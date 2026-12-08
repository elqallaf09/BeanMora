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
