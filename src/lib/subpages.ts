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
  { re: /\/(about|about-us|our-story|story)(\/|$)/i, score: 82 },
  { re: /\/(contact|contact-us|location|locations|hours|visit)(\/|$)/i, score: 80 },
  { re: /\/(order|ordering|shop|products)(\/|$)/i, score: 74 },
  { re: /\/(blog|articles|guides)(\/|$)/i, score: 60 },
];

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|css|js|xml)(\?|$)/i;
const SKIP_PATH =
  /(?:^|\/)(?:wp-admin|wp-login\.php|wp-json|xmlrpc\.php|cart|checkout|login|log-in|signin|sign-in|signup|sign-up|create-account|register|reset|password|account|my-account|accessibility(?:-[^/?#]*)?|privacy(?:-[^/?#]*)?|terms(?:-[^/?#]*)?|cookies?|legal|disclaimer|feed|cdn-cgi|tag|category|author)(?:\/|$)/i;
const SKIP_JOBS =
  /(?:^|[\/_-])(?:jobs?|careers?|hiring|employment)(?:[\/_-]|$)|(?:^|\/)join[-_]?(?:our|the)[-_]?team(?:\/|$)/i;
const SKIP_CONFIRM =
  /(?:^|\/)(?:[^/]*[-_])?(?:booking-confirmation|order-confirmation|thank-you|thankyou|thanks|confirmation|receipt|success)(?:[-_][^/]*)?(?:\/|$)/i;
const SKIP_ACCOUNT_APP = /(?:^|\/)m\/(?:login|create|create-account|reset|account|bookings)(?:\/|$)/i;
const STATE =
  "al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|ia|id|il|in|ks|ky|la|ma|md|me|mi|mn|mo|ms|mt|nc|nd|ne|nh|nj|nm|nv|ny|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|va|vt|wa|wi|wv|wy";
const LOCATION_SLUG = new RegExp(`(?:^|-)(?:${STATE})$`, "i");
const CORE_LEAF =
  /^(about|about-us|our-story|story|contact|contact-us|menu|menus|food-menu|drink-menu|faq|faqs|hours|visit|services|service|catering|pricing|prices)$/i;

function pathOf(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return "/";
  }
}

function segments(path: string): string[] {
  return path.split("/").filter(Boolean);
}

function skipped(url: string): boolean {
  const path = pathOf(url);
  return (
    SKIP_EXT.test(url) ||
    SKIP_PATH.test(path) ||
    SKIP_JOBS.test(path) ||
    SKIP_CONFIRM.test(path) ||
    SKIP_ACCOUNT_APP.test(path) ||
    /sitemap/i.test(url)
  );
}

function scoreCandidate(url: string, text: string): number {
  const path = pathOf(url);
  if (path === "/" || path === "") return -1;
  if (skipped(url)) return -1;
  let score = 10;
  for (const hint of HINTS) {
    if (hint.re.test(path) || hint.re.test(text)) score = Math.max(score, hint.score);
  }
  if (text && /menu|catering|service|pricing|faq|about|contact|hours|order|visit/i.test(text)) {
    score += 8;
  }
  const depth = segments(path).length;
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

type LocationScope = { prefix: string; slug: string };

function locationLike(segment: string): boolean {
  return LOCATION_SLUG.test(segment) || /nations/i.test(segment);
}

function locationScope(homepageUrl: string): LocationScope | null {
  const parts = segments(pathOf(homepageUrl));
  const index = parts.findIndex((part) => locationLike(part));
  if (index < 0) return null;
  return {
    prefix: parts.slice(0, index + 1).join("/").toLowerCase(),
    slug: parts[index].toLowerCase(),
  };
}

function inLocationScope(path: string, scope: LocationScope): boolean {
  const clean = path.replace(/\/$/, "").toLowerCase() || "/";
  return clean === `/${scope.prefix}` || clean.startsWith(`/${scope.prefix}/`);
}

function siblingLocation(path: string, scope: LocationScope): boolean {
  const parts = segments(path).map((part) => part.toLowerCase());
  if (parts.some((part) => part !== scope.slug && locationLike(part))) return true;
  const prefixParts = scope.prefix.split("/");
  if (prefixParts.length < 2) return false;
  const parent = prefixParts.slice(0, -1);
  return parts.length > parent.length && parent.every((part, index) => parts[index] === part) && parts[parent.length] !== scope.slug;
}

function catalogParent(path: string, scope: LocationScope | null): string | null {
  const parts = segments(path);
  if (parts.length < 2) return null;
  if (scope && inLocationScope(path, scope)) return null;
  const leaf = parts[parts.length - 1] ?? "";
  if (CORE_LEAF.test(leaf) || /(?:^|-)(menu|about|contact|faq|hours)$/i.test(leaf)) return null;
  return parts.slice(0, -1).join("/").toLowerCase();
}

function samePage(url: string, homepageUrl: string): boolean {
  try {
    const left = normalizePublicUrl(url);
    const right = normalizePublicUrl(homepageUrl);
    const leftPath = left.pathname.replace(/\/$/, "") || "/";
    const rightPath = right.pathname.replace(/\/$/, "") || "/";
    return domainKey(left) === domainKey(right) && leftPath === rightPath;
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
  const scope = locationScope(args.homepageUrl);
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
      if (samePage(normalized, args.homepageUrl)) return;
      const key = normalized.replace(/\/$/, "") || normalized;
      let score = scoreCandidate(normalized, text);
      if (score < 0) return;
      if (fromNav) score += 18;
      if (lowPriority.has(key) && score < 60) score -= 25;
      if (scope) {
        const path = pathOf(normalized);
        if (siblingLocation(path, scope)) return;
        if (inLocationScope(path, scope)) score += 45;
      }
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

  const ranked = [...scored.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const candidatePaths = new Set(ranked.map(([url]) => pathOf(url).replace(/\/$/, "").toLowerCase() || "/"));
  const picked: string[] = [];
  const catalogParents = new Set<string>();
  for (const [url, score] of ranked) {
    if (picked.length >= MAX_SUBPAGES) break;
    if (score < 0) continue;
    const parent = catalogParent(pathOf(url), scope);
    if (parent && (catalogParents.has(parent) || candidatePaths.has(`/${parent}`))) continue;
    if (parent) catalogParents.add(parent);
    picked.push(url);
  }
  return picked;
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
    const finalUrl = fetched.finalUrl || url;
    if (skipped(finalUrl)) {
      return null;
    }
    const duplicateTitle = Boolean(
      title && args.homepageTitle && title.trim().toLowerCase() === args.homepageTitle.trim().toLowerCase(),
    );
    if (duplicateTitle) anomalies.push("Title duplicates the homepage title");
    return {
      url: finalUrl,
      status: fetched.status,
      title,
      duplicateTitle,
      schemaTypes,
      missingAlt,
      anomalies,
      error: fetched.error,
    } satisfies SubpageCheck;
  });

  const kept = checks.filter((check): check is SubpageCheck => check !== null);
  const titles = new Map<string, number>();
  for (const check of kept) {
    const key = check.title?.trim().toLowerCase();
    if (!key) continue;
    titles.set(key, (titles.get(key) ?? 0) + 1);
  }
  return kept.map((check) => {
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
