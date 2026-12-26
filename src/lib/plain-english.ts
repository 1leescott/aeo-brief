import { subpagePath } from "./brief-view";
import { expectsPostedPrices } from "./questions";
import type { AuditResult, BuyerQuestion, ChangeBrief, PriorityFix, SnapshotRow, SubpageCheck } from "./types";

export type ReadinessBadge = "Good" | "Needs Attention" | "Blocked";

export type PlainChecklistItem = {
  label: string;
  badge: ReadinessBadge;
  detail: string;
};

export type PlainPageRow = {
  path: string;
  status: "Working" | "Broken";
  title: string;
  note: string;
  issue: boolean;
};

export type PlainFix = {
  rank: number;
  headline: string;
  badge: "Quick fix" | "Medium" | "Larger fix";
  found: string;
  why: string;
  todo: string;
};

export type PlainBrief = {
  bottomLine: [string, string];
  checklist: PlainChecklistItem[];
  pages: PlainPageRow[];
  pageSummary: string | null;
  fixes: PlainFix[];
  changeNote: string | null;
  firstCheck: boolean;
};

const PAGE_NAMES: { test: RegExp; name: string }[] = [
  { test: /^\/menu\/catering\/?$/i, name: "Catering page" },
  { test: /^\/menu\/?$/i, name: "Menu page" },
  { test: /^\/catering\/?$/i, name: "Catering page" },
  { test: /^\/contact\/?$/i, name: "Contact page" },
  { test: /^\/about\/?$/i, name: "About page" },
  { test: /^\/(faq|faqs|page\/faqs)\/?$/i, name: "FAQ page" },
  { test: /^\/(story|our-story)\/?$/i, name: "Story page" },
  { test: /^\/blog\/?$/i, name: "Blog page" },
  { test: /^\/follow\/?$/i, name: "Follow page" },
];

export function friendlyPageName(path: string): string {
  const clean = path.replace(/\/$/, "") || "/";
  for (const item of PAGE_NAMES) {
    if (item.test.test(path) || item.test.test(clean)) return item.name;
  }
  if (clean === "/") return "Home page";
  return clean;
}

function effortBadge(effort: PriorityFix["effort"]): PlainFix["badge"] {
  if (effort === "low") return "Quick fix";
  if (effort === "high") return "Larger fix";
  return "Medium";
}

function botsOf(audit: AuditResult, klass: "search" | "ai_retrieval") {
  return audit.robots.bots.filter((bot) => bot.class === klass);
}

function accessBadge(audit: AuditResult, klass: "search" | "ai_retrieval"): ReadinessBadge {
  const bots = botsOf(audit, klass);
  if (bots.some((bot) => bot.status === "blocked")) return "Blocked";
  if (!audit.robots.present && audit.robots.fetch.status !== 404) return "Needs Attention";
  if (bots.some((bot) => bot.status === "unknown" || bot.status === "partial")) return "Needs Attention";
  return "Good";
}

function pageReadable(audit: AuditResult): boolean {
  const status = audit.page.status ?? 0;
  return Boolean(audit.page.htmlParsed && status >= 200 && status < 300);
}

function securityBlockedCheck(audit: AuditResult): boolean {
  const status = audit.page.status ?? 0;
  const blob = `${audit.page.note ?? ""} ${audit.page.error ?? ""} ${audit.page.title ?? ""}`;
  const challenge = /cloudflare|bot-challenge|just a moment|challenge-platform|checking your browser|attention required/i.test(blob);
  return status === 403 || challenge;
}

function postedPricesExpected(audit: AuditResult): boolean {
  return expectsPostedPrices(audit.input.businessType, audit.input.niche, audit.input.businessName);
}

function pageIssues(pages: SubpageCheck[]): SubpageCheck[] {
  return pages.filter(
    (page) =>
      (page.status ?? 0) >= 400 ||
      Boolean(page.error) ||
      page.duplicateTitle ||
      page.missingAlt >= 3 ||
      page.anomalies.some((item) => item.includes("$0") || /missing title/i.test(item)),
  );
}

function duplicatePartner(page: SubpageCheck, pages: SubpageCheck[], homepageTitle: string | null): string {
  const title = page.title?.trim().toLowerCase();
  const other = pages.find((item) => item.url !== page.url && item.title?.trim().toLowerCase() === title);
  if (other) return friendlyPageName(subpagePath(other.url));
  if (homepageTitle && title === homepageTitle.trim().toLowerCase()) return "Home page";
  return "another important page";
}

function plainPageNote(page: SubpageCheck, pages: SubpageCheck[], homepageTitle: string | null): string {
  if ((page.status ?? 0) >= 400 || page.error) return "This page did not open during the check.";
  if (page.duplicateTitle) return `Same title as the ${duplicatePartner(page, pages, homepageTitle)}`;
  if (page.anomalies.some((item) => item.includes("$0"))) return "A price on this page shows as zero.";
  if (page.missingAlt >= 3) return `${page.missingAlt} images have no short description.`;
  if (!page.title) return "This page has no visible title.";
  return "Looks distinct and reachable.";
}

function businessInfoItem(audit: AuditResult): PlainChecklistItem {
  if (!audit.page.htmlParsed) {
    return {
      label: "Business info easy for AI to read",
      badge: "Needs Attention",
      detail: "The homepage could not be read, so business details could not be checked.",
    };
  }
  if (audit.structuredData.jsonLdBlockCount === 0) {
    return {
      label: "Business info easy for AI to read",
      badge: "Needs Attention",
      detail: "Missing — search tools have to guess your core business details.",
    };
  }
  const faqBit = audit.content.faqPresent || audit.structuredData.types.includes("FAQPage")
    ? "key business details and FAQs are structured so AI tools can read them accurately"
    : "key business details are structured so AI tools can read them";
  if (audit.structuredData.missingFields.length) {
    const missingProfiles = audit.structuredData.missingFields.some((field) => field.endsWith(".sameAs"));
    const profileBit = missingProfiles
      ? audit.content.socialLinksVisible
        ? "the social or directory links on the page aren't connected in the behind-the-scenes business details"
        : "your social or directory profiles aren't tied into the behind-the-scenes business details"
      : "some official profile or contact details are still missing";
    return {
      label: "Business info easy for AI to read",
      badge: "Needs Attention",
      detail: `Partial — ${faqBit}, but ${profileBit}.`,
    };
  }
  return {
    label: "Business info easy for AI to read",
    badge: "Good",
    detail: `Clear — ${faqBit}.`,
  };
}

function keyPagesItem(audit: AuditResult): PlainChecklistItem {
  const pages = audit.subpages?.checked ?? [];
  if (!audit.subpages?.enabled) {
    return {
      label: "Key pages checked",
      badge: "Needs Attention",
      detail: "Important pages were not checked in this run.",
    };
  }
  if (pages.length === 0) {
    return {
      label: "Key pages checked",
      badge: "Needs Attention",
      detail: "No important extra pages were found to check.",
    };
  }
  const issues = pageIssues(pages);
  if (issues.length === 0) {
    return {
      label: "Key pages checked",
      badge: "Good",
      detail: `${pages.length} important pages checked — all look distinct and reachable.`,
    };
  }
  return {
    label: "Key pages checked",
    badge: "Needs Attention",
    detail: `${pages.length} important pages checked — ${issues.length} issue${issues.length === 1 ? "" : "s"} found.`,
  };
}

function duplicateTitleFound(dupes: SubpageCheck[], homepageTitle: string | null): string {
  const names = [...new Set(dupes.map((page) => friendlyPageName(subpagePath(page.url))))];
  if (names.length === 1) {
    const page = dupes[0];
    const sameAsHome = Boolean(
      homepageTitle && page.title && page.title.trim().toLowerCase() === homepageTitle.trim().toLowerCase(),
    );
    return sameAsHome
      ? `Your ${names[0]} uses the same page title as your Home page.`
      : `Your ${names[0]} uses the same page title as another important page.`;
  }
  if (names.length === 2) return `Your ${names[0]} and ${names[1]} share the same page title.`;
  if (names.length > 2) {
    return `Your ${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]} share the same page title.`;
  }
  return "Two important pages are using the same page title.";
}

function workingPages(audit: AuditResult): SubpageCheck[] {
  return (audit.subpages?.checked ?? []).filter((page) => (page.status ?? 0) > 0 && (page.status ?? 0) < 400 && !page.error);
}

function checkedFaqPage(audit: AuditResult): SubpageCheck | null {
  return (
    workingPages(audit).find((page) => {
      const path = subpagePath(page.url);
      return /faq/i.test(path) || /faq/i.test(page.title ?? "") || page.schemaTypes.includes("FAQPage");
    }) ?? null
  );
}

function checkedPricingPage(audit: AuditResult): SubpageCheck | null {
  return (
    workingPages(audit).find((page) => {
      const path = subpagePath(page.url);
      return /pric/i.test(path) || /pric|fees/i.test(page.title ?? "");
    }) ?? null
  );
}

function missingHomepageFacts(audit: AuditResult): string[] {
  const facts = audit.content.facts;
  const publisher = audit.input.businessType === "publisher";
  if (publisher) return [];
  return [
    !facts.hours && audit.input.businessType !== "ecommerce" ? "hours" : null,
    !facts.phone && audit.input.businessType !== "ecommerce" ? "phone number" : null,
    !facts.address && audit.input.businessType !== "ecommerce" ? "street address" : null,
    postedPricesExpected(audit) && !facts.pricing ? "prices" : null,
  ].filter((item): item is string => Boolean(item));
}

function joinFacts(items: string[]): string {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function plainFix(fix: PriorityFix, audit: AuditResult): PlainFix {
  const title = fix.title.toLowerCase();
  const pages = audit.subpages?.checked ?? [];
  const dupes = pages.filter((page) => page.duplicateTitle);
  const catering = dupes.find((page) => /catering/i.test(page.url));
  const menu = dupes.find((page) => /\/menu\/?$/i.test(subpagePath(page.url)));

  if (title.includes("distinct titles") || title.includes("page title")) {
    const found =
      catering && menu
        ? "Your Catering page currently uses the same page title as your Menu page."
        : duplicateTitleFound(dupes, audit.page.title);
    return {
      rank: fix.rank,
      headline:
        catering && menu ? "Give your Catering page its own clear page title" : "Give each important page its own clear title",
      badge: effortBadge(fix.effort),
      found,
      why: "When two pages share a title, Google and AI search tools have a harder time pointing customers to the right page.",
      todo:
        catering && menu
          ? "Give the Catering page a unique title that clearly says it is the catering page."
          : "Give each of those pages a unique title that says what the page is about.",
    };
  }
  if (title.includes("public page readable") || title.includes("could not be fetched") || title.includes("could not be read")) {
    if (securityBlockedCheck(audit)) {
      return {
        rank: fix.rank,
        headline: "Confirm search tools and AI assistants can still read the site",
        badge: effortBadge(fix.effort),
        found: "Your site's security settings blocked this automated visibility check.",
        why: "A security setting can stop this check even when the public site still works for customers.",
        todo: "Ask your web person to confirm that legitimate search tools and AI assistants aren't being blocked too.",
      };
    }
    return {
      rank: fix.rank,
      headline: "Make sure the public website opens normally",
      badge: effortBadge(fix.effort),
      found: "The homepage did not open cleanly during this check.",
      why: "If customers and search tools cannot open the page, nothing else on the site can be found or recommended.",
      todo: "Ask your web person to make the public homepage load normally for visitors and search tools.",
    };
  }
  if (title.includes("google and bing") || title.includes("traditional search") || title.includes("let google")) {
    return {
      rank: fix.rank,
      headline: "Let Google and other search tools read your website",
      badge: effortBadge(fix.effort),
      found: "Your search settings currently block traditional search tools from reading the site.",
      why: "If Google cannot read the site, customers searching for you are less likely to find the business.",
      todo: "Ask your web person to allow Google and other traditional search tools to read the public pages.",
    };
  }
  if (title.includes("ai search")) {
    return {
      rank: fix.rank,
      headline: "Let AI search assistants read the pages you want recommended",
      badge: effortBadge(fix.effort),
      found: "Your search settings currently block AI search assistants from reading the site.",
      why: "If those assistants cannot read the pages, they cannot use your site when a customer asks for a recommendation.",
      todo: "Ask your web person to allow AI search assistants to read the public pages you want customers to find.",
    };
  }
  if (title.includes("https") || title.includes("secure")) {
    return {
      rank: fix.rank,
      headline: "Turn on the secure version of your website",
      badge: effortBadge(fix.effort),
      found: "The public site is not using a secure connection.",
      why: "Customers and search tools treat a secure site as the normal, trustworthy version of the business.",
      todo: "Ask your web person to turn on the secure site address and send visitors there automatically.",
    };
  }
  if (title.includes("social and directory") || title.includes("official") || title.includes("business card") || title.includes("identity card") || title.includes("missing business")) {
    const missingProfiles = audit.structuredData.missingFields.some((field) => field.endsWith(".sameAs"));
    const visibleProfiles = Boolean(audit.content.socialLinksVisible);
    const partialDetails = audit.structuredData.jsonLdBlockCount > 0;
    return {
      rank: fix.rank,
      headline: missingProfiles
        ? "Connect your official social and directory profiles"
        : "Make your core business details easy for Google and AI search tools to read",
      badge: effortBadge(fix.effort),
      found: missingProfiles
        ? visibleProfiles
          ? "Social or directory links are on the page, but those profiles aren't connected in the behind-the-scenes business details that search and AI tools read."
          : "Your social or directory profiles aren't tied into the behind-the-scenes business details that search and AI tools read."
        : partialDetails
          ? "Some core business details are already published, but a few are still missing or incomplete."
          : "The homepage does not clearly publish the core facts about this business.",
      why: missingProfiles && partialDetails
        ? "Connecting your official profiles helps Google and AI tools confirm they belong to the same business instead of treating them as separate listings."
        : "When those details are unclear, Google and AI search tools have to guess the business name, place, and contact facts.",
      todo: missingProfiles
        ? visibleProfiles
          ? "Ask your web person to connect the social and directory profiles already linked on the page to the behind-the-scenes business details."
          : "Ask your web person to tie the official social and directory profiles into the behind-the-scenes business details."
        : partialDetails
          ? "Ask your web person to fill in the missing business details so search tools can read the full set."
          : "Ask your web person to publish the business name, location, and contact details in a form search tools can read.",
    };
  }
  if (title.includes("questions customers") || title.includes("faq")) {
    const faqPage = checkedFaqPage(audit);
    const faqLabel = faqPage && (/faq/i.test(subpagePath(faqPage.url)) || /faq/i.test(faqPage.title ?? ""))
      ? "Your FAQ page is available"
      : "A checked page already answers customer questions";
    return {
      rank: fix.rank,
      headline: faqPage ? "Make your customer answers easy to find on the homepage" : "Answer the questions customers actually ask",
      badge: effortBadge(fix.effort),
      found: faqPage
        ? `${faqLabel}, but the homepage does not clearly answer common customer questions.`
        : "The homepage does not clearly answer common customer questions.",
      why: "AI search tools are more likely to recommend a page that states the question and gives a direct, factual answer.",
      todo: faqPage
        ? "Put the top customer questions and short answers on the homepage, and keep those answers easy for search tools to read."
        : "Add a short FAQ with real customer questions and a few plain sentences answering each one.",
    };
  }
  if (title.includes("who publishes") || title.includes("hours, phone") || title.includes("visible page text") || title.includes("homepage facts")) {
    if (audit.input.businessType === "publisher") {
      return {
        rank: fix.rank,
        headline: "Say who publishes this site and how readers can follow it",
        badge: effortBadge(fix.effort),
        found: "The homepage does not clearly say who publishes the site or how readers can follow it.",
        why: "Readers and search tools rely on those facts being easy to read, not hidden in images or other sites.",
        todo: "Add the publisher name and a clear contact or follow path in plain text on the homepage.",
      };
    }
    const pricingPage = postedPricesExpected(audit) ? checkedPricingPage(audit) : null;
    const missing = missingHomepageFacts(audit).filter((item) => !(item === "prices" && pricingPage));
    const named = missing.length ? joinFacts(missing) : "a few customer facts";
    const pricingNote = pricingPage && postedPricesExpected(audit) && !audit.content.facts.pricing ? " Prices are on your Pricing page." : "";
    return {
      rank: fix.rank,
      headline: missing.length ? `Put your ${named} in visible homepage text` : "Make homepage customer facts easy to see",
      badge: effortBadge(fix.effort),
      found: `The homepage does not clearly show your ${named}.${pricingNote}`,
      why: "Customers and AI search tools rely on those facts being easy to read on the homepage, not only on another page or in an image.",
      todo: missing.length
        ? `Add your ${named} in plain text on the homepage, footer, or about page.`
        : "Keep the homepage facts easy to read, and make sure prices stay clear on the pricing page.",
    };
  }
  if (title.includes("clear title") || title.includes("main heading")) {
    const missingTitle = !audit.page.title?.trim();
    const missingHeading = audit.content.h1.length === 0;
    if (missingHeading && !missingTitle) {
      return {
        rank: fix.rank,
        headline: "Give the homepage one clear main heading",
        badge: effortBadge(fix.effort),
        found: "The homepage has a clear title, but it does not have one main heading.",
        why: "A main heading tells customers and search tools what the page is about as soon as it opens.",
        todo: "Add one main heading that names the business and what it offers.",
      };
    }
    if (missingTitle && !missingHeading) {
      return {
        rank: fix.rank,
        headline: "Give the homepage a clear title",
        badge: effortBadge(fix.effort),
        found: "The homepage is missing a clear title.",
        why: "The title is one of the first things search tools store when deciding what a page is about.",
        todo: "Set a short homepage title that names the business and what it offers.",
      };
    }
    return {
      rank: fix.rank,
      headline: "Give the homepage a clear title and one main heading",
      badge: effortBadge(fix.effort),
      found: "The homepage is missing a clear title and a main heading.",
      why: "The title is one of the first things search tools store when deciding what a page is about.",
      todo: "Set a short homepage title and one main heading that name the business and what it offers.",
    };
  }
  if (title.includes("sitemap") || title.includes("find the key pages")) {
    return {
      rank: fix.rank,
      headline: "Publish a page list so search tools can find the important pages",
      badge: effortBadge(fix.effort),
      found: "The site does not publish a list of its important pages.",
      why: "Without that list, search tools can miss menu, contact, or FAQ pages even when the homepage works.",
      todo: "Ask your web person to publish a page list and point search tools to it.",
    };
  }
  if (title.includes("images")) {
    return {
      rank: fix.rank,
      headline: "Add short descriptions to important images",
      badge: effortBadge(fix.effort),
      found: "Several important images have no short description.",
      why: "Search tools cannot see pictures, so a missing description hides facts that customers would otherwise read.",
      todo: "Add a short factual description to each informative image.",
    };
  }
  if (title.includes("preferred") || title.includes("canonical")) {
    return {
      rank: fix.rank,
      headline: "Choose one preferred address for the homepage",
      badge: effortBadge(fix.effort),
      found: "The homepage does not declare one preferred address.",
      why: "If the same page can be reached at more than one address, search tools may split attention across those copies.",
      todo: "Ask your web person to mark one homepage address as the preferred one.",
    };
  }
  if (title.includes("$0") || title.includes("zero")) {
    return {
      rank: fix.rank,
      headline: "Correct prices that show as zero",
      badge: effortBadge(fix.effort),
      found: "A key menu or product page shows a price of zero.",
      why: "A zero price is a factual error that customers and AI search tools can repeat.",
      todo: "Replace the zero prices with the real price, or remove the item.",
    };
  }
  if (title.includes("cannot read") || title.includes("repair key")) {
    return {
      rank: fix.rank,
      headline: "Repair important pages that did not open",
      badge: effortBadge(fix.effort),
      found: "At least one important page did not open during the check.",
      why: "A menu, FAQ, or contact page that fails to open cannot help a customer or a search tool.",
      todo: "Ask your web person to restore those pages so they open normally.",
    };
  }
  return {
    rank: fix.rank,
    headline: "Make this page clearer for customers and search tools",
    badge: effortBadge(fix.effort),
    found: "This check found a cleanup item on the public website.",
    why: "Clear, accurate pages are easier for customers to find in Google and AI search.",
    todo: "Ask your web person to review this item and make the public page clearer.",
  };
}

function bottomLine(audit: AuditResult, fixes: PlainFix[]): [string, string] {
  const cleanups = fixes.length;
  const cleanupBit =
    cleanups === 0
      ? "with no urgent cleanup showing up in this check"
      : `with ${cleanups} ${fixes.every((fix) => fix.badge === "Quick fix") ? "quick " : ""}cleanup${cleanups === 1 ? "" : "s"} to make`;

  if (securityBlockedCheck(audit)) {
    return [
      "Your site's security settings blocked this automated visibility check.",
      "It's worth confirming with your web person that legitimate search tools and AI assistants aren't being blocked too.",
    ];
  }
  if (!pageReadable(audit)) {
    return [
      "Your website did not open cleanly during this check, so customers and search tools may not be able to read it.",
      "Start by making the public homepage load normally before any other cleanup.",
    ];
  }
  const search = accessBadge(audit, "search");
  const ai = accessBadge(audit, "ai_retrieval");
  const first = fixes[0];
  const second = first
    ? `${first.found} ${first.why}`
    : "The important pages we checked look reachable and clearly labeled.";

  if (search === "Blocked" && ai === "Blocked") {
    return [
      `Your website opens, but Google and AI search assistants are currently blocked from reading it, ${cleanupBit}.`,
      "Until those blocks are removed, customers searching for the business are less likely to find it.",
    ];
  }
  if (search === "Blocked") {
    return [
      "Your website opens, but traditional search tools are currently blocked from reading it.",
      "Until that block is removed, customers searching on Google are less likely to find the business.",
    ];
  }
  if (ai === "Blocked") {
    return [
      search === "Good"
        ? `Your website is open to Google, but AI search assistants are currently blocked from reading it, ${cleanupBit}.`
        : `Your website loads cleanly, but AI search assistants are blocked and Google access could not be confirmed from public settings, ${cleanupBit}.`,
      "Until that block is removed, those assistants cannot use your pages when a customer asks for a recommendation.",
    ];
  }
  if (search === "Needs Attention" && ai === "Needs Attention") {
    return [
      `Your website loads cleanly, though search and AI access could not be confirmed from public settings, ${cleanupBit}.`,
      second,
    ];
  }
  if (search === "Needs Attention") {
    return [
      `Your website loads cleanly, though Google access could not be confirmed from public settings, ${cleanupBit}.`,
      second,
    ];
  }
  if (ai === "Needs Attention") {
    return [
      `Your website loads cleanly and is open to Google, though AI search access could not be confirmed from public settings, ${cleanupBit}.`,
      second,
    ];
  }

  return [`Your website is healthy and open to Google and AI search tools, ${cleanupBit}.`, second];
}

function ownerVisibleChange(item: { area: string; summary: string }): boolean {
  const text = `${item.area} ${item.summary}`.toLowerCase();
  return !(
    text.includes("llms") ||
    /(gptbot|claudebot|google-extended|ccbot|bytespider|training)/i.test(text)
  );
}

export function plainChangeNote(brief: ChangeBrief | null): string | null {
  if (!brief) return null;
  const improved = brief.improved.filter(ownerVisibleChange);
  const regressed = brief.regressed.filter(ownerVisibleChange);
  if (improved.length === 0 && regressed.length === 0) {
    return "Nothing important changed since the last check.";
  }
  const bits = [];
  if (improved.length) bits.push(`${improved.length} item${improved.length === 1 ? "" : "s"} improved`);
  if (regressed.length) bits.push(`${regressed.length} item${regressed.length === 1 ? "" : "s"} got worse`);
  return `Since the last check, ${bits.join(" and ")}.`;
}

export function buildPlainBrief(audit: AuditResult, brief: ChangeBrief | null, firstCheck = false): PlainBrief {
  const fixes = audit.priorityFixes.map((fix) => plainFix(fix, audit));
  const pages = (audit.subpages?.checked ?? []).map((page) => {
    const path = subpagePath(page.url);
    const broken = (page.status ?? 0) >= 400 || Boolean(page.error) || page.status == null;
    const note = plainPageNote(page, audit.subpages?.checked ?? [], audit.page.title);
    return {
      path,
      status: broken ? "Broken" : "Working",
      title: page.title ?? "No title",
      note,
      issue: broken || page.duplicateTitle || note !== "Looks distinct and reachable.",
    } satisfies PlainPageRow;
  });
  const searchBadge = accessBadge(audit, "search");
  const aiBadge = accessBadge(audit, "ai_retrieval");
  const loadBadge: ReadinessBadge = !audit.page.status || audit.page.status >= 400 || audit.page.error
    ? "Blocked"
    : pageReadable(audit) && audit.page.https
      ? "Good"
      : "Needs Attention";

  return {
    bottomLine: bottomLine(audit, fixes),
    checklist: [
      {
        label: "Website loads cleanly & securely",
        badge: loadBadge,
        detail:
          loadBadge === "Good"
            ? "The homepage opened normally on a secure connection."
            : loadBadge === "Blocked"
              ? securityBlockedCheck(audit)
                ? "Your site's security settings blocked this automated visibility check. Confirm with your web person that legitimate search tools and AI assistants aren't being blocked too."
                : "The homepage did not open during this check."
              : "The homepage opened, but the connection or page content needs a closer look.",
      },
      {
        label: "Open to traditional search",
        badge: searchBadge,
        detail:
          searchBadge === "Good"
            ? "Google and other traditional search tools are allowed to read the public pages."
            : searchBadge === "Blocked"
              ? "Traditional search tools are blocked from reading the public pages."
              : "Search access could not be confirmed from the site's public settings.",
      },
      {
        label: "Open to AI search assistants",
        badge: aiBadge,
        detail:
          aiBadge === "Good"
            ? "AI search assistants are allowed to read the pages you want recommended."
            : aiBadge === "Blocked"
              ? "AI search assistants are blocked, so they cannot read the site when a customer asks for a recommendation."
              : "AI search access could not be confirmed from the site's public settings.",
      },
      businessInfoItem(audit),
      keyPagesItem(audit),
    ],
    pages,
    pageSummary: pages.length
      ? keyPagesItem(audit).detail
      : audit.subpages?.enabled
        ? "No important extra pages were found to check."
        : null,
    fixes,
    changeNote: plainChangeNote(brief),
    firstCheck: firstCheck && !brief,
  };
}

export function plainBriefMarkdown(args: {
  domain: string;
  latest: SnapshotRow;
  previous: SnapshotRow | null;
  brief: ChangeBrief | null;
  questions: BuyerQuestion[];
}): string {
  const plain = buildPlainBrief(args.latest.audit, args.brief);
  const lines: string[] = [];
  lines.push(`# ${args.latest.business_name || args.domain}`);
  lines.push("");
  lines.push(`${args.domain} · ${args.latest.audited_at}${args.previous ? ` · prior check ${args.previous.audited_at}` : ""}`);
  lines.push("");
  lines.push("Based on a live check of your website's public pages and search settings—not estimated traffic or paid ad data.");
  lines.push("");
  lines.push("## Bottom line");
  lines.push("");
  lines.push(plain.bottomLine[0]);
  lines.push(plain.bottomLine[1]);
  lines.push("");
  if (plain.changeNote) {
    lines.push("## What changed");
    lines.push("");
    lines.push(plain.changeNote);
    lines.push("");
  } else if (!args.previous) {
    lines.push("## First check");
    lines.push("");
    lines.push("This is the first saved check for this website.");
    lines.push("");
  }
  lines.push("## Search readiness");
  lines.push("");
  for (const item of plain.checklist) {
    lines.push(`- ${item.label}: ${item.badge}. ${item.detail}`);
  }
  lines.push("");
  if (plain.pages.length) {
    lines.push("## Key pages");
    lines.push("");
    for (const page of plain.pages) {
      lines.push(`- ${page.path} · ${page.status} · ${page.title} · ${page.note}`);
    }
    lines.push("");
  }
  lines.push("## Top fixes");
  lines.push("");
  if (plain.fixes.length === 0) lines.push("No cleanup items were ranked from this check.");
  for (const fix of plain.fixes) {
    lines.push(`### ${fix.rank}. ${fix.headline} (${fix.badge})`);
    lines.push(`What we found: ${fix.found}`);
    lines.push(`Why it matters: ${fix.why}`);
    lines.push(`What to do: ${fix.todo}`);
    lines.push("");
  }
  const reviewed = args.questions.filter((question) => question.readiness !== "Not Checked");
  if (reviewed.length) {
    lines.push("## Questions you checked");
    lines.push("");
    for (const question of reviewed) {
      lines.push(`- [${question.readiness}] ${question.question}${question.notes ? ` — ${question.notes}` : ""}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
