import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditReport } from "@/components/AuditReport";
import { LocalTime } from "@/components/LocalTime";
import { Masthead } from "@/components/Masthead";
import { OwnerBrief } from "@/components/OwnerBrief";
import { ViewShell } from "@/components/ViewShell";
import { decisionBriefMarkdown, latestPair } from "@/lib/brief";
import { buildChangeBrief } from "@/lib/diff";
import { buildPlainBrief, plainBriefMarkdown } from "@/lib/plain-english";
import { getQuestionsForView, getSnapshot, snapshotsForDomain } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function SnapshotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const workspaceId = await getWorkspaceId();
  const snap = await getSnapshot(workspaceId, id);
  if (!snap) notFound();
  const snaps = await snapshotsForDomain(workspaceId, snap.domain);
  const latest = snaps[snaps.length - 1] ?? snap;
  const pair = latestPair(snaps);
  const viewingLatest = snap.id === latest.id;
  const brief = viewingLatest && pair ? buildChangeBrief(pair.earlier, pair.later) : null;
  const previous = viewingLatest ? pair?.earlier ?? null : null;
  const questions = await getQuestionsForView(workspaceId, snap.domain);
  const technicalMarkdown = decisionBriefMarkdown({
    domain: snap.domain,
    latest: snap,
    previous,
    brief,
    questions,
  });
  const plainMarkdown = plainBriefMarkdown({
    domain: snap.domain,
    latest: snap,
    previous,
    brief,
    questions,
  });
  const plain = buildPlainBrief(snap.audit, brief, snaps[0]?.id === snap.id);

  return (
    <>
      <Masthead compact />
      <main className="wrap">
        <section className="panel">
          <div className="kicker">{snap.domain}</div>
          <h2 style={{ fontFamily: "var(--font-display), Newsreader, serif", fontSize: "2rem" }}>
            {snap.business_name || snap.domain}
          </h2>
          <p className="meta">
            Snapshot · <LocalTime iso={snap.audited_at} />
          </p>
          {snap.is_example ? (
            <p>
              <span className="badge badge-example">Example Data</span>
            </p>
          ) : null}
          <p className="navline">
            <Link href="/">Workspace</Link>
            <Link href={`/domains/${encodeURIComponent(snap.domain)}`}>Domain history and change brief</Link>
          </p>
          <p className="brief-scope">
            Based on a live check of your website&apos;s public pages and search settings—not estimated traffic or paid ad data.
          </p>
        </section>
        <ViewShell
          domain={snap.domain}
          plainMarkdown={plainMarkdown}
          technicalMarkdown={technicalMarkdown}
          plain={<OwnerBrief brief={plain} />}
          technical={
            <section className="panel">
              <AuditReport audit={snap.audit} example={snap.is_example} />
            </section>
          }
        />
      </main>
    </>
  );
}
