/**
 * Display-layer text translator.
 *
 * Many lib functions (alerts, decisions, intelligence, anomalies, ...) bake
 * user-facing strings in the locale that was active when the data was
 * generated. Once the user toggles language, those persisted strings stay in
 * the original language. This module bridges that gap by translating stored
 * strings on render, using a large auto-extracted dictionary of bilingual
 * pairs that already exist in the codebase.
 *
 * Coverage strategy (best-effort, never throws):
 *   1. exact lookup in AR_TO_EN / EN_TO_AR
 *   2. template lookup — replace numeric/SAR tokens with __SLOT__ and try
 *      matching TEMPLATE_PAIRS, then re-inject the original tokens.
 *   3. fall back to original text unchanged.
 */
import { useCallback, useEffect, useRef } from "react";
import { dict, useI18n, type Locale } from "./i18n";
import { AR_TO_EN, EN_TO_AR, TEMPLATE_PAIRS } from "./text-translation-maps";

const arRange = /[\u0600-\u06FF]/;
const hasArabic = (s: string) => arRange.test(s);
const stripNeutralTokens = (s: string) => s
  .replace(/\/simulate:[^·\n]*/gi, "")
  .replace(/\b(SAR|SKU\w*|COGS|POS|ERP|AI|VAT|PDF|CSV|SQL|Odoo|Excel|D\/E)\b/gi, "")
  .replace(/\b(pt|z)\b/gi, "")
  .replace(/\b[a-z]?\d+(?:\.\d+)?\b/gi, "");
const hasEnglish = (s: string) => /[A-Za-z]{3,}/.test(stripNeutralTokens(s));

function localeMismatch(text: string, locale: Locale) {
  return locale === "en" ? hasArabic(text) : hasEnglish(text);
}

const SUPPLEMENTAL_EN_TO_AR: Record<string, string> = {
  "المساعد الذكي — Smart Advisor for F&B": "المساعد الذكي للمطاعم والمقاهي",
  "المساعد الذكي — Smart Advisor": "المساعد الذكي",
  "المساعد الذكي — Smart Advisor for Restaurants": "المساعد الذكي للمطاعم",
  "Smart Advisor — المساعد الذكي": "المساعد الذكي",
  "Smart Advisor for F&B": "المساعد الذكي للمطاعم والمقاهي",
  "Smart Advisor for Restaurants": "المساعد الذكي للمطاعم",
  "Page not found": "الصفحة غير موجودة",
  "The page you're looking for doesn't exist or has been moved.": "الصفحة التي تبحث عنها غير موجودة أو تم نقلها.",
  "Go home": "العودة للرئيسية",
  "This page didn't load": "تعذّر تحميل الصفحة",
  "Something went wrong on our end. You can try refreshing or head back home.": "حدث خطأ لدينا. يمكنك إعادة المحاولة أو العودة للرئيسية.",
  "Try again": "حاول مرة أخرى",
  "Enterprise-grade security": "أمان بمستوى المؤسسات",
  "Powered by Lovable AI": "مدعوم بذكاء Lovable",
  "ROI-oriented analysis": "تحليل موجّه للعائد",
  "F&B Intelligence Platform": "منصة ذكاء للمطاعم والمقاهي",
  "Trust & Reconciliation Layer": "طبقة الثقة والمطابقة",
  "Wave 5 · Verifies the numbers behind every decision before you commit.": "الموجة 5 · تتحقق من الأرقام خلف كل قرار قبل اعتماده.",
  "Your feedback:": "ملاحظاتك:",
  "Phase VI · Wave 5": "المرحلة السادسة · الموجة 5",
  "Why this score": "سبب هذه الدرجة",
  "Fix in Smart Upload Assistant ↓": "أصلحها في مساعد الرفع الذكي ↓",
  "Revenue reconciliation": "مطابقة الإيرادات",
  "No sales data yet.": "لا توجد بيانات مبيعات بعد.",
  "Gap": "الفجوة",
  "winning": "المصدر الفائز",
  "Unreconciled": "غير مطابق",
  "COGS — source of truth": "تكلفة المبيعات — مصدر الحقيقة",
  "Chosen source": "المصدر المختار",
  "truth": "مصدر الحقيقة",
  "Actual COGS coverage": "تغطية تكلفة المبيعات الفعلية",
  "Unified cashflow": "التدفق النقدي الموحّد",
  "Inflows": "التدفقات الداخلة",
  "Outflows": "التدفقات الخارجة",
  "Net": "الصافي",
  "Smart Upload Assistant": "مساعد الرفع الذكي",
  "Data completion": "اكتمال البيانات",
  "Upload data": "رفع البيانات",
  "Unlocks:": "يفتح:",
  "After upload:": "بعد الرفع:",
  "Anomaly Validation": "تأكيد الشذوذ",
  "Feedback loop active": "حلقة التعلم نشطة",
  "vs expense mean": "مقارنة بمتوسط المصروفات",
  "mean": "المتوسط",
  "Est. financial impact:": "الأثر المالي التقديري:",
  "above expected": "فوق المتوقع",
  "Approved": "تم التأكيد",
  "Marked as error": "تم وسمه كخطأ",
  "Confirm": "تأكيد",
  "Data error": "خطأ بيانات",
  "Expense Auto-Classification": "التصنيف التلقائي للمصروفات",
  "Learning loop": "حلقة التعلم",
  "Top 5 by amount · confirmation required before using classifications": "أعلى 5 حسب المبلغ · يلزم التأكيد قبل استخدام التصنيفات",
  "Decision Conflict Resolver": "معالج تعارض القرارات",
  "No conflicts": "لا توجد تعارضات",
  "Auto-resolved": "تم الحل تلقائياً",
  "Suppressed": "تم كتمه",
  "Needs review": "يحتاج مراجعة",
  "Needs your decision": "يحتاج قرارك",
  "All pending decisions are internally consistent.": "كل القرارات المعلّقة متسقة داخلياً.",
  "merged to avoid conflicting actions": "تم الدمج لتجنب إجراءات متعارضة",
  "lower confidence / lower impact": "ثقة أقل / أثر أقل",
  "similar impact, user decision required": "أثر مشابه، يلزم قرار المستخدم",
  "similar impact — user decision required": "أثر مشابه — يلزم قرار المستخدم",
  "confidence": "ثقة",
  "Trial Balance Intelligence": "ذكاء ميزان المراجعة",
  "Upload a Trial Balance to enable accounting anomaly detection.": "ارفع ميزان مراجعة لتفعيل كشف الشذوذ المحاسبي.",
  "accounts": "حسابات",
  "periods": "فترات",
  "Unbalanced periods": "فترات غير متوازنة",
  "Anomalous accounts": "حسابات شاذة",
  "Unstable accounts": "حسابات غير مستقرة",
  "Anomalies": "شذوذ",
  "Balance": "التوازن",
  "Unstable": "غير مستقرة",
  "No anomalies detected.": "لا توجد حالات شذوذ.",
  "balanced": "متوازن",
  "All accounts stable.": "كل الحسابات مستقرة.",
  "sign flips": "تقلبات إشارة",
  "Total impact:": "إجمالي الأثر:",
  "Send to Decision Board": "إرسال إلى لوحة القرارات",
  "Balance Sheet Intelligence": "ذكاء الميزانية العمومية",
  "Upload a Balance Sheet to activate liquidity and leverage analysis.": "ارفع ميزانية عمومية لتفعيل تحليل السيولة وضغط الالتزامات.",
  "Saved — the system will learn from this.": "تم الحفظ — سيتعلم النظام من هذا.",
  "Could not save correction": "تعذّر حفظ التصحيح",
  "Low-confidence decisions downgraded to Suggestions": "تم تخفيض القرارات منخفضة الثقة إلى اقتراحات",
  "Confirmed": "تم التأكيد",
  "Override": "تجاوز",
  "Alt:": "بدائل:",
  "Tap an alternative to apply": "اختر بديلاً لتطبيقه",
  "Liability pressure": "ضغط مالي",
  "Current ratio": "النسبة الجارية",
  "Quick ratio": "النسبة السريعة",
  "Cash ratio": "نسبة النقد للالتزامات",
  "Debt/Equity": "الدين/حقوق الملكية",
  "Working capital": "رأس المال العامل",
  "Total assets": "إجمالي الأصول",
  "Total liabilities": "إجمالي الالتزامات",
  "high": "عالية",
  "medium": "متوسطة",
  "low": "منخفضة",
  "critical": "حرج",
  "missing": "ناقص",
  "recipe cogs": "تكلفة وصفات",
  "procurement proxy": "بديل المشتريات",
  "sales total": "إجمالي المبيعات",
  "pos": "نقاط البيع",
  "Value": "القيمة",
  "Threshold": "الحد",
  "Dismiss": "تجاهل",
  "profitability": "الربحية",
  "margin": "الهامش",
  "cogs": "نسبة التكلفة",
  "waste": "الهدر",
  "concentration": "تركّز المبيعات",
  "revenue": "الإيراد",
  "cost": "التكلفة",
  "operations": "العمليات",
  "finance": "المالية",
  "Flexible": "مرن",
  "Sensitive": "حسّاس",
  "High-Risk": "مخاطرة عالية",
  "Unknown": "غير معروف",
  "flexible": "مرن",
  "sensitive": "حسّاس",
  "high-risk": "مخاطرة عالية",
  "unknown": "غير معروف",
};

const SUPPLEMENTAL_AR_TO_EN: Record<string, string> = {
  ...Object.fromEntries(Object.entries(SUPPLEMENTAL_EN_TO_AR).map(([en, ar]) => [ar, en])),
  "المساعد الذكي — Smart Advisor for F&B": "Smart Advisor for F&B",
  "المساعد الذكي — Smart Advisor": "Smart Advisor",
  "المساعد الذكي — Smart Advisor for Restaurants": "Smart Advisor for Restaurants",
  "Smart Advisor — المساعد الذكي": "Smart Advisor",
  "المساعد الذكي للمطاعم والمقاهي": "Smart Advisor for F&B",
  "المساعد الذكي للمطاعم": "Smart Advisor for Restaurants",
  "المساعد الذكي": "Smart Advisor",
};

const DICT_EN_TO_AR: Record<string, string> = Object.fromEntries(
  Object.values(dict).map(({ ar, en }) => [en, ar]),
);

const DICT_AR_TO_EN: Record<string, string> = Object.fromEntries(
  Object.values(dict).map(({ ar, en }) => [ar, en]),
);

const arPhrasePairs = Object.entries({ ...DICT_AR_TO_EN, ...AR_TO_EN, ...SUPPLEMENTAL_AR_TO_EN })
  .filter(([source]) => source.length > 2)
  .sort((a, b) => b[0].length - a[0].length);

const enPhrasePairs = Object.entries({ ...DICT_EN_TO_AR, ...EN_TO_AR, ...SUPPLEMENTAL_EN_TO_AR })
  .filter(([source]) => source.length > 2)
  .sort((a, b) => b[0].length - a[0].length);

// Token = anything that varies between renderings: numbers, percentages, SAR
// amounts, dates. We capture them, replace with a sentinel, and re-insert.
const TOKEN_RE = /(-?\d+(?:[.,]\d+)*\s*%?|\bSAR\s*[\d.,-]+|\b\d{4}-\d{2}-\d{2}\b)/g;

function tryTemplate(text: string, targetLocale: Locale): string | null {
  // Replace tokens in input with sentinel, remember originals in order.
  const tokens: string[] = [];
  const skeleton = text.replace(TOKEN_RE, (m) => {
    tokens.push(m);
    return "__SLOT__";
  });
  if (tokens.length === 0) return null;
  for (const pair of TEMPLATE_PAIRS) {
    const sourceKey = targetLocale === "en" ? pair.ar : pair.en;
    const targetKey = targetLocale === "en" ? pair.en : pair.ar;
    if (sourceKey === skeleton) {
      // re-inject tokens in order
      let i = 0;
      return targetKey.replace(/__SLOT__/g, () => tokens[i++] ?? "");
    }
  }
  return null;
}

function trySupplementalTemplate(text: string, targetLocale: Locale): string | null {
  if (targetLocale === "ar") {
    let m = text.match(/^(\d+) accounts$/); if (m) return `${m[1]} حسابات`;
    m = text.match(/^(\d+) periods$/); if (m) return `${m[1]} فترات`;
    m = text.match(/^(\d+) missing$/); if (m) return `${m[1]} ناقص`;
    m = text.match(/^(\d+) outliers$/); if (m) return `${m[1]} قيم شاذة`;
    m = text.match(/^(\d+) anomalies confirmed$/); if (m) return `تم تأكيد ${m[1]} شذوذ`;
    m = text.match(/^(\d+) classifications confirmed$/); if (m) return `تم تأكيد ${m[1]} تصنيف`;
    m = text.match(/^(\d+) classifications \((\d+) corrected\)$/); if (m) return `${m[1]} تصنيفات (${m[2]} مصححة)`;
    m = text.match(/^(\d+) Auto-resolved$/); if (m) return `${m[1]} محلولة تلقائياً`;
    m = text.match(/^(\d+) Needs review$/); if (m) return `${m[1]} تحتاج مراجعة`;
    m = text.match(/^(\d+) Suppressed$/); if (m) return `${m[1]} مكتومة`;
    m = text.match(/^(\d+)% uncategorized$/); if (m) return `${m[1]}% غير مصنّف`;
    m = text.match(/^\+(\d+)% confidence$/); if (m) return `+${m[1]}% ثقة`;
    m = text.match(/^Data completion (\d+)%$/); if (m) return `اكتمال البيانات ${m[1]}%`;
    m = text.match(/^(high|medium|low) confidence$/i); if (m) return `${translateStored(m[1], "ar")} الثقة`;
    m = text.match(/^Promoted (\d+) decisions$/); if (m) return `أضيفت ${m[1]} قرارات`;
    m = text.match(/^Calibrated from (\d+) past decisions \(avg accuracy (\d+)%\)$/); if (m) return `معايرة من ${m[1]} قرار سابق (دقة ${m[2]}%)`;
    m = text.match(/^(\d+) pts after recent uploads$/); if (m) return `${m[1]} نقطة بعد الرفعات الأخيرة`;
    m = text.match(/^\+(\d+) pts after recent uploads$/); if (m) return `+${m[1]} نقطة بعد الرفعات الأخيرة`;
    m = text.match(/^Improved from (\w+) → (\w+)$/); if (m) return `تحسّنت من ${translateStored(m[1], "ar")} → ${translateStored(m[2], "ar")}`;
  } else {
    let m = text.match(/^(\d+) حسابات$/); if (m) return `${m[1]} accounts`;
    m = text.match(/^(\d+) فترات$/); if (m) return `${m[1]} periods`;
    m = text.match(/^(\d+) ناقص$/); if (m) return `${m[1]} missing`;
    m = text.match(/^(\d+) قيم شاذة$/); if (m) return `${m[1]} outliers`;
    m = text.match(/^تم تأكيد (\d+) شذوذ$/); if (m) return `${m[1]} anomalies confirmed`;
    m = text.match(/^تم تأكيد (\d+) تصنيف$/); if (m) return `${m[1]} classifications confirmed`;
    m = text.match(/^(\d+) تصنيفات \((\d+) مصححة\)$/); if (m) return `${m[1]} classifications (${m[2]} corrected)`;
    m = text.match(/^(\d+) محلولة تلقائياً$/); if (m) return `${m[1]} Auto-resolved`;
    m = text.match(/^(\d+) تحتاج مراجعة$/); if (m) return `${m[1]} Needs review`;
    m = text.match(/^(\d+) مكتومة$/); if (m) return `${m[1]} Suppressed`;
    m = text.match(/^(\d+)% غير مصنّف$/); if (m) return `${m[1]}% uncategorized`;
    m = text.match(/^اكتمال البيانات (\d+)%$/); if (m) return `Data completion ${m[1]}%`;
    m = text.match(/^معايرة من (\d+) قرار سابق \(دقة (\d+)%\)$/); if (m) return `Calibrated from ${m[1]} past decisions (avg accuracy ${m[2]}%)`;
  }
  return null;
}

function translateExact(text: string, locale: Locale): string | null {
  if (locale === "en") {
    return SUPPLEMENTAL_AR_TO_EN[text] ?? DICT_AR_TO_EN[text] ?? AR_TO_EN[text] ?? null;
  }
  return SUPPLEMENTAL_EN_TO_AR[text] ?? DICT_EN_TO_AR[text] ?? EN_TO_AR[text] ?? null;
}

function translateEmbeddedPhrases(text: string, locale: Locale): string | null {
  const sourcePairs = locale === "en" ? arPhrasePairs : enPhrasePairs;
  let translated = text;
  let changed = false;

  for (const [source, target] of sourcePairs) {
    if (!translated.includes(source)) continue;
    translated = translated.split(source).join(target);
    changed = true;
  }

  return changed ? translated : null;
}

export function translateStored(input: unknown, locale: Locale): string {
  if (input == null) return "";
  const text = String(input);
  if (!text.trim()) return text;
  const sourceIsArabic = hasArabic(text);

  // Exact lookup
  const exactHit = translateExact(text, locale);
  if (exactHit) return exactHit;

  const embeddedHit = translateEmbeddedPhrases(text, locale);
  if (embeddedHit && embeddedHit !== text) return embeddedHit;

  // Already in the requested language → leave as-is after checking for mixed embedded phrases.
  if (locale === "ar" && sourceIsArabic && !localeMismatch(text, locale)) return text;
  if (locale === "en" && !sourceIsArabic) return text;

  const supplementalTemplate = trySupplementalTemplate(text, locale);
  if (supplementalTemplate) return supplementalTemplate;

  // Template lookup
  const tmpl = tryTemplate(text, locale);
  if (tmpl) return tmpl;

  // Try line-by-line for multi-line strings (alerts often combine sentences)
  if (text.includes("\n")) {
    return text
      .split("\n")
      .map((line) => translateStored(line, locale))
      .join("\n");
  }

  // No match — return original to avoid losing information.
  return text;
}

/**
 * Hook returning a stable translator bound to the current locale. Use this
 * anywhere you render server-stored or library-generated text:
 *
 *   const tr = useTr();
 *   <h3>{tr(alert.title)}</h3>
 */
export function useTr() {
  const { locale } = useI18n();
  return useCallback((text: unknown) => translateStored(text, locale), [locale]);
}

export function TranslationObserver() {
  const { locale } = useI18n();
  const missesRef = useRef<Map<string, { count: number; sample: string; selector: string }>>(new Map());

  useEffect(() => {
    if (typeof document === "undefined" || !document.body) return;
    missesRef.current.clear();

    const shouldSkip = (node: Node) => {
      const el = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
      return !!el?.closest("script, style, textarea, code, pre, [data-no-translate]");
    };

    const selectorFor = (el: Element | null) => {
      if (!el) return "unknown";
      const chain: string[] = [];
      let cur: Element | null = el;
      while (cur && chain.length < 4 && cur !== document.body) {
        const id = cur.id ? `#${cur.id}` : "";
        const data = cur.getAttribute("data-locale-scope") ? `[data-locale-scope=${cur.getAttribute("data-locale-scope")}]` : "";
        chain.unshift(`${cur.tagName.toLowerCase()}${id}${data}`);
        cur = cur.parentElement;
      }
      return chain.join(" > ");
    };

    const recordMiss = (text: string, node: Node) => {
      if (!localeMismatch(text, locale)) return;
      const key = text.slice(0, 120);
      const current = missesRef.current.get(key);
      missesRef.current.set(key, {
        count: (current?.count ?? 0) + 1,
        sample: key,
        selector: selectorFor(node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement),
      });
    };

    const translateTextNode = (node: Node) => {
      if (node.nodeType !== Node.TEXT_NODE || shouldSkip(node)) return;
      const value = node.textContent ?? "";
      if (!/[A-Za-z\u0600-\u06FF]/.test(value)) return;
      const leading = value.match(/^\s*/)?.[0] ?? "";
      const trailing = value.match(/\s*$/)?.[0] ?? "";
      const core = value.trim();
      const translated = translateStored(core, locale);
      if (translated !== core) node.textContent = `${leading}${translated}${trailing}`;
      else recordMiss(core, node);
    };

    const translateElement = (el: Element) => {
      if (shouldSkip(el)) return;
      for (const attr of ["aria-label", "title", "placeholder"] as const) {
        const value = el.getAttribute(attr);
        if (!value) continue;
        const translated = translateStored(value, locale);
        if (translated !== value) el.setAttribute(attr, translated);
        else recordMiss(value, el);
      }
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) translateTextNode(child);
        else if (child.nodeType === Node.ELEMENT_NODE) translateElement(child as Element);
      });
    };

    translateElement(document.body);
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") translateTextNode(mutation.target);
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
          else if (node.nodeType === Node.ELEMENT_NODE) translateElement(node as Element);
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const report = window.setTimeout(() => {
      const misses = Array.from(missesRef.current.values()).slice(0, 12);
      if (misses.length) console.info("[i18n] untranslated/mismatched text after locale sync", { locale, misses });
      else console.info("[i18n] locale sync clean", { locale });
    }, 800);
    return () => { window.clearTimeout(report); observer.disconnect(); };
  }, [locale]);

  return null;
}
