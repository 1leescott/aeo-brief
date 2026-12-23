import { executiveBaseline } from "./baseline";
import { changeBriefSummary, subpageNote } from "./brief-view";
import type { AuditResult, BuyerQuestion, ChangeBrief, SnapshotRow } from "./types";

export function checkedQuestions(questions: BuyerQuestion[]): BuyerQuestion[] {
  return questions.filter((q) => q.readiness !== "Not Checked");
}

export function decisionBriefMarkdown(args: {
  domain: string;
  latest: SnapshotRow;
  previous: SnapshotRow | null;
  brief: ChangeBrief | null;
  questions: BuyerQuestion[];
}): string {
  const { domain, latest, previous, brief, questions } = args;
  const a = latest.audit;
  const lines: string[] = [];
  lines.push(`# Decision brief: ${latest.business_name || domain}`);
  lines.push("");
  lines.push(`Domain: ${domain}`);
  lines.push(`Latest audit: ${latest.audited_at}${latest.is_example ? " · Example Data" : ""}`);
  if (previous) lines.push(`Compared with: ${previous.audited_at}`);
  lines.push(`URL: ${a.page.finalUrl || a.input.url}`);
  lines.push("");
  lines.push("This brief uses live technical fetches and operator notes. It does not include AI mention counts, rankings, or traffic estimates.");
  lines.push("");

  if (!brief) {
    lines.push("## Executive baseline summary");
    lines.push("");
    lines.push("This is the first snapshot on file. The notes below come only from the fetched page and public files.");
    lines.push("");
    for (const block of executiveBaseline(a)) {
      lines.push(`### ${block.title}: ${block.status}`);
      lines.push(block.detail);
      lines.push("");
    }
  } else {
    lines.push("## What changed");
    lines.push("");
    const summary = changeBriefSummary(brief);
    if (summary) lines.push(summary);
    if (brief.improved.length) {
      lines.push("### Improved");
      for (const item of brief.improved) lines.push(`- ${item.area}: ${item.summary}`);
    }
    if (brief.regressed.length) {
      lines.push("### Regressed");
      for (const item of brief.regressed) lines.push(`- ${item.area}: ${item.summary}`);
    }
    if (brief.changed.length) {
      if (summary || brief.improved.length || brief.regressed.length) lines.push("");
      lines.push("### Other changes");
      for (const item of brief.changed) lines.push(`- ${item.area}: ${item.summary}`);
    }
    lines.push("");
  }

  lines.push("## What matters now");
  lines.push("");
  lines.push(`- Page status: ${a.page.status ?? a.page.error ?? "unknown"}${a.page.https ? ", HTTPS" : ", not HTTPS"}`);
  const retrieval = a.robots.bots.filter((b) => b.class === "ai_retrieval");
  const training = a.robots.bots.filter((b) => b.class === "ai_training");
  const search = a.robots.bots.filter((b) => b.class === "search");
  lines.push(`- Search crawlers: ${search.map((b) => `${b.name} ${b.status}`).join("; ")}`);
  lines.push(`- AI retrieval crawlers: ${retrieval.map((b) => `${b.name} ${b.status}`).join("; ")}`);
  lines.push(`- AI training crawlers: ${training.map((b) => `${b.name} ${b.status}`).join("; ")}`);
  lines.push(`- JSON-LD types: ${a.structuredData.types.join(", ") || "none"}`);
  lines.push(`- llms.txt: ${a.llmsTxt.present ? "present" : "absent"} (optional, unproven)`);
  if (a.subpages?.checked.length) {
    lines.push(`- Key subpages checked: ${a.subpages.checked.length}`);
    for (const page of a.subpages.checked) {
      lines.push(
        `  - ${page.url} · HTTP ${page.status ?? page.error ?? "unknown"} · ${page.title ?? "no title"} · ${subpageNote(page)}`,
      );
    }
  }
  lines.push("");
  lines.push("## Top fixes");
  lines.push("");
  for (const fix of a.priorityFixes) {
    lines.push(`### ${fix.rank}. ${fix.title} (${fix.effort} effort)`);
    lines.push(`Impact: ${fix.impact}`);
    lines.push(`Fix: ${fix.exactFix}`);
    lines.push(`Evidence: ${fix.evidence}`);
    lines.push("");
  }

  const reviewed = checkedQuestions(questions);
  if (reviewed.length) {
    lines.push("## Buyer-question readiness (manual)");
    lines.push("");
    lines.push("These rows are operator checks. They are not automated technical findings. Unchecked questions are omitted.");
    lines.push("");
    for (const q of reviewed) {
      lines.push(`- [${q.readiness}] ${q.question}${q.notes ? ` — ${q.notes}` : ""}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function latestPair(snaps: SnapshotRow[]): { earlier: SnapshotRow; later: SnapshotRow } | null {
  if (snaps.length < 2) return null;
  return { earlier: snaps[snaps.length - 2], later: snaps[snaps.length - 1] };
}

export function summarizeAudit(audit: AuditResult): string {
  return `${audit.domain} · HTTP ${audit.page.status ?? "error"} · ${audit.priorityFixes.length} priority fixes`;
}
