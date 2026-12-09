import { requireOptionalNativeModule } from 'expo';
import { Alert, Linking, Platform, Share } from './native';
import { useLabels } from './ui';
import { isXBloomRecipeUrl, resolveXBloomRecipe } from './xbloomRecipeUrl';

type RecipeLinks = {
  openRecipe(url: string): Promise<'opened' | 'paste' | 'unavailable'>;
  openPublishedRecipe?(tableId: string, creatorId: string): Promise<boolean>;
  copyAndOpen(url: string): Promise<void>;
};

export function useOpenRecipeLink() {
  const L = useLabels();
  return async (url: string): Promise<void> => {
    if (Platform.OS !== 'android' || !isXBloomRecipeUrl(url)) {
      await Linking.openURL(url);
      return;
    }
    const links = requireOptionalNativeModule<RecipeLinks>('BeanMoraRecipeLinks');
    const result = links ? await links.openRecipe(url) : 'unavailable';
    if (result === 'opened') return;
    if (result === 'paste' && links?.openPublishedRecipe) {
      const recipe = await resolveXBloomRecipe(url);
      if (recipe && await links.openPublishedRecipe(recipe.tableId, recipe.creatorId).catch(() => false)) return;
    }

    const showError = () => Alert.alert(L('تعذّر فتح رابط الوصفة.', 'Could not open the recipe link.'));
    const canPaste = result === 'paste' && links !== null;
    Alert.alert(
      L('رابط وصفة xBloom', 'xBloom recipe link'),
      canPaste
        ? L('اختر «نسخ الرابط وفتح xBloom»، ثم الصق الرابط في Recipe I/O واضغط فتح.', 'Choose Copy link and open xBloom, then paste the link in Recipe I/O and tap Open.')
        : L('تعذّر فتح هذه الوصفة مباشرة في تطبيق xBloom. يمكنك مشاركة رابطها أو فتحه في المتصفح.', 'This recipe could not open directly in xBloom. Share its link or open it in your browser.'),
      [
        { text: L('إلغاء', 'Cancel'), style: 'cancel' },
        { text: L('فتح في المتصفح', 'Open in browser'), onPress: () => { void Linking.openURL(url).catch(showError); } },
        canPaste
          ? { text: L('نسخ الرابط وفتح xBloom', 'Copy link and open xBloom'), onPress: () => { void links.copyAndOpen(url).catch(showError); } }
          : { text: L('مشاركة الرابط', 'Share link'), onPress: () => { void Share.share({ message: url }).catch(showError); } },
      ],
      { cancelable: true },
    );
  };
}
