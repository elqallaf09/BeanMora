import { requireOptionalNativeModule } from 'expo';
import { Alert, Linking, Platform, Share } from './native';
import { useLabels } from './ui';
import { isXBloomRecipeUrl } from './xbloomRecipeUrl';

type RecipeLinks = { openRecipe(url: string): Promise<boolean> };

export function useOpenRecipeLink() {
  const L = useLabels();
  return async (url: string): Promise<void> => {
    if (Platform.OS !== 'android' || !isXBloomRecipeUrl(url)) {
      await Linking.openURL(url);
      return;
    }
    const links = requireOptionalNativeModule<RecipeLinks>('BeanMoraRecipeLinks');
    if (links && await links.openRecipe(url)) return;
    const showError = () => Alert.alert(L('تعذّر فتح رابط الوصفة.', 'Could not open the recipe link.'));
    Alert.alert(
      L('رابط وصفة xBloom', 'xBloom recipe link'),
      L('تعذّر فتح هذه الوصفة مباشرة في تطبيق xBloom. يمكنك مشاركة رابطها أو فتحه في المتصفح.', 'This recipe could not open directly in xBloom. Share its link or open it in your browser.'),
      [
        { text: L('إلغاء', 'Cancel'), style: 'cancel' },
        { text: L('مشاركة الرابط', 'Share link'), onPress: () => { void Share.share({ message: url }).catch(showError); } },
        { text: L('فتح في المتصفح', 'Open in browser'), onPress: () => { void Linking.openURL(url).catch(showError); } },
      ],
      { cancelable: true },
    );
  };
}
