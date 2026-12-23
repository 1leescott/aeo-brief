"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES, type BusinessType } from "@/lib/types";

export function AuditForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [niche, setNiche] = useState("");
  const [location, setLocation] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("general");
  const [checkSubpages, setCheckSubpages] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, businessName, niche, location, businessType, checkSubpages }),
      });
      const data = (await res.json()) as { error?: string; snapshotId?: string; domain?: string };
      if (!res.ok || !data.snapshotId) {
        setError(data.error || "Audit failed.");
        return;
      }
      router.push(`/snapshots/${data.snapshotId}`);
      router.refresh();
    } catch {
      setError("The audit request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="form-grid">
        <div className="full">
          <label htmlFor="url">Public URL</label>
          <input
            id="url"
            name="url"
            required
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoComplete="url"
          />
        </div>
        <div>
          <label htmlFor="business">Business name (optional)</label>
          <input id="business" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="business-type">Business type (optional)</label>
          <select
            id="business-type"
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value as BusinessType)}
          >
            {BUSINESS_TYPES.map((type) => (
              <option key={type} value={type}>
                {BUSINESS_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="niche">Niche (optional)</label>
          <input id="niche" value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="family dentistry" />
        </div>
        <div>
          <label htmlFor="location">Target location / city (optional)</label>
          <input id="location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Portland, OR" />
        </div>
        <div className="full check-row">
          <input
            id="check-subpages"
            type="checkbox"
            checked={checkSubpages}
            onChange={(e) => setCheckSubpages(e.target.checked)}
          />
          <label htmlFor="check-subpages">Also check up to 5 key subpages</label>
        </div>
      </div>
      <div className="row-actions">
        <button type="submit" disabled={busy}>
          {busy ? "Fetching live files…" : "Run live audit"}
        </button>
      </div>
      {error ? <p className="error">{error}</p> : null}
    </form>
  );
}
