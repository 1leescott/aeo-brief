import { detectPriceAnomalies, extractInternalLinks, extractSitemapLocs, parseHtml } from "./html";
import { fetchPublic } from "./fetcher";
import { domainKey, normalizePublicUrl } from "./ssrf";
import type { SubpageCheck } from "./types";

const MAX_SUBPAGES = 5;
const CONCURRENCY = 2;
const SUBPAGE_LIMIT = 1_500_000;

const HINTS: { re: RegExp; score: number }[] = [
  { re: /\/(menu|menus)(\/|$)/i, score: 100 },
  { re: /\/catering(\/|$)/i, score: 96 },
  { re: /\/(services|service)(\/|$)/i, score: 92 },
  { re: /\/(pricing|prices|rates)(\/|$)/i, score: 90 },
  { re: /\/(faq|faqs|questions)(\/|$)/i, score: 88 },
  { re: /\/(about|our-story|story)(\/|$)/i, score: 82 },
  { re: /\/(contact|location|locations|hours|visit)(\/|$)/i, score: 80 },
  { re: /\/(order|ordering|shop|products)(\/|$)/i, score: 74 },
  { re: /\/(blog|articles|guides)(\/|$)/i, score: 60 },
];

const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|css|js|xml)(\?|$)|\/(wp-admin|cart|checkout|login|account|tag|category|author|feed|cdn-cgi)\b|sitemap/i;

function pathOf(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return "/";
  }
}

function scoreCandidate(url: string, text: string): number {
  const path = pathOf(url);
  if (path === "/" || path === "") return -1;
  if (SKIP.test(url)) return -1;
  let score = 10;
  for (const hint of HINTS) {
    if (hint.re.test(path) || hint.re.test(text)) score = Math.max(score, hint.score);
  }
  if (text && /menu|catering|service|pricing|faq|about|contact|hours|order/i.test(text)) {
    score += 8;
  }
  const depth = path.split("/").filter(Boolean).length;
  if (depth > 3) score -= 12;
  return score;
}

function sameSite(url: string, domain: string): boolean {
  try {
    return domainKey(url) === domain;
  } catch {
    return false;
  }
}

export function pickSubpageUrls(args: {
  homepageUrl: string;
  domain: string;
  homepageHtml: string | null;
  sitemapXml: string | null;
  extraSitemapXml: string[];
  lowPriorityUrls?: string[];
}): string[] {
  const scored = new Map<string, number>();
  const lowPriority = new Set(
    (args.lowPriorityUrls ?? []).map((url) => {
      try {
        return normalizePublicUrl(url).toString().replace(/\/$/, "");
      } catch {
        return "";
      }
    }).filter(Boolean),
  );
  const consider = (raw: string, text = "", fromNav = false) => {
    try {
      const parsed = normalizePublicUrl(raw);
      if (parsed.search) return;
      const normalized = parsed.toString();
      if (!sameSite(normalized, args.domain)) return;
      const key = normalized.replace(/\/$/, "") || normalized;
      let score = scoreCandidate(normalized, text);
      if (score < 0) return;
      if (fromNav) score += 18;
      if (lowPriority.has(key) && score < 60) score -= 25;
      scored.set(key, Math.max(scored.get(key) ?? 0, score));
    } catch {
      /* skip unsafe or invalid */
    }
  };

  if (args.sitemapXml) {
    for (const loc of extractSitemapLocs(args.sitemapXml)) consider(loc);
  }
  for (const xml of args.extraSitemapXml) {
    for (const loc of extractSitemapLocs(xml, 80)) consider(loc);
  }
  if (args.homepageHtml) {
    for (const link of extractInternalLinks(args.homepageHtml, args.homepageUrl)) {
      consider(link.href, link.text, true);
    }
  }

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_SUBPAGES)
    .map(([url]) => url);
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      out[current] = await fn(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

export async function checkSubpages(args: {
  urls: string[];
  homepageTitle: string | null;
}): Promise<SubpageCheck[]> {
  const checks = await mapPool(args.urls.slice(0, MAX_SUBPAGES), CONCURRENCY, async (url) => {
    const fetched = await fetchPublic(url, {
      limit: SUBPAGE_LIMIT,
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    });
    const anomalies: string[] = [];
    let title: string | null = null;
    let schemaTypes: string[] = [];
    let missingAlt = 0;
    if (fetched.body && (fetched.status ?? 0) < 400 && /<html|<title|<body/i.test(fetched.body.slice(0, 2000))) {
      const parsed = parseHtml(fetched.body, fetched.finalUrl || url);
      title = parsed.title;
      schemaTypes = parsed.types;
      missingAlt = parsed.images.missingAlt;
      anomalies.push(...detectPriceAnomalies(parsed.text));
      if (!parsed.title) anomalies.push("Missing title tag");
      if (parsed.h1.length === 0) anomalies.push("No H1 heading");
    } else if (fetched.status && fetched.status >= 400) {
      anomalies.push(`HTTP ${fetched.status}`);
    } else if (fetched.error) {
      anomalies.push(fetched.error);
    }
    const duplicateTitle = Boolean(
      title && args.homepageTitle && title.trim().toLowerCase() === args.homepageTitle.trim().toLowerCase(),
    );
    if (duplicateTitle) anomalies.push("Title duplicates the homepage title");
    return {
      url: fetched.finalUrl || url,
      status: fetched.status,
      title,
      duplicateTitle,
      schemaTypes,
      missingAlt,
      anomalies,
      error: fetched.error,
    } satisfies SubpageCheck;
  });

  const titles = new Map<string, number>();
  for (const check of checks) {
    const key = check.title?.trim().toLowerCase();
    if (!key) continue;
    titles.set(key, (titles.get(key) ?? 0) + 1);
  }
  return checks.map((check) => {
    const key = check.title?.trim().toLowerCase();
    if (key && (titles.get(key) ?? 0) > 1 && !check.duplicateTitle) {
      return {
        ...check,
        duplicateTitle: true,
        anomalies: [...check.anomalies, "Title duplicates another checked subpage"],
      };
    }
    return check;
  });
}
