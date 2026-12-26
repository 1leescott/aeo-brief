import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import type { JsonLdEntity } from "./types";

const BOILERPLATE_ALT = /^(image|img|photo|picture|icon|logo|banner|spacer|graphic|untitled|placeholder|dsc_?\d+|img_?\d+|image\d+)$/i;

const HIGH_VALUE: Record<string, string[]> = {
  Organization: ["name", "url", "logo", "sameAs"],
  LocalBusiness: ["name", "address", "telephone", "openingHours", "priceRange", "url", "sameAs"],
  Dentist: ["name", "address", "telephone", "openingHours", "priceRange", "url"],
  Restaurant: ["name", "address", "telephone", "openingHours", "servesCuisine", "url"],
  FAQPage: ["mainEntity"],
  Product: ["name", "offers"],
  Article: ["headline", "datePublished", "author"],
  BlogPosting: ["headline", "datePublished", "author"],
  BreadcrumbList: ["itemListElement"],
};

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function typeList(node: Record<string, unknown>): string[] {
  return asArray(node["@type"] as string | string[] | undefined).map(String);
}

function flattenJsonLd(value: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const item of value) flattenJsonLd(item, out);
    return;
  }
  if (!value || typeof value !== "object") return;
  const node = value as Record<string, unknown>;
  if (node["@graph"]) flattenJsonLd(node["@graph"], out);
  if (node["@type"] || node.name || node.headline) out.push(node);
}

function fieldPresent(node: Record<string, unknown>, field: string): boolean {
  if (field === "openingHours") {
    return node.openingHours != null || node.openingHoursSpecification != null;
  }
  if (field === "address") {
    return node.address != null;
  }
  const v = node[field];
  if (v == null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

export type ParsedHtml = {
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  lang: string | null;
  robotsMeta: string | null;
  openGraph: Record<string, string>;
  twitter: Record<string, string>;
  jsonLdBlockCount: number;
  invalidJsonLdCount: number;
  types: string[];
  entities: JsonLdEntity[];
  missingFields: string[];
  nameSignals: { source: string; value: string }[];
  h1: string[];
  h2: string[];
  questionHeadings: string[];
  faqPresent: boolean;
  socialLinksVisible: boolean;
  images: { total: number; missingAlt: number; emptyAlt: number; boilerplateAlt: number; samples: string[] };
  text: string;
};

function visibleText($: cheerio.CheerioAPI): string {
  $("script, style, noscript, svg").remove();
  return $("body").text().replace(/\s+/g, " ").trim();
}

function cleanMetaValue(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || /^(null|undefined|none|n\/a)$/i.test(trimmed)) return null;
  return trimmed;
}

function headingText($: cheerio.CheerioAPI, el: AnyNode): string {
  const clone = $(el).clone();
  clone.find("img, svg, i, script, style, noscript").remove();
  clone.find(".off-screen, .sr-only, .visually-hidden, .screen-reader-text, .visuallyhidden, [aria-hidden='true']").remove();
  return clone.text().replace(/\s+/g, " ").trim();
}

export function parseHtml(html: string, pageUrl: string): ParsedHtml {
  const $ = cheerio.load(html);
  const title = $("title").first().text().replace(/\s+/g, " ").trim() || null;
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || null;
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || null;
  const lang = $("html").attr("lang")?.trim() || null;
  const robotsMeta = $('meta[name="robots"]').attr("content")?.trim() || null;

  const openGraph: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const prop = $(el).attr("property");
    const content = cleanMetaValue($(el).attr("content"));
    if (prop && content) openGraph[prop] = content;
  });
  const twitter: Record<string, string> = {};
  $('meta[name^="twitter:"]').each((_, el) => {
    const name = $(el).attr("name");
    const content = cleanMetaValue($(el).attr("content"));
    if (name && content) twitter[name] = content;
  });

  const nodes: Record<string, unknown>[] = [];
  let jsonLdBlockCount = 0;
  let invalidJsonLdCount = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    jsonLdBlockCount += 1;
    const raw = $(el).text();
    try {
      flattenJsonLd(JSON.parse(raw), nodes);
    } catch {
      invalidJsonLdCount += 1;
    }
  });

  const types = [...new Set(nodes.flatMap((n) => typeList(n)))];
  const entities: JsonLdEntity[] = nodes.slice(0, 40).map((node) => {
    const t = typeList(node);
    const fields: Record<string, boolean> = {};
    const wanted = new Set(t.flatMap((type) => HIGH_VALUE[type] ?? ["name"]));
    for (const field of wanted) fields[field] = fieldPresent(node, field);
    const name =
      (typeof node.name === "string" && node.name) ||
      (typeof node.headline === "string" && node.headline) ||
      null;
    return { types: t, name, fields };
  });

  const missingFields: string[] = [];
  for (const entity of entities) {
    for (const type of entity.types) {
      const wanted = HIGH_VALUE[type];
      if (!wanted) continue;
      for (const field of wanted) {
        if (!entity.fields[field]) missingFields.push(`${type}.${field}`);
      }
    }
  }

  const nameSignals: { source: string; value: string }[] = [];
  if (title) nameSignals.push({ source: "title", value: title });
  if (openGraph["og:site_name"]) nameSignals.push({ source: "og:site_name", value: openGraph["og:site_name"] });
  if (openGraph["og:title"]) nameSignals.push({ source: "og:title", value: openGraph["og:title"] });
  for (const entity of entities) {
    if (entity.name) nameSignals.push({ source: entity.types.join("/") || "json-ld", value: entity.name });
  }

  const h1 = $("h1")
    .map((_, el) => headingText($, el))
    .get()
    .filter(Boolean)
    .slice(0, 12);
  const h2 = $("h2")
    .map((_, el) => headingText($, el))
    .get()
    .filter(Boolean)
    .slice(0, 24);
  const headings = [...h1, ...h2, ...$("h3").map((_, el) => headingText($, el)).get()];
  const questionHeadings = headings.filter((h) => /\?$/.test(h) || /^(who|what|when|where|why|how|do|does|can|is|are|should)\b/i.test(h)).slice(0, 16);

  const faqPresent =
    types.includes("FAQPage") ||
    $("[itemtype*='FAQPage']").length > 0 ||
    questionHeadings.length >= 2 ||
    /frequently asked questions|\bfaqs?\b/i.test($("body").text());
  const socialLinksVisible = $("a[href]").toArray().some((el) => {
    const href = $(el).attr("href") ?? "";
    return /(?:facebook\.com|instagram\.com|yelp\.com|google\.com\/maps|maps\.google\.|g\.page|maps\.app\.goo\.gl|linkedin\.com|twitter\.com|x\.com|tiktok\.com|nextdoor\.com|bbb\.org)/i.test(href);
  });

  let missingAlt = 0;
  let emptyAlt = 0;
  let boilerplateAlt = 0;
  const samples: string[] = [];
  const imgs = $("img");
  imgs.each((_, el) => {
    const alt = $(el).attr("alt");
    const src = $(el).attr("src") || "";
    if (alt == null) {
      missingAlt += 1;
      if (samples.length < 6) samples.push(`missing alt: ${src.slice(0, 80)}`);
    } else if (alt.trim() === "") {
      emptyAlt += 1;
    } else if (BOILERPLATE_ALT.test(alt.trim()) || /\.(jpe?g|png|gif|webp|svg)$/i.test(alt.trim())) {
      boilerplateAlt += 1;
      if (samples.length < 6) samples.push(`boilerplate alt "${alt.trim()}": ${src.slice(0, 60)}`);
    }
  });

  const text = visibleText($);
  void pageUrl;

  return {
    title,
    metaDescription,
    canonical,
    lang,
    robotsMeta,
    openGraph,
    twitter,
    jsonLdBlockCount,
    invalidJsonLdCount,
    types,
    entities,
    missingFields: [...new Set(missingFields)],
    nameSignals,
    h1,
    h2,
    questionHeadings,
    faqPresent,
    socialLinksVisible,
    images: { total: imgs.length, missingAlt, emptyAlt, boilerplateAlt, samples },
    text,
  };
}

export function detectFacts(text: string, htmlHasTel: boolean): {
  hours: boolean;
  phone: boolean;
  address: boolean;
  pricing: boolean;
  evidence: string[];
} {
  const evidence: string[] = [];
  const hours = /\b(hours|open(?:ing)? hours|monday|mon(?:day)?\s*[-–]|tue(?:sday)?|wednesday|thursday|friday|saturday|sunday)\b/i.test(text);
  const phone = htmlHasTel || /(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/.test(text);
  const address = /\b\d{1,6}\s+[A-Z][A-Za-z0-9.'-]+(?:\s+[A-Z][A-Za-z0-9.'-]+){0,4}\s+(?:st|street|ave|avenue|rd|road|blvd|drive|dr|lane|ln|way|court|ct)\b/i.test(text);
  const pricing = /(?:\$\s?\d|\bprice(?:s|ing)?\b|\bfrom\s+\$|\bcost\b|\binsurance\b)/i.test(text);
  if (hours) evidence.push("Hours language found in page text");
  if (phone) evidence.push("Phone number found in page text or tel: link");
  if (address) evidence.push("Street-address pattern found in page text");
  if (pricing) evidence.push("Pricing or cost language found in page text");
  return { hours, phone, address, pricing, evidence };
}

export function nameInconsistencies(
  signals: { source: string; value: string }[],
  businessName: string | null,
): string[] {
  const issues: string[] = [];
  const cleaned = signals
    .map((s) => ({ ...s, token: normalizeName(s.value) }))
    .filter((s) => s.token.length >= 3);
  if (businessName) {
    const target = normalizeName(businessName);
    for (const signal of cleaned) {
      if (signal.source === "title" || signal.source === "og:title") continue;
      if (target && signal.token && !signal.token.includes(target) && !target.includes(signal.token)) {
        issues.push(
          `Provided business name "${businessName}" does not match ${signal.source} "${signal.value}".`,
        );
      }
    }
  }
  const entityNames = cleaned.filter((s) => s.source !== "title" && s.source !== "og:title");
  const site = cleaned.find((s) => s.source === "og:site_name");
  if (site) {
    for (const entity of entityNames) {
      if (!entity.token.includes(site.token) && !site.token.includes(entity.token)) {
        issues.push(`og:site_name "${site.value}" does not match ${entity.source} name "${entity.value}".`);
      }
    }
  }
  return [...new Set(issues)].slice(0, 8);
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|llc|inc|ltd|co|company|and)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countSitemapUrls(xml: string): { urlCount: number; isIndex: boolean; childLocs: string[] } {
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const locs = [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
  if (isIndex) {
    return { urlCount: 0, isIndex: true, childLocs: locs.slice(0, 8) };
  }
  return { urlCount: locs.length, isIndex: false, childLocs: [] };
}

export function extractSitemapLocs(xml: string, limit = 200): string[] {
  return [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, limit);
}

export function extractInternalLinks(html: string, baseUrl: string): { href: string; text: string }[] {
  const $ = cheerio.load(html);
  const base = new URL(baseUrl);
  const out: { href: string; text: string }[] = [];
  $("a[href]").each((_, el) => {
    const raw = $(el).attr("href")?.trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:") || raw.startsWith("javascript:")) {
      return;
    }
    try {
      const url = new URL(raw, base);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      if (url.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) return;
      url.hash = "";
      out.push({ href: url.toString(), text: $(el).text().replace(/\s+/g, " ").trim().slice(0, 80) });
    } catch {
      /* ignore bad hrefs */
    }
  });
  return out.slice(0, 120);
}

export function detectPriceAnomalies(text: string): string[] {
  const zeroCents = text.match(/\$\s*0\.00\b/g) ?? [];
  const zeroDollars = text.match(/\$\s*0(?!\.\d)\b/g) ?? [];
  const notes: string[] = [];
  if (zeroCents.length) notes.push(`Found ${zeroCents.length} "$0.00" price mention(s)`);
  else if (zeroDollars.length) notes.push(`Found ${zeroDollars.length} "$0" price mention(s)`);
  return notes;
}
