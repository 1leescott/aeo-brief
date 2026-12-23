import type { PriorityFix } from "@/lib/types";

export function FixCard({ fix }: { fix: PriorityFix }) {
  return (
    <article className="fix">
      <div className="fix-top">
        <h3>
          {fix.rank}. {fix.title}
        </h3>
        <span className={`effort effort-${fix.effort}`}>{fix.effort}</span>
      </div>
      <p>
        <strong>Impact.</strong> {fix.impact}
      </p>
      <p>
        <strong>Fix.</strong> {fix.exactFix}
      </p>
      <p>
        <strong>Evidence.</strong> {fix.evidence}
      </p>
    </article>
  );
}
