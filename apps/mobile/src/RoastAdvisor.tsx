import { useContext, useMemo, useState, type ReactNode } from 'react';
import { View } from './native';
import { Action, Field, Icon, Language, Txt, colors, styles, useLabels } from './ui';
import type { GreenCoffee } from './roastLab';
import {
  densityFromAltitude, deviceFromModel, moistureFromPercent, processFromText, roastPlan,
  type Density, type DeviceKind, type Goal, type Level, type Moisture, type Process, type RoastAnswers, type T2,
} from './roastAdvice';

type Gear = { id: string; custom_name: string | null; model: { name: string } | null };
type Step = 'device' | 'kind' | 'bean' | 'process' | 'density' | 'moisture' | 'goal' | 'level' | 'batch' | 'plan';
type State = Partial<RoastAnswers> & { machine?: string; green?: string; batchText?: string };

/** A few questions, then a starting roast plan for that roaster and coffee. */
export function RoastAdvisor({ green, gear, catalog, start }: {
  green: GreenCoffee[]; gear: Gear[]; catalog: { name: string; originalName?: string }[];
  start?: (preset: { target: Level; machine?: string; green?: string; notes: string; input?: string }) => void;
}) {
  const i18nUi = useLabels();
  const ar = useContext(Language) === 'ar';
  const T = (a: string, e: string) => (ar ? a : i18nUi(a, e));
  const t = (pair: T2) => T(pair[0], pair[1]);
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<State>({});
  const [history, setHistory] = useState<Step[]>(['device']);
  const step = history[history.length - 1];
  const go = (patch: State, next: Step) => { setAnswers(a => ({ ...a, ...patch })); setHistory(h => [...h, next]); };
  const back = () => setHistory(h => (h.length > 1 ? h.slice(0, -1) : h));
  const reset = () => { setAnswers({}); setHistory(['device']); };
  const afterBean = (a: State): Step => (!a.process ? 'process' : !a.density ? 'density' : !a.moisture ? 'moisture' : 'goal');
  const plan = useMemo(() => (step === 'plan' ? roastPlan({
    device: answers.device ?? 'drum', model: answers.model, batch: Number(answers.batchText) || null,
    process: answers.process ?? 'unknown', density: answers.density ?? 'unknown', moisture: answers.moisture ?? 'unknown',
    goal: answers.goal ?? 'filter', level: answers.level ?? 'light',
  }) : null), [step, answers]);

  if (!open) return <View testID="roast-advisor" style={[styles.card, { gap: 10, padding: 16, flexDirection: 'row', alignItems: 'center' }]}>
    <Icon name="bean" color={colors.teal} size={28} />
    <View style={{ flex: 1, gap: 4 }}>
      <Txt heading style={{ fontSize: 17, fontWeight: '800', color: colors.ink }}>{T('اقترح لي طريقة التحميص', 'Suggest how to roast')}</Txt>
      <Txt style={styles.muted}>{T('أسئلة قصيرة عن جهازك والبن، ثم خطة أول حمصة.', 'A few questions about your roaster and coffee, then a first-roast plan.')}</Txt>
    </View>
    <Action compact selected title={T('ابدأ', 'Start')} onPress={() => setOpen(true)} />
  </View>;

  const chips = (items: { id: string; label: string; pick: () => void; on?: boolean }[]) =>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{items.map(i => <Action key={i.id} compact selected={i.on} title={i.label} onPress={i.pick} />)}</View>;
  const question = (title: string, hint: string | null, body: ReactNode) => <View style={{ gap: 10 }}>
    <Txt heading style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>{title}</Txt>
    {hint ? <Txt style={styles.muted}>{hint}</Txt> : null}
    {body}
  </View>;
  const unknown = T('لا أعرف', 'Not sure');
  // Shown in the reader's language; recognised by the maker's original name.
  const models = [...gear.map(g => ({ id: 'mine-' + g.id, name: g.custom_name || g.model?.name || '', original: g.model?.name || g.custom_name || '', machine: g.id as string | undefined })),
    ...catalog.map(m => ({ id: 'cat-' + m.name, name: m.name, original: m.originalName || m.name, machine: undefined as string | undefined }))]
    .filter((m, i, all) => m.name && all.findIndex(x => x.name === m.name) === i);
  const kinds: { id: DeviceKind; label: T2 }[] = [
    { id: 'air', label: ['هواء ساخن (Fluid bed)', 'Hot air (fluid bed)'] },
    { id: 'drum', label: ['أسطوانة (Drum)', 'Drum'] },
    { id: 'glass', label: ['حجرة زجاجية دوّارة', 'Rotating glass chamber'] },
    { id: 'pan', label: ['مقلاة أو فرن', 'Pan or oven'] },
  ];
  const levelLabels: Record<Level, T2> = { light: ['فاتح', 'Light'], medium: ['متوسط', 'Medium'], dark: ['غامق', 'Dark'] };

  let body: ReactNode = null;
  if (step === 'device') body = question(T('ما جهاز التحميص؟', 'Which roaster?'), T('أجهزتك أولًا، ثم أشهر الأجهزة.', 'Your roasters first, then popular models.'), chips([
    ...models.map(m => ({ id: m.id, label: m.name, pick: () => { const kind = deviceFromModel(m.original) ?? deviceFromModel(m.name); go({ model: m.original, machine: m.machine, device: kind ?? undefined }, kind ? 'bean' : 'kind'); } })),
    { id: 'other', label: T('جهاز آخر', 'Another roaster'), pick: () => go({ model: undefined, machine: undefined }, 'kind') },
    { id: 'pan', label: T('مقلاة أو فرن', 'Pan or oven'), pick: () => go({ model: undefined, machine: undefined, device: 'pan' }, 'bean') },
  ]));
  if (step === 'kind') body = question(T('كيف يحمّص جهازك؟', 'How does it roast?'), null,
    chips(kinds.map(k => ({ id: k.id, label: t(k.label), pick: () => go({ device: k.id }, 'bean') }))));
  if (step === 'bean') body = question(T('أي بن أخضر؟', 'Which green coffee?'), green.length ? T('نأخذ المعالجة والارتفاع والرطوبة من بياناته إن كانت مسجلة.', 'We take process, altitude and moisture from its record when saved.') : null, chips([
    ...green.map(g => ({ id: g.id, label: g.name, pick: () => {
      const patch: State = { green: g.id, process: processFromText(g.process), density: densityFromAltitude(g.altitude_meters), moisture: moistureFromPercent(g.moisture_pct) };
      for (const k of ['process', 'density', 'moisture'] as const) if (patch[k] === 'unknown') delete patch[k];
      go(patch, afterBean({ ...answers, process: undefined, density: undefined, moisture: undefined, ...patch }));
    } })),
    { id: 'self', label: T('سأجيب بنفسي', 'I’ll answer myself'), pick: () => go({ green: undefined, process: undefined, density: undefined, moisture: undefined }, 'process') },
  ]));
  const nextAfter = (patch: State) => go(patch, afterBean({ ...answers, ...patch }));
  if (step === 'process') body = question(T('ما المعالجة؟', 'Which process?'), null, chips(([
    ['washed', ['مغسولة', 'Washed']], ['natural', ['طبيعية (مجففة)', 'Natural']], ['honey', ['عسلية', 'Honey']], ['unknown', [unknown, unknown]],
  ] as [Process, T2][]).map(([id, l]) => ({ id, label: t(l), pick: () => nextAfter({ process: id }) }))));
  if (step === 'density') body = question(T('ارتفاع المزرعة؟', 'Farm altitude?'), T('الأعلى عادة أكثف ويتحمل حرارة أكثر.', 'Higher-grown coffee is usually denser and takes more heat.'), chips(([
    ['high', ['عالٍ (1600 م فأكثر)', 'High (1600 m+)']], ['medium', ['متوسط (1200–1600 م)', 'Medium (1200–1600 m)']], ['low', ['منخفض (أقل من 1200 م)', 'Low (under 1200 m)']], ['unknown', [unknown, unknown]],
  ] as [Density, T2][]).map(([id, l]) => ({ id, label: t(l), pick: () => nextAfter({ density: id }) }))));
  if (step === 'moisture') body = question(T('رطوبة البن الأخضر؟', 'Green coffee moisture?'), null, chips(([
    ['high', ['أعلى من 12%', 'Above 12%']], ['normal', ['10–12%', '10–12%']], ['low', ['أقل من 10% أو بن قديم', 'Under 10% or old crop']], ['unknown', [unknown, unknown]],
  ] as [Moisture, T2][]).map(([id, l]) => ({ id, label: t(l), pick: () => nextAfter({ moisture: id }) }))));
  if (step === 'goal') body = question(T('لأي تحضير؟', 'Brewing for?'), null, chips(([
    ['filter', ['فلتر', 'Filter']], ['espresso', ['إسبريسو', 'Espresso']], ['both', ['الاثنين', 'Both']],
  ] as [Goal, T2][]).map(([id, l]) => ({ id, label: t(l), pick: () => go({ goal: id }, 'level') }))));
  if (step === 'level') body = question(T('أي درجة تحميص تريد؟', 'Which roast level?'), null, chips(
    (['light', 'medium', 'dark'] as Level[]).map(id => ({ id, label: t(levelLabels[id]), pick: () => go({ level: id }, 'batch') }))));
  if (step === 'batch') body = question(T('كم وزن الدفعة؟', 'Batch weight?'), T('اختياري، بالغرام.', 'Optional, in grams.'), <View style={{ gap: 10 }}>
    <Field label={T('وزن البن الأخضر (غ)', 'Green weight (g)')} value={answers.batchText ?? ''} keyboardType="number-pad" inputMode="numeric"
      onChangeText={v => setAnswers(a => ({ ...a, batchText: v.replace(/[^0-9]/g, '').slice(0, 5) }))} />
    <Action selected title={T('اعرض الخطة', 'Show the plan')} onPress={() => setHistory(h => [...h, 'plan'])} />
  </View>);
  if (step === 'plan' && plan) {
    const range = (r: [number, number], unit: string) => `${r[0]}–${r[1]}${unit}`;
    body = <View testID="roast-plan" style={{ gap: 12 }}>
      <Txt heading style={{ fontSize: 19, fontWeight: '800', color: colors.ink }}>{t(plan.title)}</Txt>
      {answers.model ? <Txt style={styles.muted}>{answers.model}</Txt> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([[T('الوقت الكلي', 'Total time'), range(plan.total, T(' د', ' min'))], [T('التجفيف', 'Drying'), range(plan.drying, '%')], [T('التطوير', 'Development'), range(plan.development, '%')]] as const).map(([k, v]) =>
          <View key={k} style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: colors.chip, gap: 2 }}>
            <Txt style={{ fontSize: 12, color: colors.muted }}>{k}</Txt>
            <Txt style={{ fontWeight: '800', color: colors.ink }}>{v}</Txt>
          </View>)}
      </View>
      <Txt style={{ fontSize: 12, color: colors.muted }}>{T('نطاقات بداية للتجربة وليست أرقامًا ثابتة؛ التجفيف والتطوير نسبة من الوقت الكلي.', 'Starting ranges to try, not fixed numbers; drying and development are shares of total time.')}</Txt>
      <Txt style={{ fontWeight: '800', color: colors.ink }}>{T('الخطوات', 'Steps')}</Txt>
      {plan.steps.map((s, i) => <View key={i} style={{ flexDirection: 'row', gap: 8 }}><Txt style={{ fontWeight: '800', color: colors.teal }}>{i + 1}</Txt><Txt style={{ flex: 1 }}>{t(s)}</Txt></View>)}
      {plan.adjustments.length ? <><Txt style={{ fontWeight: '800', color: colors.ink }}>{T('حسب البن', 'For this coffee')}</Txt>
        {plan.adjustments.map((s, i) => <Txt key={i}>• {t(s)}</Txt>)}</> : null}
      <Txt style={{ fontWeight: '800', color: colors.ink }}>{T('راقب وسجّل', 'Watch and log')}</Txt>
      {plan.watch.map((s, i) => <Txt key={i}>• {t(s)}</Txt>)}
      {start ? <Action selected title={T('ابدأ حمصة بهذه الخطة', 'Start a roast with this plan')} onPress={() => start({
        target: answers.level ?? 'light', machine: answers.machine, green: answers.green, input: answers.batchText || undefined,
        notes: [t(plan.title), ...plan.steps.map(t)].join('\n'),
      })} /> : null}
      <Action compact title={T('أعد الأسئلة', 'Start over')} onPress={reset} />
    </View>;
  }
  return <View testID="roast-advisor" style={[styles.card, { gap: 14, padding: 16 }]}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Txt style={{ flex: 1, fontSize: 12, color: colors.muted }}>{step === 'plan' ? T('خطة مقترحة', 'Suggested plan') : T('مساعد التحميص', 'Roast helper')}</Txt>
      {history.length > 1 ? <Action compact title={T('رجوع', 'Back')} onPress={back} /> : null}
      <Action compact title={T('إغلاق', 'Close')} onPress={() => { setOpen(false); reset(); }} />
    </View>
    {body}
  </View>;
}
