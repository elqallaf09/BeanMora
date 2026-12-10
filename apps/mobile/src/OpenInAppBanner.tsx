import { useContext, useState } from 'react';
import { Linking, Platform, View } from './native';
import { Action, Icon, IconButton, Language, Txt, colors, useLabels } from './ui';
import { parseShareLink } from './shareLinks';

/** On a phone's browser, a shared BeanMora link shows a bar that opens the
 * same page in the installed app. iPhone only hands a link to the app on its
 * own in some places (not when the page is already open in the browser), so
 * this gives a reliable way across. */
export function OpenInAppBanner() {
  const L = useLabels();
  const ar = useContext(Language) === 'ar';
  const [target] = useState(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined') return null;
    if (!/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) return null;
    const shared = parseShareLink(window.location.href);
    return shared ? `beanmora://${shared.kind}/${shared.id}` : null;
  });
  const [hidden, setHidden] = useState(false);
  if (!target || hidden) return null;
  return <View testID="open-in-app" style={{ flexDirection: ar ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.teal }}>
    <Icon name="bean" size={22} color="#FFFFFFFF" />
    <Txt style={{ flex: 1, color: '#FFFFFFFF', fontWeight: '700' }}>{ar ? 'افتح هذه الصفحة في تطبيق BeanMora' : L('افتح هذه الصفحة في تطبيق BeanMora', 'Open this page in the BeanMora app')}</Txt>
    <Action compact selected title={ar ? 'افتح' : L('افتح', 'Open')} onPress={() => void Linking.openURL(target)} />
    <IconButton name="close" size={18} color="#FFFFFFFF" label={ar ? 'إخفاء' : L('إخفاء', 'Hide')} onPress={() => setHidden(true)} />
  </View>;
}
