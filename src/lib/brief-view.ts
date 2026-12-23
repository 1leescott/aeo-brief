import type { AuditResult, BotAccess, ChangeBrief, SubpageCheck } from "./types";

export type SummaryTone = "pass" | "warn" | "fail" | "neutral";

export type SummaryCell = {
  label: string;
  value: string;
  indicator: string;
  tone: SummaryTone;
};

function botLine(bots: BotAccess[]): string {
  return bots.map((bot) => `${bot.name} ${bot.status}`).join(" · ") || "none recorded";
}

function crawlerTone(bots: BotAccess[], blockedIsFail: boolean): { indicator: string; tone: SummaryTone } {
  if (bots.some((bot) => bot.status === "unknown")) return { indicator: "Unknown", tone: "warn" };
  if (bots.some((bot) => bot.status === "blocked" || bot.status === "partial")) {
    return blockedIsFail ? { indicator: "Blocked", tone: "fail" } : { indicator: "Policy", tone: "neutral" };
  }
  return { indicator: "Allowed", tone: "pass" };
}

export function summaryCells(audit: AuditResult): SummaryCell[] {
  const status = audit.page.status;
  const pageOk = Boolean(status && status >= 200 && status < 300 && audit.page.https && audit.page.htmlParsed);
  const pageTone: SummaryTone = !status || status >= 400 || audit.page.error ? "fail" : pageOk ? "pass" : "warn";
  const search = audit.robots.bots.filter((bot) => bot.class === "search");
  const retrieval = audit.robots.bots.filter((bot) => bot.class === "ai_retrieval");
  const training = audit.robots.bots.filter((bot) => bot.class === "ai_training");
  const searchTone = crawlerTone(search, true);
  const retrievalTone = crawlerTone(retrieval, true);
  const trainingTone = crawlerTone(training, false);
  const schemaTone: SummaryTone =
    audit.structuredData.jsonLdBlockCount === 0
      ? "fail"
      : audit.structuredData.missingFields.length || audit.structuredData.invalidJsonLdCount
        ? "warn"
        : "pass";

  return [
    {
      label: "Page status",
      value: `HTTP ${status ?? audit.page.error ?? "unknown"} · ${audit.page.https ? "HTTPS" : "not HTTPS"}`,
      indicator: pageTone === "pass" ? "Readable" : pageTone === "fail" ? "Unreadable" : "Check",
      tone: pageTone,
    },
    {
      label: "Search crawlers",
      value: botLine(search),
      indicator: searchTone.indicator,
      tone: searchTone.tone,
    },
    {
      label: "AI retrieval crawlers",
      value: botLine(retrieval),
      indicator: retrievalTone.indicator,
      tone: retrievalTone.tone,
    },
    {
      label: "AI training crawlers",
      value: botLine(training),
      indicator: trainingTone.indicator,
      tone: trainingTone.tone,
    },
    {
      label: "JSON-LD schema",
      value: `${audit.structuredData.types.join(", ") || "none"}${
        audit.structuredData.missingFields.length ? ` · missing ${audit.structuredData.missingFields.join(", ")}` : ""
      }`,
      indicator: schemaTone === "pass" ? "Present" : schemaTone === "fail" ? "Missing" : "Partial",
      tone: schemaTone,
    },
    {
      label: "llms.txt",
      value: `${audit.llmsTxt.present ? "Present" : "Absent"} · optional, unproven`,
      indicator: "Optional",
      tone: "neutral",
    },
  ];
}

export function subpagePath(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    return url;
  }
}

export function subpageNote(page: SubpageCheck, options?: { includeDuplicateLabel?: boolean }): string {
  const bits = [
    options?.includeDuplicateLabel !== false && page.duplicateTitle ? "Duplicate title" : null,
    page.schemaTypes.length ? `Schema: ${page.schemaTypes.join(", ")}` : "Schema: none",
    page.missingAlt ? `${page.missingAlt} missing alt` : null,
    ...page.anomalies.filter((item) => !/duplicat/i.test(item)),
    page.error,
  ].filter((item): item is string => Boolean(item));
  return bits.join(" · ");
}

export function changeBriefSummary(brief: ChangeBrief): string | null {
  if (brief.improved.length === 0 && brief.regressed.length === 0) {
    return brief.changed.length
      ? "No regressions or resolved issues since prior audit."
      : "No material technical differences were detected between the two snapshots.";
  }
  return null;
}
