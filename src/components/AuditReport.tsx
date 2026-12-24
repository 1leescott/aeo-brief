import { FixCard } from "@/components/FixCard";
import { SubpageTable } from "@/components/SubpageTable";
import { SummaryGrid } from "@/components/SummaryGrid";
import type { AuditResult, BotClass } from "@/lib/types";

function klassLabel(value: BotClass): string {
  if (value === "search") return "Traditional search";
  if (value === "ai_retrieval") return "AI retrieval";
  return "AI training";
}

export function AuditReport({ audit, example }: { audit: AuditResult; example?: boolean }) {
  return (
    <div className="pillars">
      {example ? (
        <p className="note">
          <span className="badge badge-example">Example Data</span> This snapshot is a labeled sample for Harbor & Pine
          Dental. It was not fetched live.
        </p>
      ) : null}

      <section className="section">
        <h2>At a glance</h2>
        <SummaryGrid audit={audit} />
      </section>

      <section className="section">
        <h2>1. Crawler and AI access</h2>
        <p className="scroll-hint">Swipe the table sideways to see the full URL.</p>
        <div className="table-wrap">
          <table>
            <tbody>
              <tr><th>Requested URL</th><td className="mono">{audit.input.url}</td></tr>
              <tr><th>Final URL</th><td className="mono">{audit.page.finalUrl ?? "—"}</td></tr>
              <tr><th>HTTP status</th><td>{audit.page.status ?? audit.page.error ?? "—"}</td></tr>
              <tr><th>HTTPS</th><td>{audit.page.https ? "Yes" : "No"}</td></tr>
              <tr><th>Canonical</th><td className="mono">{audit.page.canonical ?? "None declared"}</td></tr>
              <tr><th>robots.txt</th><td>{audit.robots.present ? "Readable" : `Not read (HTTP ${audit.robots.fetch.status ?? "error"})`}</td></tr>
              <tr><th>sitemap</th><td>{audit.sitemap.present ? `${audit.sitemap.urlCount ?? "?"} URLs counted` : "Not found"}</td></tr>
              <tr>
                <th>llms.txt</th>
                <td>
                  {audit.llmsTxt.present ? "Present" : "Absent"} — optional, unproven informational signal, not a pass/fail item.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {audit.page.note ? <p className="note" style={{ marginTop: 10 }}>{audit.page.note}</p> : null}
        {audit.page.error ? <p className="error">{audit.page.error}</p> : null}

        <h3 style={{ marginTop: 16, fontFamily: "var(--font-display), Newsreader, serif" }}>Crawler matrix</h3>
        <p className="lede" style={{ marginBottom: 8 }}>
          Search crawlers, AI retrieval crawlers, and AI training crawlers are listed in separate groups. Blocking a training crawler is a policy choice.
        </p>
        {!audit.robots.present && audit.robots.fetch.status === 404 ? (
          <p className="note" style={{ marginBottom: 8 }}>
            robots.txt returned HTTP 404. With no robots.txt, the robots standard treats crawlers as allowed by default. That is not the same as an explicit Allow rule.
          </p>
        ) : null}
        {!audit.robots.present && audit.robots.fetch.status !== 404 ? (
          <p className="note" style={{ marginBottom: 8 }}>
            robots.txt could not be read, so bot access is marked unknown rather than guessed.
          </p>
        ) : null}
        <p className="scroll-hint">Swipe the table sideways to see access and the matched rule.</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bot</th>
                <th>Class</th>
                <th>Access</th>
                <th>Matched rule</th>
              </tr>
            </thead>
            <tbody>
              {(["search", "ai_retrieval", "ai_training"] as BotClass[]).flatMap((klass) => [
                <tr key={`${klass}-head`} className="group-row">
                  <td colSpan={4}>{klassLabel(klass)}</td>
                </tr>,
                ...audit.robots.bots
                  .filter((bot) => bot.class === klass)
                  .map((bot) => (
                    <tr key={bot.name}>
                      <td>
                        <div>{bot.name}</div>
                        <div className="meta">{bot.purpose}</div>
                      </td>
                      <td>{klassLabel(bot.class)}</td>
                      <td className={`status-${bot.status}`}>
                        {!audit.robots.present && audit.robots.fetch.status === 404 && bot.status === "allowed"
                          ? "allowed by default"
                          : bot.status}
                      </td>
                      <td className="mono">{bot.matchedRule ?? "—"}</td>
                    </tr>
                  )),
              ])}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2>2. Structured data and entity clarity</h2>
        {!audit.page.htmlParsed ? (
          <p>The homepage could not be read, so structured business details could not be checked.</p>
        ) : (
          <>
        <p>JSON-LD blocks: {audit.structuredData.jsonLdBlockCount}. Invalid blocks: {audit.structuredData.invalidJsonLdCount}.</p>
        <p>Types: {audit.structuredData.types.join(", ") || "none"}</p>
        {audit.structuredData.missingFields.length ? (
          <p>Missing high-value fields: {audit.structuredData.missingFields.join(", ")}</p>
        ) : (
          <p>No missing high-value fields were flagged on parsed entities.</p>
        )}
        {audit.structuredData.nameInconsistencies.length ? (
          <ul>
            {audit.structuredData.nameInconsistencies.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p>No entity-name inconsistencies were flagged.</p>
        )}
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table>
            <thead>
              <tr><th>Signal</th><th>Value</th></tr>
            </thead>
            <tbody>
              {audit.structuredData.nameSignals.length === 0 ? (
                <tr><td colSpan={2}>No name signals parsed.</td></tr>
              ) : (
                audit.structuredData.nameSignals.map((s, i) => (
                  <tr key={`${s.source}-${i}`}><td>{s.source}</td><td>{s.value}</td></tr>
                ))
              )}
            </tbody>
          </table>
        </div>
          </>
        )}
      </section>

      <section className="section">
        <h2>3. Answer-first content and citability</h2>
        {!audit.page.htmlParsed ? (
          <p>The homepage could not be read, so the title, headings, and page facts could not be checked.</p>
        ) : (
        <div className="table-wrap">
          <table>
            <tbody>
              <tr><th>Title</th><td>{audit.page.title ?? "—"} ({audit.content.titleLength ?? "—"} chars)</td></tr>
              <tr><th>Meta description</th><td>{audit.page.metaDescription ?? "—"} ({audit.content.descriptionLength ?? "—"} chars)</td></tr>
              <tr><th>H1</th><td>{audit.content.h1.join(" · ") || "None"}</td></tr>
              <tr><th>H2</th><td>{audit.content.h2.join(" · ") || "None"}</td></tr>
              <tr><th>Question-style headings</th><td>{audit.content.questionHeadings.join(" · ") || "None"}</td></tr>
              <tr><th>FAQ signals</th><td>{audit.content.faqPresent ? "Present" : "Not detected"}</td></tr>
              <tr>
                <th>Images</th>
                <td>
                  {audit.content.images.total} total · {audit.content.images.missingAlt} missing alt · {audit.content.images.emptyAlt} empty alt · {audit.content.images.boilerplateAlt} boilerplate alt
                </td>
              </tr>
              <tr>
                <th>Facts in text</th>
                <td>
                  hours {audit.content.facts.hours ? "yes" : "no"} · phone {audit.content.facts.phone ? "yes" : "no"} · address {audit.content.facts.address ? "yes" : "no"} · pricing {audit.content.facts.pricing ? "yes" : "no"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        )}
      </section>

      <section className="section">
        <h2>Key subpages checked</h2>
        <SubpageTable audit={audit} />
      </section>

      <section className="section">
        <h2>4. Top priority fixes</h2>
        {audit.priorityFixes.length === 0 ? (
          <p>No ranked fixes were generated from the current findings.</p>
        ) : (
          audit.priorityFixes.map((fix) => <FixCard fix={fix} key={fix.rank} />)
        )}
      </section>
    </div>
  );
}
