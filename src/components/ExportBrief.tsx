"use client";

import { useState } from "react";
import { BriefActions } from "@/components/BriefActions";
import { localizeMarkdownTimestamps } from "@/lib/time";
import { useEffect } from "react";

export function ExportBrief({
  domain,
  plainMarkdown,
  technicalMarkdown,
}: {
  domain: string;
  plainMarkdown: string;
  technicalMarkdown: string;
}) {
  const [mode, setMode] = useState<"plain" | "technical">("plain");
  const markdown = mode === "plain" ? plainMarkdown : technicalMarkdown;
  const [text, setText] = useState(markdown);

  useEffect(() => {
    setText(localizeMarkdownTimestamps(markdown));
  }, [markdown]);

  return (
    <section className="section">
      <h2>Export decision brief</h2>
      <p className="lede">Plain English is the owner brief. Technical keeps the exact developer evidence.</p>
      <div className="view-toggle" role="group" aria-label="Brief view">
        <button type="button" className={mode === "plain" ? "active" : ""} onClick={() => setMode("plain")}>
          Plain English
        </button>
        <button type="button" className={mode === "technical" ? "active" : ""} onClick={() => setMode("technical")}>
          Technical
        </button>
      </div>
      <BriefActions domain={domain} markdown={markdown} />
      <pre className="brief" style={{ marginTop: 12 }}>{text}</pre>
    </section>
  );
}
