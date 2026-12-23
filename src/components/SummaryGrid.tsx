import { summaryCells } from "@/lib/brief-view";
import type { AuditResult } from "@/lib/types";

export function SummaryGrid({ audit }: { audit: AuditResult }) {
  return (
    <div className="summary-grid">
      {summaryCells(audit).map((cell) => (
        <article className={`summary-cell tone-${cell.tone}`} key={cell.label}>
          <div className="summary-label">{cell.label}</div>
          <p className="summary-value">{cell.value}</p>
          <span className={`pill pill-${cell.tone}`}>{cell.indicator}</span>
        </article>
      ))}
    </div>
  );
}
