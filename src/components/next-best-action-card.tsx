/**
 * Wave 11 · Phase A — Next Best Action card.
 *
 * Renders ONE primary action with an opinionated imperative, a live
 * cost-of-inaction counter, and a hidden "more" tray for deferred items.
 * Visual-only: pure presentation over selectors from `next-best-action.ts`
 * and `cost-of-inaction.ts`.
 */

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, Zap, Clock } from "lucide-react";
import type { CompressionCandidate } from "@/lib/decision-compression";
import { pickNextBestAction } from "@/lib/next-best-action";
import { computeInactionState, formatInactionSar } from "@/lib/cost-of-inaction";
import { deriveOpinionatedTone } from "@/lib/opinionated-tone";

export interface NextBestActionCardProps {
  candidates: CompressionCandidate[];
  /** ISO timestamp the primary decision became visible to the user. */
  surfacedAt?: string;
  stability?: "stable" | "warning" | "critical";
  escalation?: "none" | "watch" | "intervention" | "aggressive";
  onExecute?: (c: CompressionCandidate) => void;
  onInvestigate?: (c: CompressionCandidate) => void;
}

export function NextBestActionCard({
  candidates,
  surfacedAt,
  stability = "warning",
  escalation = "watch",
  onExecute,
  onInvestigate,
}: NextBestActionCardProps) {
  const [showMore, setShowMore] = useState(false);
  const [, force] = useState(0);
  const next = pickNextBestAction(candidates);
  const tone = deriveOpinionatedTone(stability as never, escalation as never);

  // Live tick for inaction counter.
  useEffect(() => {
    if (!next.primary || next.inactionPerDaySar <= 0) return;
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [next.primary, next.inactionPerDaySar]);

  if (!next.primary) {
    return (
      <Card className={`border-2 ${tone.surface}`}>
        <CardHeader>
          <CardTitle className={tone.heading}>Next Best Action</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {next.headline_en}
        </CardContent>
      </Card>
    );
  }

  const surfaced = surfacedAt ?? new Date(Date.now() - 60_000).toISOString();
  const monthlyLoss = (next.primary.inputs.impactSar ?? 0) * 0.6;
  const inaction = computeInactionState({
    monthlyLossSar: monthlyLoss,
    surfacedAt: surfaced,
    confidence: next.primary.inputs.confidence ?? 50,
  });

  const verdictLabel: Record<typeof next.verdict, string> = {
    do_now: "Do this now",
    schedule_today: "Schedule today",
    investigate_first: "Investigate first",
    stand_down: "Stand down",
  };

  return (
    <Card className={`border-2 ${tone.surface}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className={`flex items-center gap-2 ${tone.heading}`}>
              <Zap className="h-5 w-5" />
              Next Best Action
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">{tone.tagline_en}</p>
          </div>
          <Badge
            variant={next.verdict === "do_now" ? "destructive" : "secondary"}
            className="uppercase tracking-wide"
          >
            {verdictLabel[next.verdict]}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">{next.primary.title_en}</h3>
          {next.primary.body_en && (
            <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
              {next.primary.body_en}
            </p>
          )}
        </div>

        {next.inactionPerDaySar > 0 && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-destructive">
              <Clock className="h-3.5 w-3.5" />
              Cost of inaction (live)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums text-destructive">
                {formatInactionSar(inaction.dampenedElapsedSar)} SAR
              </span>
              <span className="text-xs text-muted-foreground">
                ≈ {Math.round(inaction.perDaySar).toLocaleString()} / day
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{next.headline_en}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={next.verdict === "do_now" ? "destructive" : "default"}
            onClick={() => onExecute?.(next.primary!)}
          >
            {tone.imperative_en}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onInvestigate?.(next.primary!)}
          >
            Investigate
          </Button>
        </div>

        {next.deferred.length > 0 && (
          <div className="border-t pt-3">
            <button
              type="button"
              onClick={() => setShowMore((s) => !s)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showMore ? "rotate-180" : ""}`}
              />
              {showMore ? "Hide" : "Show"} {next.deferred.length} deferred
            </button>
            {showMore && (
              <ul className="mt-2 space-y-1 text-xs">
                {next.deferred.map((d) => (
                  <li key={d.id} className="text-muted-foreground">
                    • {d.title_en}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
