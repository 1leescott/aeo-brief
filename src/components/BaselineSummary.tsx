import { executiveBaseline } from "@/lib/baseline";
import type { AuditResult } from "@/lib/types";

export function BaselineSummary({ audit }: { audit: AuditResult }) {
  return (
    <section className="panel baseline-block">
      <h2>Executive baseline summary</h2>
      <p className="lede baseline-lede">First snapshot on file. Notes below come only from the fetched page and public files.</p>
      <div className="baseline-grid">
        {executiveBaseline(audit).map((block) => (
          <article className="fix" key={block.title}>
            <h3>
              {block.title}: {block.status}
            </h3>
            <p>{block.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
