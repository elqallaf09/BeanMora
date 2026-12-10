// Recipe sources publish the grind in English free text ("Medium coarse — like
// kosher salt (no grinder setting given)"). Arabic readers get the same facts
// in Arabic: the grind class, its comparison and any grinder numbers. Notes the
// catalog pipeline wrote for reviewers ("no numeric setting published") are
// dropped in both languages, because they describe the source, not the coffee.

const REVIEWER_NOTES: RegExp[] = [
  /\s*\((?:[^()]*?(?:no (?:numeric|grinder)|grinder (?:unspecified|not (?:identified|named))|page gives no|as published|the guide's own|parameter header|as printed|as written)[^()]*)\)/gi,
  /[.;]?\s*No (?:other )?(?:numeric setting|grinder(?: model)?|grind size)[^.;]*?(?:published|given|stated)[^.;]*\.?/gi,
  /[.;,]?\s*(?:as published|as stated on the page|as printed on the page)\.?/gi,
  /[.;]?\s*(?:the|this) (?:page's|guide's) only grind statement\.?/gi,
  /[;.]?\s*the guide's (?:equipment|gear) list links [^.;]*\.?/gi,
  /\s*\([^()]*(?:inconsistent|meta description|step \d)[^()]*\)/gi,
  /\b(?:the )?page (?:states|says|suggests|compares it to)\s*/gi,
  /\s*per the page's own words/gi,
  /[.;]?\s*Grind-adjustment guidance published verbatim:[^]*$/i,
  /\s*\(\s*\)/g,
];

const SENTENCES: [RegExp, string][] = [
  [/^start (?:in )?(?:the )?mid(?:dle|-range)[^;]*;\s*(?:follow )?series 1[^]*$/i, 'ابدأ من منتصف نطاق الإسبريسو في طاحونتك، ثم اتبع توجيه Series 1 بالتنعيم أو التخشين بعد كل شوت.'],
  [/^no numeric setting; start in the middle[^]*$/i, 'ابدأ من منتصف نطاق الإسبريسو في طاحونتك، ثم اتبع توجيه Series 1 بالتنعيم أو التخشين.'],
  [/^no numeric setting; start on the coarser side[^]*$/i, 'ابدأ بطحنة أخشن قليلًا من المعتاد، ثم نعّم تدريجيًا حتى يعجبك الطعم.'],
  [/^not (?:given|specified|stated)[^]*$/i, 'لم يذكر المصدر درجة طحن. اضبطها حسب طعم الكوب.'],
  [/^no grind setting stated$/i, 'لم يذكر المصدر درجة طحن.'],
];

// Longest first, so "medium-coarse" wins over "medium".
const PHRASES: [RegExp, string][] = [
  [/\bextra[- ]fine\b/gi, 'ناعمة جدًا'],
  [/\bvery coarse\b/gi, 'خشنة جدًا'],
  [/\bquite coarse\b/gi, 'خشنة نوعًا ما'],
  [/\bquite fine\b/gi, 'ناعمة نوعًا ما'],
  [/\bmedium[- ]to[- ]medium[- ]coarse\b/gi, 'متوسطة إلى متوسطة الخشونة'],
  [/\bmedium[- ]to[- ]medium[- ]fine\b/gi, 'متوسطة إلى متوسطة النعومة'],
  [/\bmedium[- ]to[- ]coarse\b/gi, 'متوسطة إلى خشنة'],
  [/\bmedium\/medium[- ]coarse\b/gi, 'متوسطة إلى متوسطة الخشونة'],
  [/\bmed(?:ium)?\s*\/\s*fine\b/gi, 'متوسطة إلى ناعمة'],
  [/\bmedium\s*\/\s*coarse\b/gi, 'متوسطة إلى خشنة'],
  [/\bsemi[- ]coarse\b/gi, 'شبه خشنة'],
  [/\bmedium[- ]coarse(?:ness)?\b/gi, 'متوسطة الخشونة'],
  [/\bmedium[- ]fine\b/gi, 'متوسطة النعومة'],
  [/\bfine[- ]medium\b/gi, 'ناعمة إلى متوسطة'],
  [/\bmedium[- ]drip\b|\bdrip[- ]medium\b/gi, 'متوسطة للتقطير'],
  [/\bdrip[- ]fine\b/gi, 'ناعمة للتقطير'],
  [/\bfine filter grind\b/gi, 'طحنة فلتر ناعمة'],
  [/\bfiner than a standard hot pour-over\b/gi, 'أنعم من طحنة التقطير الحار المعتادة'],
  [/\bmoka grind\b/gi, 'طحنة موكا'],
  [/\bnot too fine\b/gi, 'ليست ناعمة جدًا'],
  [/\bmedium consistency\b/gi, 'متوسطة'],
  [/\bmedium\b/gi, 'متوسطة'],
  [/\bcoarse(?:ness)?\b/gi, 'خشنة'],
  [/\bfine\b/gi, 'ناعمة'],
  [/\bfiner side\b/gi, 'أقرب للنعومة'],
  [/\bslightly coarser than\b/gi, 'أخشن قليلًا من'],
  [/\bslightly finer than\b/gi, 'أنعم قليلًا من'],
  [/\ba (?:little|bit) finer than\b/gi, 'أنعم قليلًا من'],
  [/\bmuch coarser than\b/gi, 'أخشن بكثير من'],
  [/\bfiner than\b/gi, 'أنعم من'],
  [/\bcoarser than\b/gi, 'أخشن من'],
  [/\bbut not as fine as espresso grind\b/gi, 'لكن ليست بنعومة طحنة الإسبريسو'],
  [/\b(?:about |around )?(?:the )?(?:consistency|texture|coarseness|size) of\b/gi, 'بقوام'],
  [/\b(?:like|similar to|about as fine as|about the same size as)\b/gi, 'مثل'],
  [/\bconfectioner's sugar\b/gi, 'السكر البودرة'],
  [/\bcaster sugar(?: texture)?\b/gi, 'السكر الناعم'],
  [/\btable sugar\b/gi, 'السكر العادي'],
  [/\bkosher salt\b/gi, 'ملح الكوشر الخشن'],
  [/\bcoarse sea salt\b/gi, 'ملح البحر الخشن'],
  [/\bsea salt\b/gi, 'ملح البحر'],
  [/\btable salt\b/gi, 'ملح الطعام'],
  [/\bmaldon salt\b/gi, 'ملح مالدون'],
  [/\bcoarse salt\b/gi, 'الملح الخشن'],
  [/\bcracked pepper\b/gi, 'الفلفل المجروش'],
  [/\bwet sand\b/gi, 'الرمل المبلل'],
  [/\brough sand\b/gi, 'الرمل الخشن'],
  [/\bsand\b/gi, 'الرمل'],
  [/\bbread ?crumbs?\b/gi, 'فتات الخبز'],
  [/\bcouscous\b/gi, 'الكسكس'],
  [/\bfrench press\b/gi, 'الفرنش برس'],
  [/\bfilter coffee\b/gi, 'قهوة الفلتر'],
  [/\bpour[- ]over(?: grind)?\b/gi, 'طحنة التقطير'],
  [/\bplunger grind\b/gi, 'طحنة الفرنش برس'],
  [/\bespresso(?:[- ]calibrated)?(?: grind)?\b/gi, 'الإسبريسو'],
  [/\bauto[/-]?drip\b/gi, 'التقطير الآلي'],
  [/\bburr grinder\b/gi, 'طاحونة بأقراص'],
  [/\(inner ring at 0(?: to start)?\)/gi, '(الحلقة الداخلية على 0)'],
  [/\(starting point\)/gi, '(نقطة بداية)'],
  [/\bstarting point\b/gi, 'نقطة بداية'],
  [/\bon a 1 \(fine\) to 10 \(coarse\) grinder\b/gi, 'على طاحونة من 1 (ناعم) إلى 10 (خشن)'],
  [/\bon a 1 to 10 grinder\b/gi, 'على طاحونة من 1 إلى 10'],
  [/\bon (?:a|the) collar\b/gi, 'على الحلقة'],
  [/\bon an?\b/gi, 'على'],
  [/\bclicks\b/gi, 'نقرة'],
  [/\bgrind time\b/gi, 'زمن الطحن'],
  [/\bgrind\b/gi, 'الطحنة'],
  [/\bsetting\b/gi, 'الإعداد'],
  [/\bfor\b/gi, 'لـ'],
  [/\bor\b/gi, 'أو'],
  [/\band\b/gi, 'و'],
  [/\bmicrons?\b|µm\b/gi, ' ميكرون'],
];

// Brand and model names stay as written; anything else left in English means
// the sentence was not understood, so only the grind class is shown.
const KEEP = /^(?:#?\d+|Ode|SSP|Gen|Opus|Comandante|C40|MK3|Red|Clix|Baratza|Encore|Virtuoso|Plus|Fellow|Macap|Labo|D|EK|EK43|Sage|Barista|Pro|La|Marzocco|Micra|Mini|Pico|K-Ultra|Hario|Slim|Series|Humbler|Intelligentsia|GREY's|III|s|g|ml)$/i;

function grindClass(text: string): string | null {
  for (const [pattern, arabic] of PHRASES.slice(0, 26)) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) { pattern.lastIndex = 0; return arabic; }
  }
  return null;
}

export function grindText(value: string | null | undefined, locale: string): string | null {
  if (!value) return value ?? null;
  let text = value;
  for (const note of REVIEWER_NOTES) text = text.replace(note, '');
  text = text.replace(/\s+/g, ' ').replace(/\s*[.;,]\s*$/, '').trim();
  if (locale !== 'ar' || !/[A-Za-z]{3,}/.test(text)) return text || value;
  for (const [pattern, arabic] of SENTENCES) if (pattern.test(text)) return arabic;
  let arabic = text.replace(/["“”]/g, '');
  for (const [pattern, replacement] of PHRASES) arabic = arabic.replace(pattern, replacement);
  arabic = arabic.replace(/^(\S+(?: \S+)?) — \1 \(([^()]*)\)$/u, '$1 ($2)').replace(/\s+—\s+/g, ' — ').replace(/;\s*/g, '؛ ').replace(/,\s*/g, '، ').replace(/\s+/g, ' ').trim();
  const leftover = (arabic.match(/[A-Za-z][A-Za-z0-9'+-]*/g) ?? []).filter(word => !KEEP.test(word));
  if (!leftover.length) return arabic;
  return grindClass(text) ?? text;
}
