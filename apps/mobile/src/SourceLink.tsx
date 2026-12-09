import { useLabels } from './ui';
import { useContext, useState } from 'react';
import { View } from './native';
import { useOpenRecipeLink } from './useOpenRecipeLink';
import { safeUrl } from './guards';
import { resolveContentMedia } from './core/content-media';
import { supabase, catalogScope } from './client';
import { Action, Language, Txt, styles } from './ui';

export function SourceLink({
  title,
  url,
  compact = false,
  variant = 'secondary',
}: {
  title: string;
  url: string;
  compact?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const i18nUi = useLabels();
  const openLink = useOpenRecipeLink();
  const ar = useContext(Language) === 'ar';
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Action
        compact={compact}
        variant={variant}
        title={title}
        onPress={() => {
          void (async () => {
            setFailed(false);
            const target = safeUrl(
              supabase
                ? await resolveContentMedia(supabase, url, catalogScope)
                : url,
            );
            if (!target) {
              setFailed(true);
              return;
            }
            await openLink(target);
          })().catch(() => setFailed(true));
        }}
      />
      {failed ? (
        <Txt style={styles.error}>
          {ar
            ? 'تعذّر فتح الرابط. حاول مرة أخرى.'
            : i18nUi('تعذّر فتح الرابط. حاول مرة أخرى.', 'Could not open the link. Try again.')}
        </Txt>
      ) : null}
    </View>
  );
}
