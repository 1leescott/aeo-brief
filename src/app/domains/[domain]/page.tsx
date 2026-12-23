import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditReport } from "@/components/AuditReport";
import { BaselineSummary } from "@/components/BaselineSummary";
import { BusinessTypeEditor } from "@/components/BusinessTypeEditor";
import { BuyerWorksheet } from "@/components/BuyerWorksheet";
import { ChangeBriefView } from "@/components/ChangeBriefView";
import { ExportBrief } from "@/components/ExportBrief";
import { LocalTime } from "@/components/LocalTime";
import { Masthead } from "@/components/Masthead";
import { decisionBriefMarkdown, latestPair } from "@/lib/brief";
import { plainBriefMarkdown } from "@/lib/plain-english";
import { buildChangeBrief } from "@/lib/diff";
import { EXAMPLE_DOMAIN } from "@/lib/example-data";
import { parseBusinessType } from "@/lib/questions";
import { getDomainBusinessType, getQuestionsForView, snapshotsForDomain } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function DomainPage({ params }: { params: Promise<{ domain: string }> }) {
  const { domain: raw } = await params;
  const domain = decodeURIComponent(raw).toLowerCase();
  const workspaceId = await getWorkspaceId();
  const snaps = await snapshotsForDomain(workspaceId, domain);
  if (snaps.length === 0) notFound();
  const latest = snaps[snaps.length - 1];
  const pair = latestPair(snaps);
  const brief = pair ? buildChangeBrief(pair.earlier, pair.later) : null;
  const questions = await getQuestionsForView(workspaceId, domain);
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
  const example = latest.is_example || domain === EXAMPLE_DOMAIN;
  const businessType = parseBusinessType(
    example ? "local_service" : await getDomainBusinessType(workspaceId, domain, latest.business_type),
  );

  return (
    <>
      <Masthead compact />
      <main className="wrap">
        <section className="panel">
          <div className="kicker">{domain}</div>
          <h2 style={{ fontFamily: "var(--font-display), Newsreader, serif", fontSize: "2rem" }}>
            {latest.business_name || domain}
          </h2>
          {example ? <p><span className="badge badge-example">Example Data</span></p> : null}
          <p className="navline">
            <Link href="/">Workspace</Link>
            <Link href={`/snapshots/${latest.id}`}>Latest snapshot</Link>
            <Link href={`/brief/${encodeURIComponent(domain)}`}>Print brief</Link>
          </p>
          {example ? null : <BusinessTypeEditor domain={domain} initial={businessType} />}
        </section>

        {brief ? (
          <div className="panel">
            <ChangeBriefView brief={brief} />
          </div>
        ) : (
          <BaselineSummary audit={latest.audit} />
        )}

        <section className="panel">
          <h2>Latest technical audit</h2>
          <p className="meta"><LocalTime iso={latest.audited_at} /> · {latest.url}</p>
          <AuditReport audit={latest.audit} example={example} />
        </section>

        <section className="panel">
          <h2>Snapshot history</h2>
          <p className="scroll-hint">Swipe the table sideways to see status and the open link.</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>URL</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {[...snaps].reverse().map((snap) => (
                  <tr key={snap.id}>
                    <td><LocalTime iso={snap.audited_at} /></td>
                    <td className="mono">{snap.url}</td>
                    <td>{snap.audit.page.status ?? snap.audit.page.error ?? "—"}</td>
                    <td><Link href={`/snapshots/${snap.id}`}>Open</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="panel">
          <BuyerWorksheet domain={domain} initial={questions} example={example} />
        </div>

        <div className="panel">
          <ExportBrief domain={domain} plainMarkdown={plainMarkdown} technicalMarkdown={technicalMarkdown} />
        </div>
      </main>
    </>
  );
}
