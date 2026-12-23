import Link from "next/link";
import { AuditForm } from "@/components/AuditForm";
import { LocalTime } from "@/components/LocalTime";
import { Masthead } from "@/components/Masthead";
import { EXAMPLE_DOMAIN } from "@/lib/example-data";
import { listDomains } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const workspaceId = await getWorkspaceId();
  const domains = await listDomains(workspaceId);

  return (
    <>
      <Masthead />
      <main className="wrap">
        <section className="panel">
          <h2>Live URL audit</h2>
          <p className="lede" style={{ marginBottom: 14 }}>
            Enter a public URL. Optional business details help the entity-name check and the buyer-question worksheet.
          </p>
          <AuditForm />
        </section>

        <section className="panel">
          <h2>Workspace</h2>
          <p className="lede" style={{ marginBottom: 10 }}>
            Snapshots persist on the server for this browser workspace. The sample pair is labeled Example Data.
          </p>
          <div className="domain-list">
            {domains.map((d) => (
              <Link className="domain-row" key={d.domain} href={`/domains/${encodeURIComponent(d.domain)}`}>
                <div>
                  <strong>{d.businessName || d.domain}</strong>
                  <div className="meta">{d.domain}</div>
                </div>
                <div className="meta">
                  {d.isExample || d.domain === EXAMPLE_DOMAIN ? (
                    <span className="badge badge-example">Example Data</span>
                  ) : null}{" "}
                  {d.count} snapshot{d.count === 1 ? "" : "s"} · <LocalTime iso={d.latestAt} mode="date" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <footer className="site-foot">
        <div className="wrap">
          Fetches are limited to public http/https hosts. Private and loopback addresses are refused. Timeouts and 403
          responses are recorded as status notes.
        </div>
      </footer>
    </>
  );
}
