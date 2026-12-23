import type { AuditResult, ChangeBrief, ChangeItem, SnapshotRow } from "./types";

function botMap(audit: AuditResult): Record<string, string> {
  return Object.fromEntries(audit.robots.bots.map((b) => [b.name, b.status]));
}

function pushChange(
  list: ChangeItem[],
  kind: ChangeItem["kind"],
  area: string,
  summary: string,
  before: string,
  after: string,
) {
  if (before === after && kind !== "unchanged") return;
  list.push({ kind, area, summary, before, after });
}

export function buildChangeBrief(earlier: SnapshotRow, later: SnapshotRow): ChangeBrief {
  const a = earlier.audit;
  const b = later.audit;
  const improved: ChangeItem[] = [];
  const regressed: ChangeItem[] = [];
  const changed: ChangeItem[] = [];

  const statusBefore = String(a.page.status ?? a.page.error ?? "unknown");
  const statusAfter = String(b.page.status ?? b.page.error ?? "unknown");
  if (statusBefore !== statusAfter) {
    const better = (b.page.status ?? 999) < 400 && (a.page.status ?? 999) >= 400;
    const worse = (b.page.status ?? 0) >= 400 && (a.page.status ?? 0) < 400;
    pushChange(
      better ? improved : worse ? regressed : changed,
      better ? "improved" : worse ? "regressed" : "changed",
      "HTTP status",
      `Page status moved from ${statusBefore} to ${statusAfter}.`,
      statusBefore,
      statusAfter,
    );
  }

  if (a.page.https !== b.page.https) {
    pushChange(
      b.page.https ? improved : regressed,
      b.page.https ? "improved" : "regressed",
      "HTTPS",
      b.page.https ? "The final URL is now HTTPS." : "The final URL is no longer HTTPS.",
      String(a.page.https),
      String(b.page.https),
    );
  }

  if ((a.page.canonical || "") !== (b.page.canonical || "")) {
    const gained = !a.page.canonical && Boolean(b.page.canonical);
    const lost = Boolean(a.page.canonical) && !b.page.canonical;
    pushChange(
      gained ? improved : lost ? regressed : changed,
      gained ? "improved" : lost ? "regressed" : "changed",
      "Canonical",
      "Canonical URL changed.",
      a.page.canonical || "(none)",
      b.page.canonical || "(none)",
    );
  }

  const botsA = botMap(a);
  const botsB = botMap(b);
  for (const name of Object.keys({ ...botsA, ...botsB })) {
    const before = botsA[name] || "unknown";
    const after = botsB[name] || "unknown";
    if (before === after) continue;
    const bot = b.robots.bots.find((x) => x.name === name) || a.robots.bots.find((x) => x.name === name);
    const retrievalOrSearch = bot?.class !== "ai_training";
    const opened = before === "blocked" && after === "allowed";
    const closed = before === "allowed" && after === "blocked";
    let kind: ChangeItem["kind"] = "changed";
    if (retrievalOrSearch && opened) kind = "improved";
    if (retrievalOrSearch && closed) kind = "regressed";
    const bucket = kind === "improved" ? improved : kind === "regressed" ? regressed : changed;
    pushChange(
      bucket,
      kind,
      "robots.txt",
      `${name} access changed from ${before} to ${after}${bot?.class === "ai_training" ? " (training crawler — policy choice)" : ""}.`,
      before,
      after,
    );
  }

  if (a.sitemap.present !== b.sitemap.present || a.sitemap.urlCount !== b.sitemap.urlCount) {
    const gained = !a.sitemap.present && b.sitemap.present;
    const lost = a.sitemap.present && !b.sitemap.present;
    pushChange(
      gained ? improved : lost ? regressed : changed,
      gained ? "improved" : lost ? "regressed" : "changed",
      "Sitemap",
      "Sitemap presence or URL count changed.",
      a.sitemap.present ? `${a.sitemap.urlCount ?? "?"} URLs` : "absent",
      b.sitemap.present ? `${b.sitemap.urlCount ?? "?"} URLs` : "absent",
    );
  }

  const typesA = [...a.structuredData.types].sort().join(", ") || "(none)";
  const typesB = [...b.structuredData.types].sort().join(", ") || "(none)";
  if (typesA !== typesB) {
    const gained = a.structuredData.types.length === 0 && b.structuredData.types.length > 0;
    const lost = a.structuredData.types.length > 0 && b.structuredData.types.length === 0;
    pushChange(
      gained ? improved : lost ? regressed : changed,
      gained ? "improved" : lost ? "regressed" : "changed",
      "Schema types",
      "JSON-LD types changed.",
      typesA,
      typesB,
    );
  }

  const missA = a.structuredData.missingFields.length;
  const missB = b.structuredData.missingFields.length;
  if (a.structuredData.jsonLdBlockCount > 0 && b.structuredData.jsonLdBlockCount > 0 && missA !== missB) {
    pushChange(
      missB < missA ? improved : regressed,
      missB < missA ? "improved" : "regressed",
      "Schema fields",
      "Count of missing high-value schema fields changed.",
      String(missA),
      String(missB),
    );
  } else if (a.structuredData.jsonLdBlockCount === 0 && b.structuredData.jsonLdBlockCount > 0 && missB > 0) {
    pushChange(
      changed,
      "changed",
      "Schema fields",
      "JSON-LD was added; some high-value fields are still missing.",
      "no JSON-LD",
      b.structuredData.missingFields.join(", "),
    );
  }

  if ((a.page.title || "") !== (b.page.title || "")) {
    pushChange(changed, "changed", "Title", "Title tag changed.", a.page.title || "(none)", b.page.title || "(none)");
  }
  const h1a = a.content.h1.join(" | ") || "(none)";
  const h1b = b.content.h1.join(" | ") || "(none)";
  if (h1a !== h1b) {
    pushChange(changed, "changed", "H1", "H1 headings changed.", h1a, h1b);
  }
  const h2a = a.content.h2.join(" | ") || "(none)";
  const h2b = b.content.h2.join(" | ") || "(none)";
  if (h2a !== h2b) {
    pushChange(changed, "changed", "H2", "H2 headings changed.", h2a, h2b);
  }

  if (a.content.faqPresent !== b.content.faqPresent) {
    pushChange(
      b.content.faqPresent ? improved : regressed,
      b.content.faqPresent ? "improved" : "regressed",
      "FAQ",
      b.content.faqPresent ? "FAQ or question-style content is now present." : "FAQ signals are no longer present.",
      String(a.content.faqPresent),
      String(b.content.faqPresent),
    );
  }

  const altA = a.content.images.missingAlt;
  const altB = b.content.images.missingAlt;
  if (altA !== altB) {
    pushChange(
      altB < altA ? improved : regressed,
      altB < altA ? "improved" : "regressed",
      "Image alt",
      "Missing alt-text count changed.",
      String(altA),
      String(altB),
    );
  }

  for (const key of ["hours", "phone", "address", "pricing"] as const) {
    if (a.content.facts[key] !== b.content.facts[key]) {
      const gained = b.content.facts[key];
      pushChange(
        gained ? improved : regressed,
        gained ? "improved" : "regressed",
        "Facts",
        `${key} mention ${gained ? "appeared" : "disappeared"} in page text.`,
        String(a.content.facts[key]),
        String(b.content.facts[key]),
      );
    }
  }

  const fixesA = a.priorityFixes.map((f) => f.title).join(" · ") || "(none)";
  const fixesB = b.priorityFixes.map((f) => f.title).join(" · ") || "(none)";
  if (fixesA !== fixesB) {
    pushChange(changed, "changed", "Priority fixes", "The ranked fix list changed.", fixesA, fixesB);
  }

  if (a.llmsTxt.present !== b.llmsTxt.present) {
    pushChange(
      changed,
      "changed",
      "llms.txt (optional)",
      "Optional llms.txt presence changed. This is informational only, not a pass/fail item.",
      a.llmsTxt.present ? "present" : "absent",
      b.llmsTxt.present ? "present" : "absent",
    );
  }

  return {
    domain: later.domain,
    earlierId: earlier.id,
    laterId: later.id,
    earlierAt: earlier.audited_at,
    laterAt: later.audited_at,
    isExample: earlier.is_example || later.is_example,
    improved,
    regressed,
    changed,
  };
}
