import { detectFacts, nameInconsistencies, parseHtml, countSitemapUrls, extractSitemapLocs } from "./html";
import { fetchPage, fetchPublic, originOf, type FetchedBody } from "./fetcher";
import { expectsPostedPrices, inferBusinessType } from "./questions";
import { evaluateBots, parseRobots, unknownBots } from "./robots";
import { domainKey, normalizePublicUrl } from "./ssrf";
import { checkSubpages, pickSubpageUrls } from "./subpages";
import type { AuditResult, BusinessType, FetchRecord, Finding, PriorityFix } from "./types";

function childSitemapRank(url: string): number {
  const value = url.toLowerCase();
  if (/page[-_]?sitemap|pages[-_]?sitemap/.test(value)) return 0;
  if (/post[-_]?sitemap|category[-_]?sitemap|tag[-_]?sitemap|author[-_]?sitemap/.test(value)) return 2;
  return 1;
}

function asRecord(fetch: FetchedBody): FetchRecord {
  return {
    requestedUrl: fetch.requestedUrl,
    finalUrl: fetch.finalUrl,
    status: fetch.status,
    ok: fetch.ok,
    contentType: fetch.contentType,
    bytes: fetch.bytes,
    redirected: fetch.redirected,
    note: fetch.note,
    error: fetch.error,
  };
}

function clip(text: string | null, n: number): string | null {
  if (!text) return null;
  return text.length > n ? `${text.slice(0, n)}\n…` : text;
}

function looksLikeHtml(fetch: FetchedBody): boolean {
  const type = (fetch.contentType || "").toLowerCase();
  if (type.includes("html")) return true;
  const body = fetch.body || "";
  return /<html|<head|<body|<title/i.test(body.slice(0, 2000));
}

export async function runAudit(input: {
  url: string;
  businessName?: string | null;
  niche?: string | null;
  location?: string | null;
  businessType?: string | null;
  checkSubpages?: boolean;
}): Promise<AuditResult> {
  const start = normalizePublicUrl(input.url);
  const businessName = input.businessName?.trim() || null;
  const niche = input.niche?.trim() || null;
  const location = input.location?.trim() || null;
  const businessType: BusinessType = inferBusinessType(niche, input.businessType);
  const checkSubpagesEnabled = input.checkSubpages !== false;

  const pageFetch = await fetchPage(start.toString());
  const finalForOrigin = pageFetch.finalUrl || start.toString();
  let originUrl: URL;
  try {
    originUrl = new URL(finalForOrigin);
  } catch {
    originUrl = start;
  }
  const origin = originOf(originUrl);
  const pagePath = originUrl.pathname || "/";

  const [robotsFetch, sitemapFetch, llmsFetch] = await Promise.all([
    fetchPublic(`${origin}/robots.txt`, { limit: 200_000, accept: "text/plain,*/*;q=0.8" }),
    fetchPublic(`${origin}/sitemap.xml`, { limit: 400_000, accept: "application/xml,text/xml,*/*;q=0.8" }),
    fetchPublic(`${origin}/llms.txt`, { limit: 120_000, accept: "text/plain,*/*;q=0.8" }),
  ]);

  const htmlParsed = Boolean(pageFetch.body && looksLikeHtml(pageFetch) && (pageFetch.status ?? 0) < 400);
  const parsed = htmlParsed && pageFetch.body ? parseHtml(pageFetch.body, pageFetch.finalUrl || start.toString()) : null;

  const robotsPresent = Boolean(robotsFetch.ok && robotsFetch.body && !/<html/i.test(robotsFetch.body.slice(0, 200)));
  const robotsDoc = robotsPresent && robotsFetch.body ? parseRobots(robotsFetch.body) : null;
  const bots = robotsDoc
    ? evaluateBots(robotsDoc, pagePath)
    : robotsFetch.status === 404 || robotsFetch.status === 410
      ? evaluateBots({ groups: [], sitemaps: [] }, pagePath)
      : unknownBots(pagePath);

  let sitemapPresent = Boolean(sitemapFetch.ok && sitemapFetch.body && /<(urlset|sitemapindex)[\s>]/i.test(sitemapFetch.body));
  let urlCount: number | null = null;
  let isIndex = false;
  let childSitemapsChecked = 0;
  let sitemapNote: string | null = sitemapFetch.note;
  const declared = robotsDoc?.sitemaps ?? [];
  const extraSitemapXml: string[] = [];
  const lowPriorityUrls: string[] = [];
  let sitemapXmlForPages: string | null = sitemapPresent ? sitemapFetch.body : null;

  if (sitemapPresent && sitemapFetch.body) {
    const counted = countSitemapUrls(sitemapFetch.body);
    isIndex = counted.isIndex;
    if (!counted.isIndex) {
      urlCount = counted.urlCount;
    } else {
      let total = 0;
      const children = [...counted.childLocs].sort((a, b) => childSitemapRank(a) - childSitemapRank(b));
      for (const child of children.slice(0, 3)) {
        try {
          const childUrl = new URL(child, origin).toString();
          const childFetch = await fetchPublic(childUrl, { limit: 400_000, accept: "application/xml,text/xml,*/*;q=0.8" });
          childSitemapsChecked += 1;
          if (childFetch.ok && childFetch.body) {
            extraSitemapXml.push(childFetch.body);
            total += countSitemapUrls(childFetch.body).urlCount;
            if (childSitemapRank(childUrl) === 2) {
              lowPriorityUrls.push(...extractSitemapLocs(childFetch.body, 80));
            }
          }
        } catch {
          sitemapNote = [sitemapNote, "A child sitemap URL could not be fetched safely."].filter(Boolean).join(" ");
        }
      }
      urlCount = total;
      sitemapNote = [
        sitemapNote,
        `Sitemap index found. Counted URLs from ${childSitemapsChecked} child sitemap(s), not the full index.`,
      ]
        .filter(Boolean)
        .join(" ");
    }
  } else if (!sitemapPresent && declared.length > 0) {
    const declaredUrl = declared[0];
    try {
      const declaredFetch = await fetchPublic(new URL(declaredUrl, origin).toString(), {
        limit: 400_000,
        accept: "application/xml,text/xml,*/*;q=0.8",
      });
      if (declaredFetch.ok && declaredFetch.body && /<(urlset|sitemapindex)[\s>]/i.test(declaredFetch.body)) {
        sitemapPresent = true;
        sitemapXmlForPages = declaredFetch.body;
        const counted = countSitemapUrls(declaredFetch.body);
        isIndex = counted.isIndex;
        urlCount = counted.isIndex ? null : counted.urlCount;
        sitemapNote = `No usable /sitemap.xml, but robots.txt declares ${declaredUrl}.`;
      } else {
        sitemapNote = `robots.txt declares ${declaredUrl}, which returned HTTP ${declaredFetch.status ?? "error"}${declaredFetch.note ? `. ${declaredFetch.note}` : "."}`;
      }
    } catch {
      sitemapNote = "robots.txt declares a sitemap that could not be fetched safely.";
    }
  }

  const llmsPresent = Boolean(
    llmsFetch.ok &&
      llmsFetch.body &&
      llmsFetch.body.trim().length > 0 &&
      !/<html/i.test(llmsFetch.body.slice(0, 200)),
  );

  const htmlHasTel = Boolean(pageFetch.body && /href=["']tel:/i.test(pageFetch.body));
  const facts = parsed
    ? detectFacts(parsed.text, htmlHasTel)
    : { hours: false, phone: false, address: false, pricing: false, evidence: [] as string[] };

  const inconsistencies = parsed
    ? nameInconsistencies(parsed.nameSignals, businessName)
    : [];

  const https = (pageFetch.finalUrl || start.toString()).startsWith("https://");

  const findings = buildFindings({
    pageFetch,
    parsed,
    https,
    bots,
    robotsFetch,
    robotsPresent,
    sitemapPresent,
    urlCount,
    llmsPresent,
    facts,
    inconsistencies,
    location,
    niche,
    businessType,
    businessName,
  });

  const result: AuditResult = {
    version: 1,
    input: { url: start.toString(), businessName, niche, location, businessType, checkSubpages: checkSubpagesEnabled },
    fetchedAt: new Date().toISOString(),
    domain: domainKey(originUrl),
    page: {
      ...asRecord(pageFetch),
      https,
      title: parsed?.title ?? null,
      metaDescription: parsed?.metaDescription ?? null,
      canonical: parsed?.canonical ?? null,
      lang: parsed?.lang ?? null,
      robotsMeta: parsed?.robotsMeta ?? null,
      htmlParsed: Boolean(parsed),
    },
    robots: {
      fetch: asRecord(robotsFetch),
      present: robotsPresent,
      sitemapsDeclared: declared,
      bots,
      excerpt: robotsPresent ? clip(robotsFetch.body, 2500) : null,
    },
    sitemap: {
      fetch: asRecord(sitemapFetch),
      present: sitemapPresent,
      urlCount,
      isIndex,
      childSitemapsChecked,
      note: sitemapNote,
    },
    llmsTxt: {
      fetch: asRecord(llmsFetch),
      present: llmsPresent,
      excerpt: llmsPresent ? clip(llmsFetch.body, 800) : null,
      label: "optional_unproven",
      note: "llms.txt is an optional, unproven informational signal. Presence or absence is not a pass/fail item.",
    },
    structuredData: {
      jsonLdBlockCount: parsed?.jsonLdBlockCount ?? 0,
      invalidJsonLdCount: parsed?.invalidJsonLdCount ?? 0,
      types: parsed?.types ?? [],
      entities: parsed?.entities ?? [],
      openGraph: parsed?.openGraph ?? {},
      twitter: parsed?.twitter ?? {},
      missingFields: parsed?.missingFields ?? [],
      nameSignals: parsed?.nameSignals ?? [],
      nameInconsistencies: inconsistencies,
    },
    content: {
      titleLength: parsed?.title ? parsed.title.length : parsed ? 0 : null,
      descriptionLength: parsed?.metaDescription ? parsed.metaDescription.length : parsed ? 0 : null,
      h1: parsed?.h1 ?? [],
      h2: parsed?.h2 ?? [],
      questionHeadings: parsed?.questionHeadings ?? [],
      faqPresent: parsed?.faqPresent ?? false,
      socialLinksVisible: parsed?.socialLinksVisible ?? false,
      images: parsed?.images ?? { total: 0, missingAlt: 0, emptyAlt: 0, boilerplateAlt: 0, samples: [] },
      facts,
    },
    findings,
    priorityFixes: [],
    subpages: {
      enabled: checkSubpagesEnabled,
      checked: [],
      note: checkSubpagesEnabled ? null : "Key subpage check was turned off for this audit.",
    },
  };

  if (checkSubpagesEnabled && htmlParsed) {
    const urls = pickSubpageUrls({
      homepageUrl: pageFetch.finalUrl || start.toString(),
      domain: result.domain,
      homepageHtml: pageFetch.body,
      sitemapXml: sitemapXmlForPages,
      extraSitemapXml,
      lowPriorityUrls,
    });
    if (urls.length === 0) {
      result.subpages = {
        enabled: true,
        checked: [],
        note: "No high-intent subpages were found in the sitemap or homepage navigation.",
      };
    } else {
      const checked = await checkSubpages({ urls, homepageTitle: parsed?.title ?? null });
      result.subpages = {
        enabled: true,
        checked,
        note: `Checked ${checked.length} key subpage(s) from the sitemap and homepage navigation, with the same public-host protections as the homepage fetch.`,
      };
      for (const page of checked) {
        if (page.status && page.status >= 400) {
          result.findings.push({
            id: `subpage-status-${page.url}`,
            pillar: "access",
            severity: "medium",
            title: `Key subpage returned HTTP ${page.status}`,
            detail: page.url,
          });
        }
        if (page.duplicateTitle) {
          result.findings.push({
            id: `subpage-dup-title-${page.url}`,
            pillar: "content",
            severity: "medium",
            title: "A key subpage reuses another page title",
            detail: `${page.url} title: ${page.title ?? "(none)"}`,
          });
        }
        if (page.anomalies.some((a) => a.includes("$0"))) {
          result.findings.push({
            id: `subpage-zero-price-${page.url}`,
            pillar: "content",
            severity: "high",
            title: "A key subpage shows a $0.00 or $0 price",
            detail: `${page.url}: ${page.anomalies.filter((a) => a.includes("$0")).join("; ")}`,
          });
        }
        if (page.missingAlt >= 3) {
          result.findings.push({
            id: `subpage-missing-alt-${page.url}`,
            pillar: "content",
            severity: "medium",
            title: "A key subpage has images missing alt text",
            detail: `${page.url}: ${page.missingAlt} image(s) missing alt text`,
          });
        }
      }
    }
  } else if (checkSubpagesEnabled && !htmlParsed) {
    result.subpages = {
      enabled: true,
      checked: [],
      note: "Subpages were not checked because the homepage HTML could not be read.",
    };
  }

  result.priorityFixes = rankFixes(result);
  return result;
}

function buildFindings(args: {
  pageFetch: FetchedBody;
  parsed: ReturnType<typeof parseHtml> | null;
  https: boolean;
  bots: AuditResult["robots"]["bots"];
  robotsFetch: FetchedBody;
  robotsPresent: boolean;
  sitemapPresent: boolean;
  urlCount: number | null;
  llmsPresent: boolean;
  facts: AuditResult["content"]["facts"];
  inconsistencies: string[];
  location: string | null;
  niche: string | null;
  businessType: BusinessType;
  businessName: string | null;
}): Finding[] {
  const findings: Finding[] = [];
  const { pageFetch, parsed, https, bots, robotsPresent, sitemapPresent, facts, inconsistencies } = args;

  if (pageFetch.error) {
    findings.push({
      id: "page-fetch-error",
      pillar: "access",
      severity: "high",
      title: "Page could not be fetched",
      detail: pageFetch.error,
    });
  } else if (pageFetch.status && pageFetch.status >= 400) {
    findings.push({
      id: "page-http-error",
      pillar: "access",
      severity: "high",
      title: `Page returned HTTP ${pageFetch.status}`,
      detail: pageFetch.note || "Crawlers that receive this status cannot read the page body.",
    });
  } else if (pageFetch.status && pageFetch.status >= 200 && pageFetch.status < 300) {
    findings.push({
      id: "page-http-ok",
      pillar: "access",
      severity: "info",
      title: `Page returned HTTP ${pageFetch.status}`,
      detail: pageFetch.redirected
        ? `Final URL after redirects: ${pageFetch.finalUrl}`
        : "The requested URL returned a successful response.",
    });
  }

  if (!https) {
    findings.push({
      id: "no-https",
      pillar: "access",
      severity: "high",
      title: "Final URL is not HTTPS",
      detail: "Search and AI retrieval crawlers treat HTTPS as a baseline trust signal.",
    });
  }

  if (parsed && !parsed.canonical) {
    findings.push({
      id: "no-canonical",
      pillar: "access",
      severity: "medium",
      title: "No canonical URL declared",
      detail: "Add a rel=canonical link so crawlers know the preferred URL for this page.",
    });
  }

  if (!robotsPresent) {
    findings.push({
      id: "no-robots",
      pillar: "access",
      severity: args.robotsFetch.status === 404 ? "medium" : "low",
      title: args.robotsFetch.status === 404 ? "No robots.txt found" : "robots.txt could not be read",
      detail:
        args.robotsFetch.error ||
        args.robotsFetch.note ||
        `HTTP ${args.robotsFetch.status ?? "unknown"}. Without a readable robots.txt, bot access is inferred only from defaults.`,
    });
  }

  for (const bot of bots) {
    if (bot.status === "blocked" && bot.class === "ai_retrieval") {
      findings.push({
        id: `blocked-${bot.name}`,
        pillar: "access",
        severity: "high",
        title: `${bot.name} is disallowed`,
        detail: `${bot.name} is an AI search/retrieval crawler. robots.txt currently blocks ${bot.pathChecked}. Rule: ${bot.matchedRule ?? "n/a"}.`,
      });
    } else if (bot.status === "blocked" && bot.class === "search") {
      findings.push({
        id: `blocked-${bot.name}`,
        pillar: "access",
        severity: "high",
        title: `${bot.name} is disallowed`,
        detail: `Traditional search crawler ${bot.name} is blocked for ${bot.pathChecked}. Rule: ${bot.matchedRule ?? "n/a"}.`,
      });
    } else if (bot.status === "blocked" && bot.class === "ai_training") {
      findings.push({
        id: `blocked-${bot.name}`,
        pillar: "access",
        severity: "info",
        title: `${bot.name} is disallowed`,
        detail: `${bot.name} is an AI model training crawler, distinct from AI search/retrieval. Blocking training crawlers is a policy choice, not an automatic defect.`,
      });
    }
  }

  if (!sitemapPresent) {
    findings.push({
      id: "no-sitemap",
      pillar: "access",
      severity: "medium",
      title: "No sitemap.xml found",
      detail: "A sitemap helps crawlers discover URLs. Neither /sitemap.xml nor a declared robots.txt sitemap returned a sitemap document.",
    });
  } else if (args.urlCount === 0) {
    findings.push({
      id: "empty-sitemap",
      pillar: "access",
      severity: "medium",
      title: "Sitemap contained no URLs",
      detail: "A sitemap was found but no <loc> entries were counted.",
    });
  }

  findings.push({
    id: "llms-optional",
    pillar: "access",
    severity: "info",
    title: args.llmsPresent ? "llms.txt is present (optional)" : "llms.txt is absent (optional)",
    detail: "llms.txt is an optional, unproven informational signal. It is not a required pass/fail check.",
  });

  if (parsed) {
    if (parsed.invalidJsonLdCount > 0) {
      findings.push({
        id: "invalid-jsonld",
        pillar: "schema",
        severity: "medium",
        title: `${parsed.invalidJsonLdCount} JSON-LD block(s) failed to parse`,
        detail: "Invalid JSON-LD is ignored by most parsers. Fix the JSON syntax.",
      });
    }
    if (parsed.jsonLdBlockCount === 0) {
      findings.push({
        id: "no-jsonld",
        pillar: "schema",
        severity: "high",
        title: "No JSON-LD structured data found",
        detail: "Organization or LocalBusiness JSON-LD is the clearest machine-readable entity signal on a small-business site.",
      });
    }
    const localish = parsed.types.some((t) =>
      /LocalBusiness|Dentist|Restaurant|Store|ProfessionalService|MedicalBusiness|LegalService|AutoRepair/i.test(t),
    );
    if ((args.location || args.niche) && parsed.jsonLdBlockCount > 0 && !localish && !parsed.types.includes("Organization")) {
      findings.push({
        id: "no-org-schema",
        pillar: "schema",
        severity: "medium",
        title: "No Organization or LocalBusiness type in JSON-LD",
        detail: `Types found: ${parsed.types.join(", ") || "none"}.`,
      });
    }
    if (parsed.missingFields.length) {
      findings.push({
        id: "missing-schema-fields",
        pillar: "schema",
        severity: "medium",
        title: "High-value schema fields are missing",
        detail: parsed.missingFields.slice(0, 12).join(", "),
      });
    }
    if (!parsed.types.includes("FAQPage") && !parsed.faqPresent) {
      findings.push({
        id: "no-faq",
        pillar: "schema",
        severity: "medium",
        title: "No FAQ markup or FAQ-style section detected",
        detail: "Question-and-answer blocks help answer engines cite a page for high-intent queries.",
      });
    }
    if (inconsistencies.length) {
      findings.push({
        id: "name-mismatch",
        pillar: "schema",
        severity: "medium",
        title: "Entity name signals disagree",
        detail: inconsistencies.join(" "),
      });
    }
    if (!parsed.openGraph["og:title"] || !parsed.openGraph["og:description"]) {
      findings.push({
        id: "weak-og",
        pillar: "schema",
        severity: "low",
        title: "Open Graph title or description is missing",
        detail: "og:title and og:description help machines and humans identify the page when it is cited.",
      });
    }

    const titleLen = parsed.title?.length ?? 0;
    if (!parsed.title) {
      findings.push({
        id: "no-title",
        pillar: "content",
        severity: "high",
        title: "Missing title tag",
        detail: "The page has no <title>.",
      });
    } else if (titleLen < 20 || titleLen > 65) {
      findings.push({
        id: "title-length",
        pillar: "content",
        severity: "medium",
        title: `Title length is ${titleLen} characters`,
        detail: `Current title: "${parsed.title}". Aim for a specific 30–60 character title that names the entity and offer.`,
      });
    }
    const descLen = parsed.metaDescription?.length ?? 0;
    if (!parsed.metaDescription) {
      findings.push({
        id: "no-description",
        pillar: "content",
        severity: "medium",
        title: "Missing meta description",
        detail: "Add a factual meta description that answers what the business does and where.",
      });
    } else if (descLen < 70 || descLen > 170) {
      findings.push({
        id: "description-length",
        pillar: "content",
        severity: "low",
        title: `Meta description length is ${descLen} characters`,
        detail: parsed.metaDescription,
      });
    }
    if (parsed.h1.length === 0) {
      findings.push({
        id: "no-h1",
        pillar: "content",
        severity: "high",
        title: "No H1 heading",
        detail: "A single clear H1 should state what the page is about.",
      });
    } else if (parsed.h1.length > 1) {
      findings.push({
        id: "multi-h1",
        pillar: "content",
        severity: "low",
        title: `${parsed.h1.length} H1 headings`,
        detail: parsed.h1.join(" · "),
      });
    }
    if (parsed.images.missingAlt > 0) {
      findings.push({
        id: "missing-alt",
        pillar: "content",
        severity: "medium",
        title: `${parsed.images.missingAlt} image(s) missing alt text`,
        detail: parsed.images.samples.join("; ") || "Add descriptive alt text to informative images.",
      });
    }
    if (parsed.images.boilerplateAlt > 0) {
      findings.push({
        id: "boilerplate-alt",
        pillar: "content",
        severity: "low",
        title: `${parsed.images.boilerplateAlt} image(s) have boilerplate or filename alt text`,
        detail: parsed.images.samples.join("; ") || "Replace generic alt text with a factual description.",
      });
    }
    const missingFacts = missingFactLabels(args.businessType, facts, parsed.text, args.niche, args.businessName);
    if (missingFacts.length) {
      const postedPrices = expectsPostedPrices(args.businessType, args.niche, args.businessName);
      findings.push({
        id: "missing-facts",
        pillar: "content",
        severity: missingFacts.length >= 3 ? "high" : "medium",
        title: `Factual completeness gaps: ${missingFacts.join(", ")}`,
        detail:
          args.businessType === "publisher"
            ? "Publisher pages are easier to cite when the about page, author, and contact path are stated in plain text."
            : postedPrices
              ? "Answer engines cite pages that state hours, phone, address, and pricing in plain text, not only in images."
              : "Answer engines cite pages that state hours, phone, and address or service area in plain text, not only in images.",
      });
    }
  } else if (!pageFetch.error && (pageFetch.status ?? 0) < 400) {
    findings.push({
      id: "html-unparsed",
      pillar: "content",
      severity: "medium",
      title: "Page body could not be parsed as HTML",
      detail: pageFetch.note || `Content-Type: ${pageFetch.contentType ?? "unknown"}`,
    });
  }

  return findings;
}

function missingFactLabels(
  businessType: BusinessType,
  facts: AuditResult["content"]["facts"],
  text: string,
  niche: string | null,
  businessName: string | null,
): string[] {
  if (businessType === "publisher") {
    return [
      !/\b(about|author|editor|written by|byline)\b/i.test(text) ? "author or about details" : null,
      !/\b(contact|email|newsletter)\b/i.test(text) ? "contact or follow path" : null,
    ].filter((item): item is string => Boolean(item));
  }
  if (businessType === "ecommerce") {
    return [
      !facts.pricing ? "pricing" : null,
      !/\b(shipping|returns?|refund)\b/i.test(text) ? "shipping or returns" : null,
      !facts.phone && !/\bcontact\b/i.test(text) ? "contact path" : null,
    ].filter((item): item is string => Boolean(item));
  }
  const postedPrices = expectsPostedPrices(businessType, niche, businessName);
  return [
    !facts.phone ? "phone" : null,
    !facts.address ? "address" : null,
    !facts.hours ? "hours" : null,
    postedPrices && !facts.pricing ? "pricing" : null,
  ].filter((item): item is string => Boolean(item));
}

export function rankFixes(audit: AuditResult): PriorityFix[] {
  const fixes: PriorityFix[] = [];
  const retrievalBlocked = audit.robots.bots.filter((b) => b.class === "ai_retrieval" && b.status === "blocked");
  const searchBlocked = audit.robots.bots.filter((b) => b.class === "search" && b.status === "blocked");

  if (audit.page.error || (audit.page.status && audit.page.status >= 400) || !audit.page.htmlParsed) {
    fixes.push({
      rank: 0,
      title: "Make the public page readable to search and AI crawlers",
      impact: "If crawlers receive a timeout, 403/404/5xx, or a non-HTML challenge, later content or schema work cannot be cited.",
      effort: "medium",
      exactFix: `Investigate why ${audit.page.finalUrl || audit.input.url} did not return readable HTML${audit.page.status ? ` (HTTP ${audit.page.status})` : ""}. If a WAF or bot challenge is blocking legitimate crawlers, allow documented search and AI retrieval user-agents while keeping abuse controls.`,
      evidence: audit.page.error || audit.page.note || `HTTP ${audit.page.status ?? "unknown"}`,
    });
  }
  if (searchBlocked.length) {
    fixes.push({
      rank: 0,
      title: "Let Google and Bing read this site (robots.txt)",
      impact: "Googlebot or Bingbot blocks remove the page from the indexes many answer engines still consult.",
      effort: "low",
      exactFix: `In robots.txt, remove Disallow rules that block ${searchBlocked.map((b) => b.name).join(" and ")} for ${searchBlocked[0].pathChecked}. Keep Disallow only for private paths.`,
      evidence: searchBlocked.map((b) => `${b.name}: ${b.matchedRule}`).join("; "),
    });
  }
  if (retrievalBlocked.length) {
    fixes.push({
      rank: 0,
      title: "Allow AI search tools to read pages you want cited",
      impact: "OAI-SearchBot, ChatGPT-User, and PerplexityBot fetch pages for AI answers. A Disallow stops that retrieval.",
      effort: "low",
      exactFix: `Add explicit Allow rules, or remove Disallow: / for ${retrievalBlocked.map((b) => b.name).join(", ")}. Keep GPTBot, ClaudeBot, Google-Extended, CCBot, and Bytespider decisions separate — those are training crawlers.`,
      evidence: retrievalBlocked.map((b) => `${b.name}: ${b.matchedRule ?? b.status}`).join("; "),
    });
  }
  if (!audit.page.https && audit.page.status && audit.page.status < 400) {
    fixes.push({
      rank: 0,
      title: "Serve the public site over HTTPS",
      impact: "HTTP pages are a trust and consistency problem for both search and citation.",
      effort: "medium",
      exactFix: "Install a TLS certificate, redirect HTTP to HTTPS, and update canonical tags to the HTTPS URL.",
      evidence: audit.page.finalUrl || audit.input.url,
    });
  }
  if (audit.page.htmlParsed && audit.structuredData.jsonLdBlockCount === 0) {
    const local = Boolean(audit.input.location) && audit.input.businessType !== "publisher";
    fixes.push({
      rank: 0,
      title: local
        ? "Publish a machine-readable business card (LocalBusiness JSON-LD)"
        : "Publish a machine-readable identity card (Organization JSON-LD)",
      impact: "Without structured entity data, machines have to guess the business name, place, and contact facts from prose.",
      effort: "medium",
      exactFix: local
        ? `Publish a JSON-LD LocalBusiness (or a more specific subtype) block with name, address, telephone, openingHours, url, and sameAs. Use the same name as the title and signage${audit.input.businessName ? ` ("${audit.input.businessName}")` : ""}.`
        : "Publish a JSON-LD Organization block with name, url, logo, and sameAs profiles.",
      evidence: "No application/ld+json blocks were parsed on the page.",
    });
  } else if (audit.structuredData.missingFields.length) {
    const sameAsField = audit.structuredData.missingFields.find((field) => field.endsWith(".sameAs"));
    fixes.push({
      rank: 0,
      title: sameAsField
        ? `Connect your official social and directory profiles (\`${sameAsField}\`)`
        : "Fill in the missing business details machines look for",
      impact: "Incomplete LocalBusiness or Organization markup leaves address, hours, or identity unverifiable.",
      effort: "low",
      exactFix: `Add the missing properties: ${audit.structuredData.missingFields.slice(0, 8).join(", ")}.`,
      evidence: audit.structuredData.missingFields.join(", "),
    });
  }
  if (audit.page.htmlParsed && !audit.content.faqPresent) {
    fixes.push({
      rank: 0,
      title: "Answer the questions customers actually ask, in plain language",
      impact: "Pages that state the question and a direct factual answer are easier to quote.",
      effort: "medium",
      exactFix:
        "Add a short FAQ section with real customer questions as H2s, each followed by a 2–4 sentence factual answer. Optional FAQPage JSON-LD can mirror the same visible Q&A.",
      evidence: "No FAQPage markup and fewer than two question-style headings were found.",
    });
  }
  const factFinding = audit.findings.find((finding) => finding.id === "missing-facts");
  const businessType = audit.input.businessType ?? "general";
  const postedPrices = expectsPostedPrices(businessType, audit.input.niche, audit.input.businessName);
  const localMissing =
    businessType === "publisher"
      ? []
      : [
          !audit.content.facts.phone && businessType !== "ecommerce" ? "phone number" : null,
          !audit.content.facts.address && businessType !== "ecommerce" ? "street address" : null,
          !audit.content.facts.hours && businessType !== "ecommerce" ? "hours" : null,
          postedPrices && !audit.content.facts.pricing ? "pricing or cost guidance" : null,
        ].filter(Boolean);
  if (audit.page.htmlParsed && ((businessType === "publisher" && factFinding) || localMissing.length >= 2)) {
    const labels =
      businessType === "publisher"
        ? (factFinding?.title.replace("Factual completeness gaps: ", "").split(", ") ?? [])
        : localMissing;
    fixes.push({
      rank: 0,
      title:
        businessType === "publisher"
          ? "State who publishes this site and how readers can follow it"
          : postedPrices
            ? "Put hours, phone, address, and prices in visible page text"
            : "Put hours, phone, and address in visible page text",
      impact: "Citations fail when the facts a customer needs live only in images or off-page listings.",
      effort: "low",
      exactFix: `Add plain-text ${labels.join(", ")} to the audited page (header, footer, about page, or a facts block).`,
      evidence:
        businessType === "publisher"
          ? factFinding?.detail || `Missing publisher signals: ${labels.join(", ")}.`
          : `Detected facts: phone=${audit.content.facts.phone}, address=${audit.content.facts.address}, hours=${audit.content.facts.hours}, pricing=${audit.content.facts.pricing}.`,
    });
  }
  if (audit.page.htmlParsed && (audit.content.h1.length === 0 || !audit.page.title)) {
    const missingTitle = !audit.page.title;
    const missingHeading = audit.content.h1.length === 0;
    fixes.push({
      rank: 0,
      title:
        missingTitle && missingHeading
          ? "Give the page a clear title and one main heading"
          : missingHeading
            ? "Give the page one main heading"
            : "Give the page a clear title",
      impact: "The title and H1 are the first strings most retrieval systems store.",
      effort: "low",
      exactFix: missingHeading && !missingTitle
        ? `Add a single H1 that names the business, the offer, and the place${audit.input.location ? ` (${audit.input.location})` : ""}.`
        : `Set <title>${missingHeading ? " and a single H1" : ""} that name the business, the offer, and the place${audit.input.location ? ` (${audit.input.location})` : ""}.`,
      evidence: `Title: ${audit.page.title ?? "(missing)"}; H1 count: ${audit.content.h1.length}.`,
    });
  }
  if (!audit.sitemap.present && audit.page.htmlParsed) {
    fixes.push({
      rank: 0,
      title: "Publish a sitemap so crawlers can find the key pages",
      impact: "A sitemap is a discovery aid, especially for small sites with thin internal linking.",
      effort: "low",
      exactFix: "Generate /sitemap.xml listing canonical URLs and add `Sitemap: https://example.com/sitemap.xml` to robots.txt.",
      evidence: `sitemap fetch HTTP ${audit.sitemap.fetch.status ?? "error"}`,
    });
  }
  if (audit.content.images.missingAlt >= 3) {
    fixes.push({
      rank: 0,
      title: "Describe important images so crawlers can read them",
      impact: "Missing alt text hides image facts from crawlers that do not interpret pixels.",
      effort: "low",
      exactFix: "Write short factual alt text for each informative image. Decorative images can use empty alt=\"\".",
      evidence: `${audit.content.images.missingAlt} of ${audit.content.images.total} images lack an alt attribute.`,
    });
  }
  if (audit.page.htmlParsed && !audit.page.canonical) {
    fixes.push({
      rank: 0,
      title: "Choose one preferred URL for this page (canonical)",
      impact: "Without a canonical, duplicate URL variants can split citation signals.",
      effort: "low",
      exactFix: `Add <link rel="canonical" href="${audit.page.finalUrl || audit.input.url}"> in the document head.`,
      evidence: "No rel=canonical link was found.",
    });
  }

  const zeroPrice = (audit.subpages?.checked ?? []).filter((page) => page.anomalies.some((a) => a.includes("$0")));
  if (zeroPrice.length) {
    fixes.unshift({
      rank: 0,
      title: "Correct $0.00 prices on a key menu or product page",
      impact: "A zero price on a public menu or product page is a factual error that answer engines can repeat.",
      effort: "low",
      exactFix: `Review the listed prices on ${zeroPrice.map((p) => p.url).join(", ")} and replace placeholder $0.00 amounts with the real price or remove the item.`,
      evidence: zeroPrice.map((p) => `${p.url}: ${p.anomalies.filter((a) => a.includes("$0")).join("; ")}`).join(" | "),
    });
  }
  const broken = (audit.subpages?.checked ?? []).filter((page) => (page.status ?? 0) >= 400 || page.error);
  if (broken.length) {
    fixes.push({
      rank: 0,
      title: "Repair key subpages that crawlers cannot read",
      impact: "A menu, FAQ, or contact page that returns an error cannot be cited even if the homepage works.",
      effort: "medium",
      exactFix: `Restore a readable 200 response for ${broken.map((p) => p.url).join(", ")}.`,
      evidence: broken.map((p) => `${p.url}: ${p.status ?? p.error}`).join("; "),
    });
  }
  const dupes = (audit.subpages?.checked ?? []).filter((page) => page.duplicateTitle);
  if (dupes.length) {
    fixes.push({
      rank: 0,
      title: "Give key pages distinct titles",
      impact: "Duplicate titles make it harder for crawlers to tell the homepage from a menu, FAQ, or about page.",
      effort: "low",
      exactFix: `Write a unique title for ${dupes.map((p) => p.url).join(", ")}.`,
      evidence: dupes.map((p) => `${p.url}: ${p.title ?? "(none)"}`).join("; "),
    });
  }
  const subpageAlt = (audit.subpages?.checked ?? []).filter((page) => page.missingAlt >= 3);
  if (subpageAlt.length && audit.content.images.missingAlt < 3) {
    fixes.push({
      rank: 0,
      title: "Describe important images on key subpages",
      impact: "Missing alt text hides menu, product, or article facts from crawlers that do not interpret pixels.",
      effort: "low",
      exactFix: `Write short factual alt text for informative images on ${subpageAlt.map((p) => p.url).join(", ")}.`,
      evidence: subpageAlt.map((p) => `${p.url}: ${p.missingAlt} missing alt`).join("; "),
    });
  }

  const unique: PriorityFix[] = [];
  for (const fix of fixes) {
    if (!unique.some((u) => u.title === fix.title)) unique.push(fix);
  }
  const subpageTitles = new Set([
    "Correct $0.00 prices on a key menu or product page",
    "Repair key subpages that crawlers cannot read",
    "Give key pages distinct titles",
    "Describe important images on key subpages",
  ]);
  const top = unique.slice(0, 3);
  for (const fix of unique) {
    if (subpageTitles.has(fix.title) && !top.some((item) => item.title === fix.title)) top.push(fix);
  }
  return top.slice(0, 5).map((fix, i) => ({ ...fix, rank: i + 1 }));
}
