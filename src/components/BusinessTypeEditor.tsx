"use client";

import { useState } from "react";
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES, type BusinessType } from "@/lib/types";

export function BusinessTypeEditor({
  domain,
  initial,
}: {
  domain: string;
  initial: BusinessType;
}) {
  const [value, setValue] = useState<BusinessType>(initial);
  const [status, setStatus] = useState<string | null>(null);

  async function save(next: BusinessType) {
    setValue(next);
    setStatus("Saving…");
    const res = await fetch("/api/domain-settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ domain, businessType: next }),
    });
    setStatus(res.ok ? "Saved. Untouched starter questions were updated to match." : "Could not save.");
    if (res.ok) window.location.reload();
  }

  return (
    <div style={{ marginTop: 12, maxWidth: 360 }}>
      <label htmlFor="domain-business-type">Business type</label>
      <select
        id="domain-business-type"
        value={value}
        onChange={(e) => save(e.target.value as BusinessType)}
      >
        {BUSINESS_TYPES.map((type) => (
          <option key={type} value={type}>
            {BUSINESS_TYPE_LABELS[type]}
          </option>
        ))}
      </select>
      {status ? <p className="save-status">{status}</p> : null}
    </div>
  );
}
