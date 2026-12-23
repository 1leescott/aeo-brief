import type { AuditResult, BotAccess } from "./types";

const LLMS_NOTE =
  "llms.txt is an optional, unproven informational signal. Presence or absence is not a pass/fail item.";

function bots(overrides: Partial<Record<string, BotAccess["status"]>>): BotAccess[] {
  const defs: { name: string; class: BotAccess["class"]; purpose: string }[] = [
    { name: "Googlebot", class: "search", purpose: "Traditional web search index" },
    { name: "Bingbot", class: "search", purpose: "Traditional web search index" },
    { name: "OAI-SearchBot", class: "ai_retrieval", purpose: "AI search / retrieval crawler" },
    { name: "ChatGPT-User", class: "ai_retrieval", purpose: "User-triggered AI page fetch" },
    { name: "PerplexityBot", class: "ai_retrieval", purpose: "AI search / retrieval crawler" },
    { name: "GPTBot", class: "ai_training", purpose: "AI model training crawler" },
    { name: "ClaudeBot", class: "ai_training", purpose: "AI model training crawler" },
    { name: "Google-Extended", class: "ai_training", purpose: "Google AI training / Gemini grounding control" },
    { name: "CCBot", class: "ai_training", purpose: "Common Crawl, often used in training corpora" },
    { name: "Bytespider", class: "ai_training", purpose: "AI model training crawler" },
  ];
  return defs.map((d) => ({
    ...d,
    status: overrides[d.name] ?? "allowed",
    matchedGroup: overrides[d.name] === "blocked" ? d.name.toLowerCase() : "*",
    matchedRule: overrides[d.name] === "blocked" ? "Disallow: /" : null,
    pathChecked: "/",
  }));
}

function fetchOk(url: string, status = 200, contentType = "text/html"): AuditResult["page"] {
  return {
    requestedUrl: url,
    finalUrl: url,
    status,
    ok: status >= 200 && status < 300,
    contentType,
    bytes: 18420,
    redirected: false,
    note: null,
    error: null,
    https: true,
    title: null,
    metaDescription: null,
    canonical: null,
    lang: "en",
    robotsMeta: null,
    htmlParsed: true,
  };
}

export const EXAMPLE_DOMAIN = "harborandpine.example";
export const EXAMPLE_WORKSPACE = "example";
export const EXAMPLE_SEED_VERSION = 4;

export const EXAMPLE_EARLIER: AuditResult = {
  version: 1,
  input: {
    url: "https://harborandpine.example/",
    businessName: "Harbor & Pine Dental",
    niche: "family dentistry",
    location: "Portland, OR",
  },
  fetchedAt: "2026-11-18T16:12:00.000Z",
  domain: EXAMPLE_DOMAIN,
  page: {
    ...fetchOk("https://harborandpine.example/"),
    title: "Welcome to Our Website | Harbor and Pine | Best Dentist Portland Oregon Family Cosmetic Emergency",
    metaDescription: "Welcome to our website.",
    canonical: null,
  },
  robots: {
    fetch: {
      requestedUrl: "https://harborandpine.example/robots.txt",
      finalUrl: "https://harborandpine.example/robots.txt",
      status: 200,
      ok: true,
      contentType: "text/plain",
      bytes: 180,
      redirected: false,
      note: null,
      error: null,
    },
    present: true,
    sitemapsDeclared: [],
    bots: bots({ "OAI-SearchBot": "blocked", "ChatGPT-User": "blocked", GPTBot: "blocked", ClaudeBot: "blocked" }),
    excerpt:
      "User-agent: *\nAllow: /\n\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: ChatGPT-User\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n",
  },
  sitemap: {
    fetch: {
      requestedUrl: "https://harborandpine.example/sitemap.xml",
      finalUrl: "https://harborandpine.example/sitemap.xml",
      status: 404,
      ok: false,
      contentType: "text/html",
      bytes: 512,
      redirected: false,
      note: null,
      error: null,
    },
    present: false,
    urlCount: null,
    isIndex: false,
    childSitemapsChecked: 0,
    note: null,
  },
  llmsTxt: {
    fetch: {
      requestedUrl: "https://harborandpine.example/llms.txt",
      finalUrl: "https://harborandpine.example/llms.txt",
      status: 404,
      ok: false,
      contentType: "text/html",
      bytes: 210,
      redirected: false,
      note: null,
      error: null,
    },
    present: false,
    excerpt: null,
    label: "optional_unproven",
    note: LLMS_NOTE,
  },
  structuredData: {
    jsonLdBlockCount: 0,
    invalidJsonLdCount: 0,
    types: [],
    entities: [],
    openGraph: { "og:title": "Harbor and Pine" },
    twitter: {},
    missingFields: [],
    nameSignals: [
      { source: "title", value: "Welcome to Our Website | Harbor and Pine | Best Dentist Portland Oregon Family Cosmetic Emergency" },
      { source: "og:title", value: "Harbor and Pine" },
    ],
    nameInconsistencies: [],
  },
  content: {
    titleLength: 94,
    descriptionLength: 24,
    h1: ["Welcome"],
    h2: ["Our Services", "Meet the Team"],
    questionHeadings: [],
    faqPresent: false,
    images: {
      total: 7,
      missingAlt: 4,
      emptyAlt: 1,
      boilerplateAlt: 1,
      samples: ['missing alt: /img/office.jpg', 'boilerplate alt "image": /img/smile.jpg'],
    },
    facts: {
      hours: false,
      phone: true,
      address: false,
      pricing: false,
      evidence: ["Phone number found in page text or tel: link"],
    },
  },
  findings: [
    {
      id: "blocked-OAI-SearchBot",
      pillar: "access",
      severity: "high",
      title: "OAI-SearchBot is disallowed",
      detail: "OAI-SearchBot is an AI search/retrieval crawler. robots.txt currently blocks /. Rule: Disallow: /.",
    },
    {
      id: "no-jsonld",
      pillar: "schema",
      severity: "high",
      title: "No JSON-LD structured data found",
      detail: "Organization or LocalBusiness JSON-LD is the clearest machine-readable entity signal on a small-business site.",
    },
    {
      id: "missing-facts",
      pillar: "content",
      severity: "high",
      title: "Factual completeness gaps: address, hours, pricing",
      detail: "Answer engines cite pages that state hours, phone, address, and pricing in plain text.",
    },
  ],
  priorityFixes: [
    {
      rank: 1,
      title: "Allow AI search tools to read pages you want cited",
      impact: "OAI-SearchBot, ChatGPT-User, and PerplexityBot fetch pages for AI answers. A Disallow stops that retrieval.",
      effort: "low",
      exactFix:
        "Remove Disallow: / for OAI-SearchBot and ChatGPT-User. Keep GPTBot and ClaudeBot decisions separate — those are training crawlers.",
      evidence: "OAI-SearchBot: Disallow: /; ChatGPT-User: Disallow: /",
    },
    {
      rank: 2,
      title: "Publish a machine-readable business card (LocalBusiness JSON-LD)",
      impact: "Without structured entity data, machines have to guess the business name, place, and contact facts from prose.",
      effort: "medium",
      exactFix:
        'Publish a JSON-LD Dentist/LocalBusiness block with name, address, telephone, openingHours, url, and sameAs. Use "Harbor & Pine Dental".',
      evidence: "No application/ld+json blocks were parsed on the page.",
    },
    {
      rank: 3,
      title: "Put hours, phone, address, and prices in visible page text",
      impact: "Citations fail when hours, phone, address, or price live only in images or off-page listings.",
      effort: "low",
      exactFix: "Add plain-text street address, hours, and pricing guidance to the homepage.",
      evidence: "Detected facts: phone=true, address=false, hours=false, pricing=false.",
    },
  ],
};

export const EXAMPLE_LATER: AuditResult = {
  ...EXAMPLE_EARLIER,
  fetchedAt: "2026-12-16T15:40:00.000Z",
  page: {
    ...EXAMPLE_EARLIER.page,
    title: "Harbor & Pine Dental | Family Dentist in Portland, OR",
    metaDescription:
      "Harbor & Pine Dental is a family dentist at 418 SE Pine St, Portland. Cleanings, emergency visits, and new-patient exams. Call (503) 555-0148.",
    canonical: "https://harborandpine.example/",
    bytes: 22110,
  },
  robots: {
    ...EXAMPLE_EARLIER.robots,
    bots: bots({ GPTBot: "blocked", ClaudeBot: "blocked", "Google-Extended": "blocked" }),
    excerpt:
      "User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: Google-Extended\nDisallow: /\n\nSitemap: https://harborandpine.example/sitemap.xml\n",
    sitemapsDeclared: ["https://harborandpine.example/sitemap.xml"],
  },
  sitemap: {
    fetch: {
      requestedUrl: "https://harborandpine.example/sitemap.xml",
      finalUrl: "https://harborandpine.example/sitemap.xml",
      status: 200,
      ok: true,
      contentType: "application/xml",
      bytes: 1640,
      redirected: false,
      note: null,
      error: null,
    },
    present: true,
    urlCount: 11,
    isIndex: false,
    childSitemapsChecked: 0,
    note: null,
  },
  structuredData: {
    jsonLdBlockCount: 1,
    invalidJsonLdCount: 0,
    types: ["Dentist", "PostalAddress"],
    entities: [
      {
        types: ["Dentist"],
        name: "Harbor & Pine Dental",
        fields: {
          name: true,
          address: true,
          telephone: true,
          openingHours: true,
          priceRange: false,
          url: true,
          sameAs: false,
        },
      },
    ],
    openGraph: {
      "og:title": "Harbor & Pine Dental | Family Dentist in Portland, OR",
      "og:description": "Family dentistry at 418 SE Pine St, Portland.",
      "og:site_name": "Harbor & Pine Dental",
    },
    twitter: {},
    missingFields: ["Dentist.priceRange"],
    nameSignals: [
      { source: "title", value: "Harbor & Pine Dental | Family Dentist in Portland, OR" },
      { source: "og:site_name", value: "Harbor & Pine Dental" },
      { source: "Dentist", value: "Harbor & Pine Dental" },
    ],
    nameInconsistencies: [],
  },
  content: {
    titleLength: 54,
    descriptionLength: 138,
    h1: ["Family dentist in Portland, OR"],
    h2: ["Hours and location", "New patient visits", "Do you take insurance?"],
    questionHeadings: ["Do you take insurance?"],
    faqPresent: false,
    images: {
      total: 7,
      missingAlt: 1,
      emptyAlt: 1,
      boilerplateAlt: 0,
      samples: ["missing alt: /img/office.jpg"],
    },
    facts: {
      hours: true,
      phone: true,
      address: true,
      pricing: false,
      evidence: [
        "Hours language found in page text",
        "Phone number found in page text or tel: link",
        "Street-address pattern found in page text",
      ],
    },
  },
  findings: [
    {
      id: "blocked-GPTBot",
      pillar: "access",
      severity: "info",
      title: "GPTBot is disallowed",
      detail:
        "GPTBot is an AI model training crawler, distinct from AI search/retrieval. Blocking training crawlers is a policy choice, not an automatic defect.",
    },
    {
      id: "missing-schema-fields",
      pillar: "schema",
      severity: "medium",
      title: "High-value schema fields are missing",
      detail: "Dentist.priceRange, LocalBusiness.sameAs",
    },
    {
      id: "no-faq",
      pillar: "schema",
      severity: "medium",
      title: "No FAQ markup or FAQ-style section detected",
      detail: "Question-and-answer blocks help answer engines cite a page for high-intent queries.",
    },
    {
      id: "missing-facts",
      pillar: "content",
      severity: "medium",
      title: "Factual completeness gaps: pricing",
      detail: "No pricing or cost language was found in page text.",
    },
  ],
  priorityFixes: [
    {
      rank: 1,
      title: "Answer the questions customers actually ask, in plain language",
      impact: "Pages that state the question and a direct factual answer are easier to quote.",
      effort: "medium",
      exactFix:
        "Add a short FAQ with real patient questions as H2s (insurance, new patients, emergencies), each followed by a 2–4 sentence factual answer.",
      evidence: "Only one question-style heading was found, and FAQPage markup is absent.",
    },
    {
      rank: 2,
      title: "Connect your official social and directory profiles (`LocalBusiness.sameAs`)",
      impact: "Incomplete LocalBusiness markup leaves price range and official profiles unverifiable.",
      effort: "low",
      exactFix: "Add priceRange and sameAs (Google Business Profile and other official listings) to the Dentist JSON-LD.",
      evidence: "Dentist.priceRange, LocalBusiness.sameAs",
    },
    {
      rank: 3,
      title: "Put hours, phone, address, and prices in visible page text",
      impact: "Citations fail when price lives only on a phone call or a third-party listing.",
      effort: "low",
      exactFix: "Add plain-text pricing guidance for a cleaning and a new-patient exam, including the uninsured range if you publish one.",
      evidence: "Detected facts: phone=true, address=true, hours=true, pricing=false.",
    },
  ],
};

export const EXAMPLE_QUESTIONS = [
  {
    position: 1,
    question: "Are you accepting new patients in Portland, OR?",
    readiness: "Moderate" as const,
    notes: "Homepage now says family dentist; no explicit new-patient line.",
  },
  {
    position: 2,
    question: "Do you take my insurance, and what does a visit cost without it?",
    readiness: "Low" as const,
    notes: "One H2 asks about insurance; no carrier list or cash price.",
  },
  {
    position: 3,
    question: "What are your hours, and do you offer emergency appointments?",
    readiness: "High" as const,
    notes: "Hours block added in the December snapshot.",
  },
  {
    position: 4,
    question: "Where are you located in Portland, OR, and is parking available?",
    readiness: "Moderate" as const,
    notes: "Street address is now in page text. Parking is not mentioned.",
  },
  {
    position: 5,
    question: "Do you treat children as well as adults?",
    readiness: "Not Checked" as const,
    notes: "",
  },
  {
    position: 6,
    question: "What should I expect at a first visit?",
    readiness: "Low" as const,
    notes: "Services list exists; no first-visit walkthrough.",
  },
  {
    position: 7,
    question: "How do I book, cancel, or reschedule?",
    readiness: "Moderate" as const,
    notes: "Phone number is present. No online booking policy.",
  },
  {
    position: 8,
    question: "What payment options do you accept?",
    readiness: "Not Checked" as const,
    notes: "",
  },
];
