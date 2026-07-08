import { AlertTriangle, CheckCircle2, FileWarning, XCircle } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { REQUIRED_FIELD_LABELS, type RequiredField } from "@/lib/strict-validation";

export interface RejectedFile {
  fileName: string;
  detected: Record<RequiredField, string | null>;
  missing: RequiredField[];
  allColumns: string[];
}

export function DataRequirementGuide({
  open, onOpenChange, rejected, onAcknowledge,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  rejected: RejectedFile[];
  onAcknowledge: () => void;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning" />
            {ar ? "متطلبات البيانات للتحليل المالي" : "Data Requirements for Profitability Analysis"}
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            {ar
              ? "لحساب معدل الإنفاق اليومي وربحية القائمة، يحتاج نظام التحليل إلى عمودي تكلفة البضاعة المباعة (COGS) وتكاليف الشراء في كل ملف يتم رفعه. هذا حدّ صارم لضمان قرارات بقاء دقيقة."
              : "To calculate your daily burn rate and menu profitability, we need both COGS and Procurement Cost columns on every file. This is a strict guardrail — partial data leads to misleading survival decisions."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card/40 p-4 space-y-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              {ar ? "الحقول المطلوبة" : "Required Fields"}
            </div>
            {(Object.keys(REQUIRED_FIELD_LABELS) as RequiredField[]).map((field) => {
              const meta = REQUIRED_FIELD_LABELS[field];
              return (
                <div key={field} className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span>•</span>
                    <span>{ar ? meta.ar : meta.en}</span>
                  </div>
                  <div className="text-xs text-muted-foreground ps-4">
                    {ar ? "أسماء الأعمدة المقبولة: " : "Accepted column names: "}
                    <span className="font-mono">{meta.aliases.slice(0, 5).join(", ")}…</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
              {ar ? "الملفات المرفوضة" : "Rejected Files"}
            </div>
            <div className="max-h-64 overflow-auto space-y-3">
              {rejected.map((rf, i) => (
                <div key={i} className="rounded-lg border border-destructive/30 bg-destructive/[0.04] p-3 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <FileWarning className="h-4 w-4 text-destructive shrink-0" />
                    <span className="truncate">{rf.fileName}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(Object.keys(REQUIRED_FIELD_LABELS) as RequiredField[]).map((f) => {
                      const has = !!rf.detected[f];
                      return (
                        <div key={f} className="flex items-center gap-1.5">
                          {has
                            ? <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                            : <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />}
                          <span className={has ? "text-muted-foreground" : "text-destructive font-medium"}>
                            {ar ? REQUIRED_FIELD_LABELS[f].ar : REQUIRED_FIELD_LABELS[f].en}
                          </span>
                          {has && <span className="text-muted-foreground font-mono truncate">→ {rf.detected[f]}</span>}
                        </div>
                      );
                    })}
                  </div>
                  {rf.allColumns.length > 0 && (
                    <div className="text-[10px] text-muted-foreground">
                      <span className="uppercase tracking-wider me-1">{ar ? "الأعمدة الموجودة:" : "Columns found:"}</span>
                      {rf.allColumns.slice(0, 12).map((c) => (
                        <Badge key={c} variant="outline" className="me-1 mb-1 font-mono text-[10px] py-0">{c}</Badge>
                      ))}
                      {rf.allColumns.length > 12 && <span>+{rf.allColumns.length - 12}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-warning/30 bg-warning/[0.04] p-3 text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">
              {ar ? "ماذا تفعل الآن؟ " : "What to do now: "}
            </strong>
            {ar
              ? "افتح ملف الإكسل، أعد تسمية الأعمدة باستخدام أحد الأسماء المقبولة أعلاه، ثم أعد الرفع. النظام يطابق أكثر من 20 اسم عمود بالعربية والإنجليزية."
              : "Open the spreadsheet, rename columns to one of the accepted names above, and re-upload. The detector matches 20+ AR/EN aliases automatically."}
          </div>
        </div>

        <DialogFooter>
          <Button onClick={onAcknowledge}>
            {ar ? "فهمت — سأعيد رفع الملفات" : "Got it — I'll fix the files"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
