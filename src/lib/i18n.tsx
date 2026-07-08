import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Locale = "ar" | "en";
const LANGUAGE_STORAGE_KEY = "smart-advisor-locale";
const LEGACY_LANGUAGE_KEYS = ["locale", "language", "preferredLanguage", "i18nextLng", "i18n_locale"];

type Dict = Record<string, { ar: string; en: string }>;

export const dict = {
  brand: { ar: "المساعد الذكي", en: "Smart Advisor" },
  tagline: {
    ar: "مستشارك الاستراتيجي بالذكاء الاصطناعي للمطاعم والمقاهي",
    en: "Your AI strategic consultant for restaurants & cafés",
  },
  heroSub: {
    ar: "حوّل بيانات المبيعات والمخزون والتكاليف إلى قرارات تنفيذية تزيد الأرباح وتُخفّض الهدر — في دقائق، لا أسابيع.",
    en: "Turn your sales, inventory, and cost data into executive decisions that grow profit and cut waste — in minutes, not weeks.",
  },
  cta_start: { ar: "ابدأ مجاناً", en: "Start free" },
  cta_dashboard: { ar: "لوحة التحكم", en: "Dashboard" },
  cta_signin: { ar: "تسجيل الدخول", en: "Sign in" },
  cta_signout: { ar: "تسجيل الخروج", en: "Sign out" },

  feature_ingest_t: { ar: "مركز استيعاب البيانات", en: "Data Ingestion Hub" },
  feature_ingest_d: {
    ar: "ارفع Excel / CSV أو اربط Odoo وقواعد البيانات وملفات PDF في مكان واحد.",
    en: "Upload Excel / CSV or connect Odoo, SQL databases, and PDFs in one place.",
  },
  feature_ai_t: { ar: "العقل الاستراتيجي", en: "Strategic Brain" },
  feature_ai_d: {
    ar: "تحليل احترافي يحدد الموقف الحالي، التوصية، والأثر المالي.",
    en: "Professional analysis surfacing the situation, recommendation, and ROI impact.",
  },
  feature_dash_t: { ar: "لوحة تنفيذية", en: "Executive Dashboard" },
  feature_dash_d: {
    ar: "صحة الأعمال في لمحة: إيراد، ربح، هدر، وبطاقات إجراءات بحسب الأولوية.",
    en: "Business health at a glance: revenue, profit, waste, and priority action cards.",
  },

  // dashboard
  metric_revenue: { ar: "الإيراد", en: "Revenue" },
  metric_profit: { ar: "الربح الصافي", en: "Net Profit" },
  metric_waste: { ar: "الهدر", en: "Waste" },
  metric_margin: { ar: "هامش الربح", en: "Profit Margin" },
  vs_last: { ar: "مقارنة بالشهر الماضي", en: "vs. last month" },
  ai_feed: { ar: "الرؤى الاستراتيجية", en: "Strategic Insights" },
  recent_analyses: { ar: "التحليلات السابقة", en: "Recent Analyses" },
  active_session: { ar: "جلسة التحليل النشطة", en: "Active Analysis" },
  archive: { ar: "أرشفة", en: "Archive" },
  unarchive: { ar: "استرجاع", en: "Unarchive" },
  no_active_session: { ar: "كل البيانات", en: "All data" },
  switch_session: { ar: "تبديل الجلسة", en: "Switch session" },
  compare: { ar: "مقارنة", en: "Compare" },
  compare_sessions: { ar: "مقارنة التحليلات", en: "Compare Analyses" },
  compare_pick: { ar: "اختر تحليلين للمقارنة", en: "Pick two analyses to compare" },
  compare_select_two: { ar: "اختر تحليلين بالضبط", en: "Select exactly two analyses" },
  back_to_dashboard: { ar: "العودة إلى اللوحة", en: "Back to dashboard" },
  difference: { ar: "الفرق", en: "Difference" },
  session_a: { ar: "التحليل (أ)", en: "Analysis A" },
  session_b: { ar: "التحليل (ب)", en: "Analysis B" },
  kpi_comparison: { ar: "مقارنة المؤشرات", en: "KPI Comparison" },
  insights_comparison: { ar: "مقارنة الرؤى", en: "Insights Comparison" },
  no_insights: {
    ar: "لا توجد توصيات بعد. ارفع بياناتك لتوليد توصيات.",
    en: "No insights yet. Upload data to generate recommendations.",
  },
  situation: { ar: "الوضع الحالي", en: "Current Situation" },
  recommendation: { ar: "التوصية", en: "Recommendation" },
  impact: { ar: "الأثر المالي / العائد", en: "Financial Impact / ROI" },
  priority_high: { ar: "عاجل", en: "High" },
  priority_medium: { ar: "متوسط", en: "Medium" },
  priority_low: { ar: "منخفض", en: "Low" },
  fw_so_what: { ar: "إذًا، ما الأهمية؟", en: "So What?" },
  fw_action: { ar: "الإجراء المطلوب", en: "Actionable Step" },
  fw_outcome: { ar: "النتيجة المتوقعة", en: "Expected Outcome" },
  fw_risk: { ar: "تقييم المخاطر", en: "Risk Assessment" },
  fw_effort: { ar: "الجهد المطلوب", en: "Effort" },
  fw_score: { ar: "درجة الأولوية", en: "Priority Score" },
  effort_quick_win: { ar: "مكسب سريع", en: "Quick Win" },
  effort_medium: { ar: "متوسط", en: "Medium" },
  effort_heavy_lift: { ar: "جهد كبير", en: "Heavy Lift" },
  cat_operational: { ar: "تشغيلي", en: "Operational" },
  cat_financial: { ar: "مالي", en: "Financial" },
  cat_menu_engineering: { ar: "هندسة القائمة", en: "Menu Engineering" },
  fw_confidence: { ar: "درجة الثقة", en: "Confidence" },
  fw_sources: { ar: "المصادر المستخدمة", en: "Data sources" },
  anomalies_detected: { ar: "تم رصد بيانات غير منطقية", en: "Anomalies detected" },
  weekly_revenue: { ar: "الإيراد الأسبوعي", en: "Weekly Revenue" },
  cost_breakdown: { ar: "توزيع التكاليف", en: "Cost Breakdown" },

  // ingest
  ingest_title: { ar: "مركز استيعاب البيانات", en: "Data Ingestion Hub" },
  ingest_sub: {
    ar: "ارفع ملفات Excel/CSV ليتم تحليلها وتحويلها إلى توصيات استراتيجية.",
    en: "Upload Excel/CSV files — they'll be analyzed into strategic recommendations.",
  },
  drop_files: { ar: "اسحب الملف هنا أو اضغط للتحديد", en: "Drag a file here or click to browse" },
  supported: { ar: "يدعم .xlsx و .csv حتى 10MB", en: "Supports .xlsx and .csv up to 10MB" },
  uploading: { ar: "جارٍ الرفع...", en: "Uploading..." },
  analyzing: { ar: "يتم التحليل بالذكاء الاصطناعي...", en: "Analyzing with AI..." },
  recent_datasets: { ar: "البيانات الأخيرة", en: "Recent Datasets" },
  rows: { ar: "صفوف", en: "rows" },
  analyze_btn: { ar: "توليد الرؤى", en: "Generate Insights" },
  delete: { ar: "حذف", en: "Delete" },
  coming_soon: { ar: "قريباً", en: "Coming soon" },
  connector_odoo: { ar: "Odoo (XML-RPC)", en: "Odoo (XML-RPC)" },
  connector_sql: { ar: "قاعدة بيانات SQL", en: "SQL Database" },
  connector_pdf: { ar: "PDF (OCR)", en: "PDF (OCR)" },

  // auth
  auth_signin: { ar: "تسجيل الدخول", en: "Sign in" },
  auth_signup: { ar: "إنشاء حساب", en: "Sign up" },
  email: { ar: "البريد الإلكتروني", en: "Email" },
  password: { ar: "كلمة المرور", en: "Password" },
  full_name: { ar: "الاسم الكامل", en: "Full name" },
  restaurant_name: { ar: "اسم المطعم", en: "Restaurant name" },
  continue_google: { ar: "المتابعة عبر Google", en: "Continue with Google" },
  or: { ar: "أو", en: "or" },
  have_account: { ar: "لديك حساب؟", en: "Have an account?" },
  no_account: { ar: "ليس لديك حساب؟", en: "No account?" },

  nav_dashboard: { ar: "اللوحة", en: "Dashboard" },
  nav_ingest: { ar: "البيانات", en: "Data" },
  nav_simulate: { ar: "محاكاة", en: "Simulate" },

  // simulation
  sim_revenue: { ar: "الإيراد", en: "Revenue" },
  sim_cost: { ar: "التكلفة", en: "Cost" },
  sim_profit: { ar: "الربح", en: "Profit" },
  sim_margin: { ar: "الهامش", en: "Margin" },
  sim_cogs: { ar: "نسبة التكلفة", en: "COGS %" },
  sim_original_state: { ar: "الحالة الأصلية", en: "Original State" },
  sim_simulated_state: { ar: "الحالة المحاكاة", en: "Simulated State" },
  sim_delta_profit: { ar: "تغيّر الربح", en: "Δ Profit" },
  sim_delta_margin: { ar: "تغيّر الهامش", en: "Δ Margin" },
  sim_profit_badge: { ar: "ربح", en: "profit" },
  sim_save_journal: { ar: "احفظ في دفتر القرارات", en: "Save to Journal" },
} satisfies Dict;

type Key = keyof typeof dict;

interface I18nContextValue {
  locale: Locale;
  dir: "rtl" | "ltr";
  localeVersion: string;
  t: (k: Key) => string;
  setLocale: (l: Locale) => void;
  toggle: () => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ar");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const canonical = localStorage.getItem(LANGUAGE_STORAGE_KEY) as Locale | null;
    const legacy = LEGACY_LANGUAGE_KEYS.map((key) => localStorage.getItem(key)).find((v): v is Locale => v === "ar" || v === "en");
    const next = canonical === "ar" || canonical === "en" ? canonical : legacy;
    LEGACY_LANGUAGE_KEYS.forEach((key) => localStorage.removeItem(key));
    if (next === "ar" || next === "en") {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      setLocaleState(next);
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    document.documentElement.dataset.locale = locale;
    if (document.body) document.body.dataset.locale = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    if (typeof window !== "undefined") {
      LEGACY_LANGUAGE_KEYS.forEach((key) => localStorage.removeItem(key));
      localStorage.setItem(LANGUAGE_STORAGE_KEY, l);
      window.dispatchEvent(new CustomEvent("smart-advisor:locale-change", { detail: { locale: l } }));
      console.info("[i18n] locale toggled", { locale: l, storageKey: LANGUAGE_STORAGE_KEY });
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir: locale === "ar" ? "rtl" : "ltr",
      localeVersion: `locale-${locale}`,
      t: (k) => dict[k][locale],
      setLocale,
      toggle: () => setLocale(locale === "ar" ? "en" : "ar"),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function GlobalLanguageProvider({ children }: { children: ReactNode }) {
  const { locale, dir, localeVersion } = useI18n();
  return (
    <div key={localeVersion} lang={locale} dir={dir} data-locale={locale} style={{ display: "contents" }}>
      {children}
    </div>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
