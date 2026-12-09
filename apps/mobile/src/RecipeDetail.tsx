import { withReviewedXBloomTemperatures } from './reviewedXBloomTemperatures';
import { isXBloomRecipeUrl } from './xbloomRecipeUrl';
import { useLabels } from './ui';
import { CatalogComments } from "./CatalogComments";
import { XBloomMatchNotice } from './XBloomMatchNotice';
import { CoffeeLabelMatchNotice } from './CoffeeLabelMatchNotice';
import { useContext } from "react";
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "./native";
import type { RecipeItem } from "./data";
import { copy, methods } from "./copy";
import { coffeeStyles } from "./CoffeeScreens";
import { SourceLink } from "./SourceLink";
import { GuidedBrew } from "./GuidedBrew";
import { RecipeVisual } from "./RecipeVisual";
import { ManualRecipeFacts } from "./ManualRecipeFacts";
import { XBloomConversion } from "./XBloomConversion";
import { convertibleToXBloom } from "./xbloomGenerator";
import {
  doseLabel,
  recipeTitle,
  shortRecipeTitle,
  timeLabel,
  waterLabel,
  temperatureLabel,
} from "./manualBrew";
import { FlavorNotes } from "./SensoryProfile";
import {
  Action,
  Icon,
  Language,
  Txt,
  colors,
  styles,
  type IconName,
} from "./ui";

export function RecipeDetail({
  recipe: storedRecipe,
  record,
  saved = false,
  toggleSaved,
  saving = false,
  saveError = false,
  accountSaved = false,
}: {
  recipe: RecipeItem;
  record: (seconds?: number) => void;
  saved?: boolean;
  toggleSaved?: () => void;
  saving?: boolean;
  saveError?: boolean;
  accountSaved?: boolean;
}) {
  const recipe = withReviewedXBloomTemperatures(storedRecipe);
  const i18nUi = useLabels();
  const locale = useContext(Language);
  const ar = locale === "ar";
  const t = copy[locale];
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= 1024;
  const manual = recipe.sourceBrew.manual;
  const waterMismatch = recipe.sourceBrew.pour_sum_matches_stated_water === false || (
    recipe.waterUnit === "g" && recipe.water != null && recipe.pours.length > 0 &&
    Math.abs(recipe.pours.reduce((sum, pour) => sum + pour.grams, 0) - recipe.water) > 0.1
  );
  const discovery = recipe.discovery;
  const grindTranslations: Record<string, string> = {
    "Medium-coarse": "متوسط خشن",
    "Medium-fine": "متوسط ناعم",
    "Like kosher salt": "مثل الملح الخشن",
  };
  // Some sources publish "not stated"; that is no grind setting at all.
  const statedGrind = recipe.grindSetting && !/^(not (stated|given|specified)|n\/a|unknown|none)\b/i.test(recipe.grindSetting.trim()) ? recipe.grindSetting : null;
  const grind =
    (ar ? manual?.grind_ar : undefined) ||
    (ar && statedGrind
      ? grindTranslations[statedGrind]
      : undefined) ||
    statedGrind;
  const values = (
    [
      {
        icon: recipe.method,
        value: methods[locale][recipe.method],
        label: ar ? "طريقة التحضير" : i18nUi("طريقة التحضير", "Brew method"),
      },
      {
        icon: "bean",
        value:
          doseLabel(recipe) === "—" && recipe.method === "moka_pot"
            ? ar
              ? "سلة ممتلئة بلا كبس"
              : i18nUi("سلة ممتلئة بلا كبس", "Full, loose basket")
            : doseLabel(recipe),
        label: t.dose,
      },
      {
        icon: "drop",
        value: i18nUi(waterLabel(recipe,true),waterLabel(recipe,false)),
        label:
          recipe.method === "espresso"
            ? ar
              ? "ناتج الإسبريسو"
              : i18nUi("ناتج الإسبريسو", "Espresso yield")
            : ar
              ? "ماء التحضير"
              : i18nUi("ماء التحضير", "Brew water"),
      },
      {
        icon: "gear",
        value: grind || "—",
        label: ar ? "إعداد الطحنة" : i18nUi("إعداد الطحنة", "Grind setting"),
      },
      {
        icon: "temp",
        value: i18nUi(temperatureLabel(recipe,true),temperatureLabel(recipe,false)),
        label: ar ? "حرارة الماء" : i18nUi("حرارة الماء", "Water temperature"),
      },
      {
        icon: "clock",
        value:
          i18nUi(timeLabel(recipe,true),timeLabel(recipe,false)) === "—" && recipe.method === "moka_pot"
            ? ar
              ? "حسب انتهاء التدفق"
              : i18nUi("حسب انتهاء التدفق", "Until flow ends")
            : i18nUi(timeLabel(recipe,true),timeLabel(recipe,false)),
        label: ar ? "الوقت الإرشادي" : i18nUi("الوقت الإرشادي", "Guide time"),
      },
    ] satisfies { icon: IconName; value: string; label: string }[]
  ).filter((f) => f.value !== "—");
  const primary =
    recipe.sources.find((s) => isXBloomRecipeUrl(s.url)) ??
    recipe.sources[0];
  return (
    <ScrollView
      testID="recipe-detail"
      showsVerticalScrollIndicator={desktop}
      contentContainerStyle={[coffeeStyles.page, s.page, desktop && s.desktopPage]}
    >
      <XBloomMatchNotice recipe={recipe}/>
      <CoffeeLabelMatchNotice recipe={recipe}/>
      {/* Keep the same component tree at every width so resizing never resets the timer. */}
      <View
        testID="recipe-detail-layout"
        style={[s.layout, desktop && s.desktopLayout, desktop && ar && s.reverseRow]}
      >
        <View testID="recipe-overview" style={[s.section, desktop && s.column]}>
          <View
            testID="recipe-heading"
            style={[s.hero, desktop && s.desktopHero, desktop && ar && s.reverseRow]}
          >
            <View
              testID="recipe-visual"
              style={[s.visual, { height: width < 600 ? 150 : 170 }, desktop && s.desktopVisual]}
            >
              <RecipeVisual recipe={recipe} />
            </View>
            <View style={[s.identity, desktop && s.desktopIdentity]}>
              <View style={[styles.row, ar && { flexDirection: "row-reverse" }]}>
                <Txt style={[styles.muted, desktop && s.shrink]}>
                  {methods[locale][recipe.method]}
                  {recipe.author ? " · " + recipe.author : ""}
                </Txt>
                {discovery?.servingStyle ? (
                  <View style={[styles.metaPill, { backgroundColor: "#E2EFEB" }]}>
                    <Txt style={{ fontSize: 12, color: colors.teal }}>
                      {discovery.servingStyle === "hot"
                        ? ar
                          ? "حار"
                          : i18nUi("حار", "Hot")
                        : discovery.servingStyle === "iced"
                          ? ar
                            ? "مثلّج"
                            : i18nUi("مثلّج", "Iced")
                          : ar
                            ? "بارد"
                            : i18nUi("بارد", "Cold")}
                      {discovery.servingStyleInferred
                        ? ar
                          ? " · مقترح"
                          : i18nUi(" · مقترح", " · Suggested")
                        : ""}
                    </Txt>
                  </View>
                ) : null}
              </View>
              {discovery?.servingStyleInferred ? (
                <Txt style={{ fontSize: 12, color: colors.muted }}>
                  {ar
                    ? "نوع التقديم مقترح حسب طريقة التحضير؛ لم يحدده صاحب الوصفة."
                    : i18nUi("نوع التقديم مقترح حسب طريقة التحضير؛ لم يحدده صاحب الوصفة.", "Serving style is suggested from the preparation method; the publisher did not specify it.")}
                </Txt>
              ) : null}
              <Txt heading style={[styles.title, { fontSize: 24, lineHeight: 32 }]}>
                {recipeTitle(shortRecipeTitle(recipe.title, recipe.author), ar)}
              </Txt>
              <FlavorNotes
                notes={
                  discovery?.flavorNotes.length
                    ? discovery.flavorNotes
                    : recipe.flavors
                }
                compact={desktop}
                max={8}
              />
            </View>
          </View>
          {toggleSaved ? (
            <View style={{ gap: 6 }}>
              <View style={desktop && { alignSelf: ar ? "flex-end" : "flex-start" }}>
                <Action
                  compact={desktop}
                  title={
                    saved
                      ? ar
                        ? "إزالة الوصفة من المحفوظة"
                        : i18nUi("إزالة الوصفة من المحفوظة", "Remove saved recipe")
                      : accountSaved
                        ? ar
                          ? "حفظ الوصفة"
                          : i18nUi("حفظ الوصفة", "Save recipe")
                        : ar
                          ? "حفظ الوصفة على الجهاز"
                          : i18nUi("حفظ الوصفة على الجهاز", "Save recipe on device")
                  }
                  onPress={toggleSaved}
                  disabled={saving}
                />
              </View>
              {saved ? (
                <Txt style={styles.success}>
                  {i18nUi(accountSaved
                      ? "تم حفظ الوصفة."
                      : "محفوظة على هذا الجهاز.", accountSaved
                      ? "Recipe saved."
                      : "Saved on this device.")}
                </Txt>
              ) : null}
              {saveError ? (
                <Txt accessibilityRole="alert" style={styles.warning}>
                  {ar
                    ? "تعذّر الحفظ أو المزامنة. أعد المحاولة وتحقق من الاتصال والمساحة المتاحة (حتى 50 وصفة على الجهاز)."
                    : i18nUi("تعذّر الحفظ أو المزامنة. أعد المحاولة وتحقق من الاتصال والمساحة المتاحة (حتى 50 وصفة على الجهاز).", "Could not save or sync. Retry and check your connection and available storage (up to 50 device recipes).")}
                </Txt>
              ) : null}
            </View>
          ) : null}
          <View
            testID="recipe-source-facts"
            style={{
              flexDirection: ar ? "row-reverse" : "row",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            {values.map((n) => (
              <View
                key={n.icon}
                style={[
                  styles.card,
                  {
                    flexBasis: width >= 600 ? "30%" : "46%",
                    flexGrow: 1,
                    minWidth: 116,
                    marginBottom: 0,
                    padding: desktop ? 10 : 12,
                    gap: 5,
                  },
                ]}
              >
                <View style={[styles.row, ar && { flexDirection: "row-reverse" }]}>
                  <Icon name={n.icon} size={16} />
                  <Txt style={{ fontSize: 11, color: colors.muted }}>{n.label}</Txt>
                </View>
                <Txt
                  style={{
                    fontSize: 17,
                    lineHeight: 25,
                    fontWeight: "700",
                    writingDirection: /^\d/.test(n.value)
                      ? "ltr"
                      : ar
                        ? "rtl"
                        : "ltr",
                  }}
                >
                  {n.value}
                </Txt>
              </View>
            ))}
          </View>
          <ManualRecipeFacts recipe={recipe} compact={desktop} />
          {waterMismatch ? (
            <Txt style={styles.warning}>
              {i18nUi("مجموع الصبات يختلف عن إجمالي المصدر؛ راجع الرابط قبل التحضير.", "Pour amounts differ from the source total. Check the source before brewing.")}
            </Txt>
          ) : null}
          {recipe.incomplete ? (
            <Txt style={styles.warning}>
              {manual?.parameter_only_source
                ? ar
                  ? "المصدر ينشر مقادير التحضير دون إجراء تفصيلي."
                  : i18nUi("المصدر ينشر مقادير التحضير دون إجراء تفصيلي.", "The source publishes brewing amounts without a full procedure.")
                : ar
                  ? "بعض التفاصيل غير منشورة؛ افتح المصدر قبل التحضير."
                  : i18nUi("بعض التفاصيل غير منشورة؛ افتح المصدر قبل التحضير.", "Some details are not published; check the source before brewing.")}
            </Txt>
          ) : null}
        </View>
        <View testID="recipe-preparation" style={[s.section, desktop && s.column]}>
          <GuidedBrew key={recipe.id} recipe={recipe} record={record} />
          <View testID="recipe-instructions" style={{ gap: 8 }}>
            <Txt heading style={styles.subtitle}>
              {t.instructions}
            </Txt>
            {recipe.steps.length ? (
              recipe.steps.map((step) => (
                <View
                  key={step.number}
                  style={[styles.card, { padding: 12, marginBottom: 0, gap: 5 }]}
                >
                  <Txt style={{ fontWeight: "700" }}>
                    {step.number}. {step.title}
                  </Txt>
                  <Txt>{step.description}</Txt>
                </View>
              ))
            ) : (
              <Txt style={styles.warning}>{t.noSteps}</Txt>
            )}
          </View>
        </View>
      </View>
      <View testID="recipe-secondary-details" style={s.section}>
        {convertibleToXBloom(recipe) ? <XBloomConversion recipe={recipe} /> : null}
        {primary ? (
          <SourceLink
            variant="primary"
            title={
              isXBloomRecipeUrl(primary.url) && !recipe.sourceBrew.adapted
                ? ar
                  ? "فتح الوصفة في xBloom"
                  : i18nUi("فتح الوصفة في xBloom", "Open recipe in xBloom")
                : ar
                  ? "فتح مصدر الوصفة"
                  : i18nUi("فتح مصدر الوصفة", "Open recipe source")
            }
            url={primary.url}
          />
        ) : null}
        <CatalogComments key={recipe.id} kind="recipe" id={recipe.id} />
        <Action title={t.record} onPress={() => record()} selected />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { width: "100%", maxWidth: 780, gap: 12 },
  desktopPage: { maxWidth: 1440, paddingHorizontal: 24, paddingBottom: 32 },
  layout: { width: "100%", gap: 12, direction: "ltr" },
  desktopLayout: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
  reverseRow: { flexDirection: "row-reverse" },
  section: { width: "100%", minWidth: 0, gap: 12 },
  column: { flexBasis: 0, flexGrow: 1, flexShrink: 1, width: "auto" },
  hero: { gap: 12 },
  desktopHero: { flexDirection: "row", alignItems: "center", gap: 16 },
  visual: { borderRadius: 18, overflow: "hidden" },
  desktopVisual: { width: 128, height: 144, flexShrink: 0 },
  identity: { gap: 3, minWidth: 0 },
  desktopIdentity: { flex: 1, gap: 8 },
  shrink: { flexShrink: 1 },
});
