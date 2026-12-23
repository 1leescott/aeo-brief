"use client";

import { useState, type ReactNode } from "react";
import { BriefActions, PrintBriefActions } from "@/components/BriefActions";

export function ViewShell({
  domain,
  plain,
  technical,
  plainMarkdown,
  technicalMarkdown,
  printMode = false,
  initialMode = "plain",
}: {
  domain: string;
  plain: ReactNode;
  technical: ReactNode;
  plainMarkdown: string;
  technicalMarkdown: string;
  printMode?: boolean;
  initialMode?: "plain" | "technical";
}) {
  const [mode, setMode] = useState<"plain" | "technical">(initialMode);
  const markdown = mode === "plain" ? plainMarkdown : technicalMarkdown;
  const printHref = `/brief/${encodeURIComponent(domain)}${mode === "technical" ? "?view=technical" : ""}`;

  function choose(next: "plain" | "technical") {
    setMode(next);
    if (printMode && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "technical") url.searchParams.set("view", "technical");
      else url.searchParams.delete("view");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  return (
    <>
      <div className="view-toggle no-print" role="group" aria-label="Brief view">
        <button type="button" className={mode === "plain" ? "active" : ""} onClick={() => choose("plain")}>
          Plain English
        </button>
        <button
          type="button"
          className={mode === "technical" ? "active" : ""}
          onClick={() => choose("technical")}
          title="Technical (for Web Developer)"
        >
          Technical
        </button>
      </div>
      {printMode ? (
        <PrintBriefActions domain={domain} markdown={markdown} />
      ) : (
        <BriefActions domain={domain} markdown={markdown} printHref={printHref} />
      )}
      {mode === "plain" ? plain : technical}
    </>
  );
}
