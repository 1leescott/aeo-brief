import { subpageNote, subpagePath } from "@/lib/brief-view";
import type { AuditResult } from "@/lib/types";

export function SubpageTable({ audit, compact = false }: { audit: AuditResult; compact?: boolean }) {
  const subpages = audit.subpages;
  if (!subpages) return <p>This snapshot was saved before subpage checks were added.</p>;
  if (!subpages.enabled) return <p>{subpages.note}</p>;
  if (subpages.checked.length === 0) return <p>{subpages.note || "No key subpages were checked."}</p>;

  return (
    <>
      {subpages.note ? <p className="lede subpage-note">{subpages.note}</p> : null}
      <p className="scroll-hint">Swipe the table sideways to see title and notes.</p>
      <div className="table-wrap">
        <table className={compact ? "subpage-table compact" : "subpage-table"}>
          <thead>
            <tr>
              <th>Path</th>
              <th>Status</th>
              <th>Title</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {subpages.checked.map((page) => (
              <tr key={page.url}>
                <td className="mono" title={page.url}>
                  {subpagePath(page.url)}
                </td>
                <td>{page.status ?? page.error ?? "—"}</td>
                <td>{page.title ?? "—"}</td>
                <td>
                  {page.duplicateTitle ? <span className="pill pill-warn">Duplicate title</span> : null}
                  {page.duplicateTitle ? " " : null}
                  {subpageNote(page, { includeDuplicateLabel: false })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
