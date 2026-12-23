import type { PlainBrief } from "@/lib/plain-english";

export function OwnerBrief({ brief }: { brief: PlainBrief }) {
  return (
    <div className="owner-brief">
      <section className="panel bottom-line">
        <h2>Bottom line</h2>
        <p>{brief.bottomLine[0]}</p>
        <p>{brief.bottomLine[1]}</p>
      </section>

      {brief.changeNote ? (
        <section className="panel">
          <h2>What changed</h2>
          <p>{brief.changeNote}</p>
        </section>
      ) : brief.firstCheck ? (
        <section className="panel">
          <h2>First check</h2>
          <p>This is the first saved check for this website.</p>
        </section>
      ) : null}

      <section className="panel">
        <h2>Search readiness</h2>
        <div className="ready-list">
          {brief.checklist.map((item) => (
            <article className="ready-item" key={item.label}>
              <div className="ready-top">
                <h3>{item.label}</h3>
                <span className={`pill pill-${item.badge === "Good" ? "pass" : item.badge === "Blocked" ? "fail" : "warn"}`}>
                  {item.badge}
                </span>
              </div>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {brief.pages.length ? (
        <section className="panel">
          <h2>Key pages</h2>
          {brief.pageSummary ? <p className="lede subpage-note">{brief.pageSummary}</p> : null}
          <p className="scroll-hint">Swipe the table sideways to see the note.</p>
          <div className="table-wrap">
            <table className="subpage-table compact">
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Status</th>
                  <th>Title</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {brief.pages.map((page) => (
                  <tr key={page.path}>
                    <td className="mono">{page.path}</td>
                    <td>{page.status}</td>
                    <td>{page.title}</td>
                    <td>{page.issue ? <span className="pill pill-warn">{page.note}</span> : page.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="panel fixes-block">
        <h2>Top fixes</h2>
        {brief.fixes.length === 0 ? (
          <p>No cleanup items were ranked from this check.</p>
        ) : (
          brief.fixes.map((fix) => (
            <article className="fix" key={fix.rank}>
              <div className="fix-top">
                <h3>
                  {fix.rank}. {fix.headline}
                </h3>
                <span className="effort">{fix.badge}</span>
              </div>
              <p>
                <strong>What we found.</strong> {fix.found}
              </p>
              <p>
                <strong>Why it matters.</strong> {fix.why}
              </p>
              <p>
                <strong>What to do.</strong> {fix.todo}
              </p>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
