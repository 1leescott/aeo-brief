import { notFound } from "next/navigation";
import { AuditReport } from "@/components/AuditReport";
import { BaselineSummary } from "@/components/BaselineSummary";
import { ChangeBriefView } from "@/components/ChangeBriefView";
import { FixCard } from "@/components/FixCard";
import { LocalTime } from "@/components/LocalTime";
import { Masthead } from "@/components/Masthead";
import { OwnerBrief } from "@/components/OwnerBrief";
import { SubpageTable } from "@/components/SubpageTable";
import { SummaryGrid } from "@/components/SummaryGrid";
import { ViewShell } from "@/components/ViewShell";
import { checkedQuestions, decisionBriefMarkdown, latestPair } from "@/lib/brief";
import { buildChangeBrief } from "@/lib/diff";
import { buildPlainBrief, plainBriefMarkdown } from "@/lib/plain-english";
import { getQuestionsForView, snapshotsForDomain } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function BriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { domain: raw } = await params;
  const { view } = await searchParams;
  const domain = decodeURIComponent(raw).toLowerCase();
  const initialMode = view === "technical" ? "technical" : "plain";
  const workspaceId = await getWorkspaceId();
  const snaps = await snapshotsForDomain(workspaceId, domain);
  if (snaps.length === 0) notFound();
  const latest = snaps[snaps.length - 1];
  const pair = latestPair(snaps);
  const brief = pair ? buildChangeBrief(pair.earlier, pair.later) : null;
  const questions = await getQuestionsForView(workspaceId, domain);
  const reviewed = checkedQuestions(questions);
  const audit = latest.audit;
  const technicalMarkdown = decisionBriefMarkdown({
    domain,
    latest,
    previous: pair?.earlier ?? null,
    brief,
    questions,
  });
  const plainMarkdown = plainBriefMarkdown({
    domain,
    latest,
    previous: pair?.earlier ?? null,
    brief,
    questions,
  });
  const plain = buildPlainBrief(audit, brief, snaps.length === 1);

  const header = (scope: string) => (
    <header className="brief-header">
      {latest.is_example ? (
        <p>
          <span className="badge badge-example">Example Data</span>
        </p>
      ) : null}
      <div className="kicker">Decision brief</div>
      <h1>{latest.business_name || domain}</h1>
      <p className="meta">
        {domain} · <LocalTime iso={latest.audited_at} />
        {pair ? (
          <>
            {" "}
            · prior <LocalTime iso={pair.earlier.audited_at} />
          </>
        ) : null}
      </p>
      <p className="brief-scope">{scope}</p>
    </header>
  );

  return (
    <>
      <div className="no-print">
        <Masthead compact />
      </div>
      <main className="wrap brief-print">
        <ViewShell
          domain={domain}
          printMode
          initialMode={initialMode}
          plainMarkdown={plainMarkdown}
          technicalMarkdown={technicalMarkdown}
          plain={
            <>
              {header(
                "Based on a live check of your website's public pages and search settings—not estimated traffic or paid ad data.",
              )}
              <OwnerBrief brief={plain} />
              {reviewed.length ? (
                <section className="panel">
                  <h2>Questions you checked</h2>
                  <ul>
                    {reviewed.map((q) => (
                      <li key={q.id}>
                        [{q.readiness}] {q.question}
                        {q.notes ? ` — ${q.notes}` : ""}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          }
          technical={
            <>
              {header(
                "Live technical fetches and operator notes only. No AI mention counts, rankings, or traffic estimates.",
              )}
              {!brief ? <BaselineSummary audit={audit} /> : <ChangeBriefView brief={brief} heading="What changed" />}
              <section className="panel">
                <h2>What matters now</h2>
                <SummaryGrid audit={audit} />
              </section>
              {audit.subpages?.checked.length ? (
                <section className="panel">
                  <h2>Key subpages checked</h2>
                  <SubpageTable audit={audit} compact />
                </section>
              ) : null}
              <section className="panel fixes-block">
                <h2>Top fixes</h2>
                {audit.priorityFixes.map((fix) => (
                  <FixCard fix={fix} key={fix.rank} />
                ))}
              </section>
              {reviewed.length ? (
                <section className="panel">
                  <h2>Buyer-question readiness (manual)</h2>
                  <ul>
                    {reviewed.map((q) => (
                      <li key={q.id}>
                        [{q.readiness}] {q.question}
                        {q.notes ? ` — ${q.notes}` : ""}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <div className="technical-appendix">
                <AuditReport audit={audit} example={latest.is_example} />
              </div>
            </>
          }
        />
      </main>
    </>
  );
}
