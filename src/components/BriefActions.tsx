"use client";

import { useState } from "react";
import { localizeMarkdownTimestamps } from "@/lib/time";

export function BriefActions({
  domain,
  markdown,
  showBack = false,
  printHref,
}: {
  domain: string;
  markdown: string;
  showBack?: boolean;
  printHref?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(localizeMarkdownTimestamps(markdown));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="row-actions no-print">
      {showBack ? (
        <a className="btn btn-ghost" href={`/domains/${encodeURIComponent(domain)}`}>
          Back to domain
        </a>
      ) : null}
      <a className="btn" href={printHref ?? `/brief/${encodeURIComponent(domain)}`}>
        Print / Save PDF
      </a>
      <button type="button" className="btn-ghost" onClick={copy}>
        {copied ? "Copied" : "Copy Markdown"}
      </button>
    </div>
  );
}

export function PrintBriefActions({ domain, markdown }: { domain: string; markdown: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(localizeMarkdownTimestamps(markdown));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="row-actions no-print">
      <a className="btn btn-ghost" href={`/domains/${encodeURIComponent(domain)}`}>
        Back to domain
      </a>
      <button type="button" onClick={() => window.print()}>
        Print / Save PDF
      </button>
      <button type="button" className="btn-ghost" onClick={copy}>
        {copied ? "Copied" : "Copy Markdown"}
      </button>
    </div>
  );
}
