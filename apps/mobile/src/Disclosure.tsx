import { useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from './native';
import { Icon, Language, Txt, colors, styles } from './ui';

// Sections that remember being opened or closed while the app runs, so
// leaving a page and coming back shows them as the member left them.
const remembered = new Map<string, boolean>();
/** Forget a remembered choice, so the section starts from its default again. */
export function forgetDisclosure(key: string) { remembered.delete(key); }

export function Disclosure({
  title,
  subtitle,
  children,
  initial = false,
  testID,
  openSignal,
  remember,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  initial?: boolean;
  testID?: string;
  primary?: boolean;
  /** Changing this value opens the section (it never closes it). */
  openSignal?: number;
  /** A key that keeps the open/closed choice when the page is left and reopened. */
  remember?: string;
}) {
  const ar = useContext(Language) === 'ar';
  const [open, setOpenState] = useState(() => (remember ? remembered.get(remember) : undefined) ?? initial);
  const setOpen = (next: boolean | ((value: boolean) => boolean)) => setOpenState(value => {
    const resolved = typeof next === 'function' ? next(value) : next;
    if (remember) remembered.set(remember, resolved);
    return resolved;
  });
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  return (
    <View
      testID={testID}
      style={[styles.card, { padding: 0, marginBottom: 0, overflow: 'hidden' }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={{
          // Every section header is a teal button, so all of them look the same.
          backgroundColor: colors.teal,
          minHeight: 54,
          paddingHorizontal: 15,
          paddingVertical: 12,
          flexDirection: ar ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt
            heading
            style={{ fontSize: 16, lineHeight: 24, fontWeight: '700', color: '#FFF' }}
          >
            {title}
          </Txt>
          {subtitle ? (
            <Txt style={{ fontSize: 12, color: '#FFF' }}>{subtitle}</Txt>
          ) : null}
        </View>
        <Txt style={{ fontSize: 20, color: '#FFF' }}>
          {open ? '−' : '+'}
        </Txt>
      </Pressable>
      {open ? (
        <View style={{ padding: 15, paddingTop: 0, gap: 10 }}>{children}</View>
      ) : null}
    </View>
  );
}
