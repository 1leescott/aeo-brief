import { LocalTime } from "@/components/LocalTime";
import { changeBriefSummary } from "@/lib/brief-view";
import type { ChangeBrief, ChangeItem } from "@/lib/types";

function List({ title, items }: { title: string; items: ChangeItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="change-group">
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={`${item.area}-${i}`}>
            <strong>{item.area}.</strong> {item.summary}
            <div className="meta">
              {item.before} → {item.after}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChangeBriefView({ brief, heading = "Change brief" }: { brief: ChangeBrief; heading?: string }) {
  const summary = changeBriefSummary(brief);
  return (
    <section className="section change-brief">
      <h2>{heading}</h2>
      {brief.isExample ? (
        <p className="note" style={{ marginBottom: 8 }}>
          <span className="badge badge-example">Example Data</span> Comparing two dated sample snapshots.
        </p>
      ) : null}
      <p className="meta">
        <LocalTime iso={brief.earlierAt} /> → <LocalTime iso={brief.laterAt} />
      </p>
      {summary ? <p className="change-summary">{summary}</p> : null}
      <List title="Improved" items={brief.improved} />
      <List title="Regressed" items={brief.regressed} />
      <List title="Other changes" items={brief.changed} />
    </section>
  );
}
