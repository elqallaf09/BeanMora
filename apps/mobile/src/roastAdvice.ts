/** A starting plan for one roast, built from a few answers. It gives ranges
 * to try and what to control on that kind of roaster, never one "correct"
 * temperature: sensors, batch and machines differ, so the plan is a first
 * batch to taste and adjust from. */
export type T2 = [string, string];
export type DeviceKind = 'air' | 'drum' | 'glass' | 'pan';
export type Process = 'washed' | 'natural' | 'honey' | 'unknown';
export type Density = 'high' | 'medium' | 'low' | 'unknown';
export type Moisture = 'high' | 'normal' | 'low' | 'unknown';
export type Goal = 'filter' | 'espresso' | 'both';
export type Level = 'light' | 'medium' | 'dark';
export type RoastAnswers = { device: DeviceKind; model?: string; batch?: number | null; process: Process; density: Density; moisture: Moisture; goal: Goal; level: Level };
export type RoastPlan = {
  title: T2;
  total: [number, number];
  drying: [number, number];
  development: [number, number];
  steps: T2[];
  adjustments: T2[];
  watch: T2[];
};

type ModelFamily = { match: RegExp; kind: DeviceKind; controls: T2 };
/** What each known home roaster lets you change. */
const families: ModelFamily[] = [
  { match: /aillio|bullet/i, kind: 'drum', controls: ['تتحكم في القدرة (P) والمروحة (F) وسرعة الأسطوانة (D)؛ غيّر واحدًا في كل مرة وسجّل وقته.', 'You control power (P), fan (F) and drum speed (D); change one at a time and log when.'] },
  { match: /behmor/i, kind: 'drum', controls: ['اختر برنامج الوزن المناسب للدفعة، واستخدم أزرار القدرة اليدوية (P1–P5) لتخفيف الحرارة قرب الفرقعة، ثم زر التبريد عند الهدف.', 'Pick the program for your batch weight, use the manual power buttons (P1–P5) to ease heat near first crack, then press cool at your target.'] },
  { match: /fresh ?roast|sr ?\d{3}/i, kind: 'air', controls: ['تتحكم في المروحة والحرارة بالمستويات؛ ابدأ بمروحة عالية حتى تتحرك الحبات جيدًا، ثم أنقصها تدريجيًا مع خفّة البن.', 'You control fan and heat levels; start with a high fan until beans move well, then lower it gradually as the beans lighten.'] },
  { match: /gene ?caf/i, kind: 'glass', controls: ['تضبط درجة الهواء والوقت على الجهاز؛ خفّض درجة الضبط قليلًا بعد بداية الفرقعة إن أردت تطويرًا أهدأ.', 'You set air temperature and time on the unit; lower the setting a little after first crack for gentler development.'] },
  { match: /ikawa|kaffelogic|nucleus|roest/i, kind: 'air', controls: ['يعمل ببروفايلات من التطبيق؛ ابدأ ببروفايل الشركة لدرجتك المطلوبة، ثم عدّل نقطة النهاية أو وقت التطوير قليلًا بين الدفعات.', 'It runs app profiles; start from the maker’s profile for your target level, then adjust the end point or development time slightly between batches.'] },
];
export function deviceFromModel(name: string | null | undefined): DeviceKind | null {
  if (!name) return null;
  return families.find(f => f.match.test(name))?.kind ?? null;
}
export function densityFromAltitude(m: number | null | undefined): Density {
  if (!m) return 'unknown';
  return m >= 1600 ? 'high' : m >= 1200 ? 'medium' : 'low';
}
export function moistureFromPercent(p: number | null | undefined): Moisture {
  if (p == null) return 'unknown';
  return p > 12 ? 'high' : p < 10 ? 'low' : 'normal';
}
export function processFromText(text: string | null | undefined): Process {
  const t = (text ?? '').toLowerCase();
  if (/honey|عسل/.test(t)) return 'honey';
  if (/natural|dry|طبيع|مجفف/.test(t)) return 'natural';
  if (/wash|مغسول|رطب/.test(t)) return 'washed';
  return 'unknown';
}

const totals: Record<DeviceKind, [number, number]> = { air: [6, 9], drum: [9, 13], glass: [13, 18], pan: [12, 18] };
const developments: Record<Level, [number, number]> = { light: [15, 20], medium: [18, 23], dark: [20, 26] };

export function roastPlan(a: RoastAnswers): RoastPlan {
  const family = a.model ? families.find(f => f.match.test(a.model!)) : undefined;
  const total = totals[a.device];
  let development = developments[a.level];
  if (a.goal === 'espresso') development = [development[0] + 2, development[1] + 2];
  const drying: [number, number] = a.moisture === 'high' || a.density === 'high' ? [45, 50] : [40, 45];
  const levelName: Record<Level, T2> = { light: ['فاتحة', 'light'], medium: ['متوسطة', 'medium'], dark: ['غامقة', 'dark'] };
  const goalName: Record<Goal, T2> = { filter: ['للفلتر', 'for filter'], espresso: ['للإسبريسو', 'for espresso'], both: ['للفلتر والإسبريسو', 'for filter and espresso'] };
  const title: T2 = [`حمصة ${levelName[a.level][0]} ${goalName[a.goal][0]}`, `A ${levelName[a.level][1]} roast ${goalName[a.goal][1]}`];

  const steps: T2[] = [];
  const batch = a.batch && a.batch > 0 ? a.batch : null;
  steps.push(batch
    ? [`الدفعة ${batch} غ: تأكد أنها داخل نطاق دليل جهازك، ويفضل أن تبدأ من منتصفه في أول تجربة.`, `Batch ${batch} g: make sure it is within your roaster’s manual range; start near the middle for a first try.`]
    : ['اختر دفعة في منتصف النطاق الذي يذكره دليل جهازك لأول تجربة.', 'Use a batch in the middle of your roaster’s manual range for a first try.']);
  if (a.device === 'air') steps.push(
    ['سخّن الجهاز حسب الدليل، ثم ابدأ بمروحة عالية تكفي لتحريك كل الحبات وحرارة متوسطة إلى عالية.', 'Preheat per the manual, then start with enough fan to move every bean and medium-high heat.'],
    ['مع الاصفرار وخفّة الحبات أنقص المروحة خطوة بخطوة لتبقى الحركة هادئة ومنتظمة.', 'As beans yellow and lighten, lower the fan step by step to keep movement calm and even.'],
    ['قبل الفرقعة الأولى بقليل خفّف الحرارة قليلًا حتى لا يتسارع الارتفاع.', 'Just before first crack, ease the heat a little so the rise does not speed up.'],
    ['بعد بداية الفرقعة اترك وقت التطوير المقترح ثم برّد بالمروحة فورًا.', 'After first crack starts, allow the suggested development, then cool with the fan right away.'],
  );
  if (a.device === 'drum') steps.push(
    ['سخّن الأسطوانة إلى درجة الإدخال التي يقترحها دليل جهازك لهذا الوزن.', 'Preheat the drum to the charge temperature your manual suggests for this weight.'],
    ['أبقِ القدرة عالية في التجفيف حتى الاصفرار، مع هواء منخفض إلى متوسط.', 'Keep power high through drying until yellowing, with low to medium airflow.'],
    ['بعد الاصفرار خفّض القدرة تدريجيًا، وزد الهواء قرب الفرقعة لسحب الدخان والقشور.', 'After yellowing, reduce power gradually and raise airflow near first crack to clear smoke and chaff.'],
    ['بعد بداية الفرقعة خفّف القدرة أكثر حتى تصل وقت التطوير المقترح، ثم أنزل البن وبرّده بسرعة.', 'After first crack starts, lower power further to reach the suggested development, then drop and cool quickly.'],
  );
  if (a.device === 'glass') steps.push(
    ['اضبط درجة الهواء حسب دليل الجهاز لدرجتك، وابدأ بوقت أطول من المتوقع وراقب بنفسك.', 'Set air temperature per the manual for your level, with a longer time than expected, and watch yourself.'],
    ['هذا النوع أبطأ عادة؛ لا تستعجل برفع الحرارة إن تأخرت الفرقعة.', 'This type is usually slower; do not rush by raising heat if first crack is late.'],
    ['بعد بداية الفرقعة خفّض الضبط قليلًا للتطوير، وأوقف عند اللون والرائحة المطلوبين ثم برّد.', 'After first crack starts, lower the setting a little to develop, stop at the color and aroma you want, then cool.'],
  );
  if (a.device === 'pan') steps.push(
    ['استخدم نارًا متوسطة وحرّك البن دون توقف حتى لا يحترق من جهة واحدة.', 'Use medium heat and stir non-stop so beans do not burn on one side.'],
    ['استمع للفرقعة الأولى، ثم خفّف النار وراقب اللون حبة بحبة.', 'Listen for first crack, then lower the heat and watch the color bean by bean.'],
    ['برّد فورًا في مصفاة معدنية مع التقليب في الهواء، وانفخ القشور خارج المنزل.', 'Cool at once in a metal colander while tossing in the air, and blow off chaff outdoors.'],
  );
  if (family) steps.push(family.controls);

  const adjustments: T2[] = [];
  if (a.density === 'high') adjustments.push(['بن مرتفع الكثافة/الارتفاع: يتحمل طاقة أعلى في البداية ويحتاج وقتًا أطول للاسمرار؛ لا تخفّض الحرارة مبكرًا.', 'Dense / high-grown coffee: takes more energy early and browns slower; do not cut heat too soon.']);
  if (a.density === 'low') adjustments.push(['بن منخفض الكثافة: يسخن بسرعة؛ ابدأ بطاقة أهدأ وراقب الأطراف من التفحم.', 'Low-density coffee: heats fast; start gentler and watch the edges for tipping.']);
  if (a.density === 'unknown') adjustments.push(['لا تعرف الارتفاع أو الكثافة؟ ابدأ بطاقة متوسطة وسجّل متى وصلت للاصفرار والفرقعة لتعدّل الدفعة التالية.', 'Unknown altitude or density? Start with medium energy and log when you reach yellowing and first crack to adjust next time.']);
  if (a.process === 'natural' || a.process === 'honey') adjustments.push(['المعالجة الطبيعية والعسلية تسمرّ أسرع وتدخّن أكثر؛ خفّف الحرارة قبل الفرقعة حتى لا تنفلت الحمصة.', 'Natural and honey coffees brown faster and smoke more; ease heat before first crack so the roast does not run away.']);
  if (a.process === 'washed') adjustments.push(['المغسول يتحمل طاقة أعلى عادة، ويظهر حموضته وصفاءه في الدرجات الفاتحة.', 'Washed coffee usually tolerates more energy and shows its acidity and clarity at lighter levels.']);
  if (a.moisture === 'high') adjustments.push(['رطوبة مرتفعة: أعطِ التجفيف وقتًا أطول قبل أن تخفف الطاقة.', 'High moisture: give drying more time before easing energy.']);
  if (a.moisture === 'low') adjustments.push(['رطوبة منخفضة (بن قديم أو جاف): يسخن أسرع، فابدأ أهدأ قليلًا.', 'Low moisture (older or dry coffee): heats faster, so start slightly gentler.']);
  if (a.goal === 'espresso') adjustments.push(['للإسبريسو: تطوير أطول قليلًا أو نهاية أغمق بدرجة صغيرة يسهّل الاستخلاص.', 'For espresso: slightly longer development or a touch darker end makes extraction easier.']);
  if (a.goal === 'filter' && a.level === 'light') adjustments.push(['للفلتر الفاتح: لا تقصّر التطوير كثيرًا، فقد يظهر طعم عشبي أو حامض حاد.', 'For light filter: do not cut development too short, or the cup can taste grassy or sharply sour.']);

  const watch: T2[] = [
    ['سجّل وقت الاصفرار وبداية الفرقعة الأولى والإنزال، واحسب وقت التطوير ÷ الوقت الكلي.', 'Log yellowing, first-crack start and drop, and work out development ÷ total time.'],
    ['أرِح البن يومين على الأقل قبل الحكم عليه، ثم غيّر شيئًا واحدًا في الدفعة التالية.', 'Rest the coffee at least two days before judging it, then change one thing next batch.'],
  ];
  if (a.level === 'dark') watch.push(['في الغامق راقب الدخان والزيت واقتراب الفرقعة الثانية، ولا تتجاوز إلى التفحم.', 'For dark, watch smoke, oil and the approach of second crack; never go to charring.']);
  return { title, total, drying, development, steps, adjustments, watch };
}
