import { inventoryRoastDate } from './coffeeLabel';

export type InventoryLabel = { roastDate: string | null; weightGrams: number | null };

const roastHeading = /^(?:roast(?:ed)?\s+(?:date|on)|date\s+roasted|roasted|تاريخ\s+(?:التحميص|تحميص)|حُمّص\s+في)(?=[\s:：]|$)[\s:：]*/iu;
const weightHeading = /^(?:net\.?\s*(?:weight|wt\.?)|bag\s+weight|weight|الوزن(?:\s+الصافي)?|وزن\s+الكيس)(?=[\s:：]|$)[\s:：]*/iu;

function netGrams(text: string): number | null {
  const weight = text.trim().replace(weightHeading, '').match(
    /^([\d٠-٩۰-۹]+(?:[.٫][\d٠-٩۰-۹]+)?)\s*(kg|kilograms?|كيلو(?:غرام|جرام)?|كغ|كجم|g|grams?|غرام(?:ات)?|جرام(?:ات)?|غ|جم)$/iu,
  );
  if (!weight) return null;
  const digits = weight[1].replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15)).replace('٫', '.');
  const kilograms = /^(?:k|ك)/iu.test(weight[2]);
  // Convert the printed decimal directly so 1.001 kg becomes exactly 1001 g.
  const grams = Number(kilograms ? digits + 'e3' : digits);
  return grams > 0 && grams <= 2147483647 ? grams : null;
}

export function inventoryLabelFields(roast: string, weight: string): InventoryLabel {
  return { roastDate: inventoryRoastDate(roast), weightGrams: netGrams(weight) };
}

/** OCR emits ordinary text for the whole package. Only take values tied to the
 * printed inventory headings; a brew dose or best-before date can be nearby. */
export function readInventoryLabel(text: string): InventoryLabel {
  const lines = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  function field(heading: RegExp) {
    const values = new Set<string>();
    for (const [i, line] of lines.entries()) {
      if (heading.test(line)) values.add(line.replace(heading, '').trim() || lines[i + 1] || '');
    }
    return values.size === 1 ? [...values][0] : '';
  }
  return inventoryLabelFields(field(roastHeading), field(weightHeading));
}
