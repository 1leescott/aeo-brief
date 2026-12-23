import type { AuditResult } from "./types";

export type BaselineBlock = {
  title: string;
  status: string;
  detail: string;
};

export function executiveBaseline(audit: AuditResult): BaselineBlock[] {
  const retrieval = audit.robots.bots.filter((b) => b.class === "ai_retrieval");
  const search = audit.robots.bots.filter((b) => b.class === "search");
  const blockedRetrieval = retrieval.filter((b) => b.status === "blocked").map((b) => b.name);
  const blockedSearch = search.filter((b) => b.status === "blocked").map((b) => b.name);
  const accessBits = [
    `HTTP ${audit.page.status ?? audit.page.error ?? "unknown"}`,
    audit.page.https ? "HTTPS" : "not HTTPS",
    audit.robots.present ? "robots.txt readable" : `robots.txt HTTP ${audit.robots.fetch.status ?? "unread"}`,
    audit.sitemap.present ? `sitemap ${audit.sitemap.urlCount ?? "?"} URLs` : "no sitemap",
  ];
  const accessStatus =
    (audit.page.status ?? 500) >= 400 || blockedSearch.length || blockedRetrieval.length ? "Needs attention" : "Readable";

  const schemaStatus =
    audit.structuredData.jsonLdBlockCount === 0
      ? "No JSON-LD"
      : audit.structuredData.missingFields.length
        ? "Partial"
        : "Present";

  const businessType = audit.input.businessType ?? "general";
  const factBits =
    businessType === "publisher"
      ? [
          audit.page.title ? "title present" : "title missing",
          audit.content.h1.length ? "H1 present" : "H1 missing",
          audit.page.metaDescription ? "meta description present" : "meta description missing",
        ]
      : [
          audit.content.facts.hours ? "hours found" : "hours not found",
          audit.content.facts.phone ? "phone found" : "phone not found",
          audit.content.facts.address ? "address found" : "address not found",
          audit.content.facts.pricing ? "pricing found" : "pricing not found",
        ];
  const contentStatus =
    !audit.page.htmlParsed || !audit.page.title || audit.content.h1.length === 0 ? "Needs attention" : "Parsed";

  const subpageNote = audit.subpages?.enabled
    ? `${audit.subpages.checked.length} key subpage(s) checked`
    : "Subpage check not run";

  return [
    {
      title: "Crawler and AI access",
      status: accessStatus,
      detail: `${accessBits.join(" · ")}. AI retrieval: ${
        blockedRetrieval.length ? `${blockedRetrieval.join(", ")} blocked` : "no retrieval blocks recorded"
      }.`,
    },
    {
      title: "Entity and schema clarity",
      status: schemaStatus,
      detail: `JSON-LD types: ${audit.structuredData.types.join(", ") || "none"}. Missing fields: ${
        audit.structuredData.missingFields.join(", ") || "none flagged"
      }.`,
    },
    {
      title: "Content citability",
      status: contentStatus,
      detail: `Title ${audit.content.titleLength ?? "—"} chars · H1 count ${audit.content.h1.length} · FAQ ${
        audit.content.faqPresent ? "present" : "not detected"
      } · ${factBits.join(" · ")} · ${subpageNote}.`,
    },
  ];
}
