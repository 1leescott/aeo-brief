"use client";

import { useState } from "react";
import type { BuyerQuestion } from "@/lib/types";
import { READINESS } from "@/lib/types";

export function BuyerWorksheet({
  domain,
  initial,
  example,
}: {
  domain: string;
  initial: BuyerQuestion[];
  example?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [statusById, setStatusById] = useState<Record<string, string>>({});

  async function save(row: BuyerQuestion) {
    setStatusById((prev) => ({ ...prev, [row.id]: "Saving…" }));
    const res = await fetch("/api/questions", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        domain,
        id: row.id,
        question: row.question,
        readiness: row.readiness,
        notes: row.notes,
      }),
    });
    setStatusById((prev) => ({ ...prev, [row.id]: res.ok ? "Saved." : "Could not save." }));
  }

  return (
    <section className="section">
      <h2>Buyer-readiness worksheet</h2>
      <p className="lede">
        Manual operator checks. These eight questions are separate from the automated technical audit and are never treated as verified crawl facts.
      </p>
      {example ? (
        <p className="note" style={{ margin: "10px 0" }}>
          <span className="badge badge-example">Example Data</span> Edits stay in your workspace copy of the sample worksheet.
        </p>
      ) : null}
      {rows.map((row, index) => (
        <div className="q-card" key={row.id}>
          <label htmlFor={`q-${row.id}`}>Question {row.position}</label>
          <input
            id={`q-${row.id}`}
            value={row.question}
            onChange={(e) => {
              const next = [...rows];
              next[index] = { ...row, question: e.target.value };
              setRows(next);
            }}
          />
          <label htmlFor={`r-${row.id}`}>Readiness</label>
          <select
            id={`r-${row.id}`}
            value={row.readiness}
            onChange={(e) => {
              const next = [...rows];
              next[index] = { ...row, readiness: e.target.value as BuyerQuestion["readiness"] };
              setRows(next);
            }}
          >
            {READINESS.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
          <label htmlFor={`n-${row.id}`}>Notes</label>
          <textarea
            id={`n-${row.id}`}
            value={row.notes}
            onChange={(e) => {
              const next = [...rows];
              next[index] = { ...row, notes: e.target.value };
              setRows(next);
            }}
          />
          <div className="row-actions">
            <button type="button" className="btn-ghost" onClick={() => save(rows[index])}>
              Save question {row.position}
            </button>
            {statusById[row.id] ? <span className="save-status">{statusById[row.id]}</span> : null}
          </div>
        </div>
      ))}
    </section>
  );
}
