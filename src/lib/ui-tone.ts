/**
 * Phase 9 · Wave 9.C — Stability-Aware UI Tone.
 *
 * Derives a single `"calm" | "neutral" | "urgent"` tone from the Financial
 * Stability tier and the Cost-Escalation tier so banners/cards can adapt
 * copy and iconography without hard-coding thresholds in every component.
 */
import type { StabilityTier } from "./financial-stability";
import type { EscalationTier } from "./cost-escalation";

export type UiTone = "calm" | "neutral" | "urgent";

export interface UiToneCopy {
  tone: UiTone;
  /** Tailwind class fragment for surface accent (uses existing tokens). */
  surface: string;
  /** Class for headline emphasis. */
  heading: string;
  /** One-line bilingual tagline that matches the tone. */
  tagline_en: string;
  tagline_ar: string;
}

export function deriveUiTone(
  stability: StabilityTier,
  escalation: EscalationTier,
): UiToneCopy {
  let tone: UiTone = "neutral";
  if (stability === "stable" && escalation === "none") tone = "calm";
  else if (
    stability === "critical"
    || escalation === "intervention"
    || escalation === "aggressive"
  ) tone = "urgent";

  if (tone === "urgent") {
    return {
      tone,
      surface: "border-destructive/40 bg-destructive/5",
      heading: "text-destructive",
      tagline_en: "Act now — stress is sustained.",
      tagline_ar: "تحرّك الآن — الضغط مستمر.",
    };
  }
  if (tone === "calm") {
    return {
      tone,
      surface: "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5",
      heading: "text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
      tagline_en: "Stable — keep monitoring.",
      tagline_ar: "مستقر — استمر بالمتابعة.",
    };
  }
  return {
    tone,
    surface: "border-border bg-card/40",
    heading: "text-foreground",
    tagline_en: "Mixed signals — proceed with checks.",
    tagline_ar: "إشارات متباينة — تابع بحذر.",
  };
}
