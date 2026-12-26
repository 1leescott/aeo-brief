import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { rankFixes } from "../src/lib/audit";
import { parseHtml } from "../src/lib/html";
import { buildPlainBrief, plainChangeNote } from "../src/lib/plain-english";
import { expectsPostedPrices } from "../src/lib/questions";
import type { ChangeBrief } from "../src/lib/types";
import { pickSubpageUrls } from "../src/lib/subpages";
import type { AuditResult, BusinessType, PriorityFix, SubpageCheck } from "../src/lib/types";

function fetchRecord(url: string, status = 200) {
  return {
    requestedUrl: url,
    finalUrl: url,
    status,
    ok: status >= 200 && status < 300,
    contentType: "text/html",
    bytes: 100,
    redirected: false,
    note: null,
    error: null,
  };
}

function auditFixture(overrides: {
  url?: string;
  status?: number;
  htmlParsed?: boolean;
  title?: string | null;
  fixes?: PriorityFix[];
  subpages?: SubpageCheck[];
  jsonLdBlockCount?: number;
  h1?: string[];
  facts?: AuditResult["content"]["facts"];
  missingFields?: string[];
  robotsPresent?: boolean;
  robotsStatus?: number;
  bots?: AuditResult["robots"]["bots"];
  businessType?: BusinessType;
  niche?: string | null;
  businessName?: string | null;
  socialLinksVisible?: boolean;
  pageNote?: string | null;
}): AuditResult {
  const url = overrides.url ?? "https://example.com/";
  const status = overrides.status ?? 200;
  return {
    version: 1,
    input: {
      url,
      businessName: overrides.businessName === undefined ? "Example" : overrides.businessName,
      niche: overrides.niche === undefined ? "restaurant" : overrides.niche,
      location: "Nashville",
      businessType: overrides.businessType ?? "restaurant",
      checkSubpages: true,
    },
    fetchedAt: "2026-12-24T00:00:00.000Z",
    domain: "example.com",
    page: {
      ...fetchRecord(url, status),
      note: overrides.pageNote ?? null,
      https: true,
      title: overrides.title === undefined ? "Example" : overrides.title,
      metaDescription: null,
      canonical: url,
      lang: "en",
      robotsMeta: null,
      htmlParsed: overrides.htmlParsed ?? status < 400,
    },
    robots: {
      fetch: fetchRecord("https://example.com/robots.txt", overrides.robotsStatus ?? 200),
      present: overrides.robotsPresent ?? true,
      sitemapsDeclared: [],
      bots: overrides.bots ?? [],
      excerpt: null,
    },
    sitemap: {
      fetch: fetchRecord("https://example.com/sitemap.xml"),
      present: true,
      urlCount: 1,
      isIndex: false,
      childSitemapsChecked: 0,
      note: null,
    },
    llmsTxt: {
      fetch: fetchRecord("https://example.com/llms.txt", 404),
      present: false,
      excerpt: null,
      label: "optional_unproven",
      note: "optional",
    },
    structuredData: {
      jsonLdBlockCount: overrides.jsonLdBlockCount ?? 0,
      invalidJsonLdCount: 0,
      types: [],
      entities: [],
      openGraph: {},
      twitter: {},
      missingFields: overrides.missingFields ?? [],
      nameSignals: [],
      nameInconsistencies: [],
    },
    content: {
      titleLength: 7,
      descriptionLength: null,
      h1: overrides.h1 ?? ["Example"],
      h2: [],
      questionHeadings: [],
      faqPresent: false,
      socialLinksVisible: overrides.socialLinksVisible ?? false,
      images: { total: 0, missingAlt: 0, emptyAlt: 0, boilerplateAlt: 0, samples: [] },
      facts: overrides.facts ?? { hours: true, phone: true, address: true, pricing: true, evidence: [] },
    },
    findings: [],
    priorityFixes: overrides.fixes ?? [],
    subpages: { enabled: true, checked: overrides.subpages ?? [], note: null },
  };
}

function sitemap(urls: string[]): string {
  return `<urlset>${urls.map((url) => `<loc>${url}</loc>`).join("")}</urlset>`;
}

describe("plain English homepage and business-detail fixes", () => {
  it("does not claim a live homepage failed when structured business data is missing", () => {
    const brief = buildPlainBrief(
      auditFixture({
        fixes: [
          {
            rank: 1,
            title: "Publish a machine-readable business card (LocalBusiness JSON-LD)",
            impact: "missing",
            effort: "medium",
            exactFix: "add data",
            evidence: "none",
          },
        ],
      }),
      null,
    );
    const text = JSON.stringify(brief);
    assert.equal(brief.fixes[0]?.headline, "Make your core business details easy for Google and AI search tools to read");
    assert.match(brief.fixes[0]?.found ?? "", /core facts about this business/);
    assert.doesNotMatch(text, /homepage did not open cleanly/i);
    assert.doesNotMatch(text, /JSON-LD|crawler|robots\.txt|llms\.txt/i);
  });

  it("recommends opening the homepage only when the fetch actually failed", () => {
    const brief = buildPlainBrief(
      auditFixture({
        status: 404,
        htmlParsed: false,
        fixes: [
          {
            rank: 1,
            title: "Make the public page readable to search and AI crawlers",
            impact: "blocked",
            effort: "medium",
            exactFix: "allow",
            evidence: "HTTP 404",
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.headline, "Make sure the public website opens normally");
    assert.match(brief.fixes[0]?.found ?? "", /did not open cleanly/);
    assert.match(brief.bottomLine[0], /did not open cleanly/);
  });

  it("uses singular grammar when one key page shares the homepage title", () => {
    const brief = buildPlainBrief(
      auditFixture({
        title: "Haven Hair Company",
        fixes: [
          {
            rank: 1,
            title: "Give key pages distinct titles",
            impact: "dupes",
            effort: "low",
            exactFix: "rename",
            evidence: "about",
          },
        ],
        subpages: [
          {
            url: "https://example.com/about",
            status: 200,
            title: "Haven Hair Company",
            duplicateTitle: true,
            schemaTypes: [],
            missingAlt: 0,
            anomalies: [],
            error: null,
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.found, "Your About page uses the same page title as your Home page.");
    assert.doesNotMatch(brief.fixes[0]?.found ?? "", /\bshare\b/);
  });
});

describe("key page picker", () => {
  it("excludes login, account, accessibility, legal, and jobs routes", () => {
    const picked = pickSubpageUrls({
      homepageUrl: "https://example.com/",
      domain: "example.com",
      homepageHtml: `
        <a href="/m/login?r=%2Fm%2Fbookings">Login</a>
        <a href="/m/create-account">Create account</a>
        <a href="/m/create">Set password</a>
        <a href="/m/reset">Reset</a>
        <a href="/accessibility-page-01">Accessibility</a>
        <a href="/about/jobs/">Jobs</a>
        <a href="/privacy-policy/">Privacy</a>
        <a href="/terms-of-service/">Terms</a>
        <a href="/about/">About</a>
        <a href="/contact/">Contact</a>
        <a href="/menu/">Menu</a>
        <a href="/m/bookings">Book</a>
        <a href="/nations-tn/blog/author/admin/">Author</a>
      `,
      sitemapXml: sitemap([
        "https://example.com/m/login",
        "https://example.com/m/reset",
        "https://example.com/m/create",
        "https://example.com/m/create-account",
        "https://example.com/accessibility-page-01",
        "https://example.com/about/jobs/",
        "https://example.com/about/",
        "https://example.com/contact/",
        "https://example.com/menu/",
        "https://example.com/m/bookings",
        "https://example.com/blog/author/admin/",
      ]),
      extraSitemapXml: [],
    });
    assert.deepEqual(
      picked.map((url) => new URL(url).pathname.replace(/\/$/, "")).sort(),
      ["/about", "/contact", "/menu"],
    );
  });

  it("prefers the audited location path over other cities", () => {
    const picked = pickSubpageUrls({
      homepageUrl: "https://relivehealth.com/west-nashville-tn/",
      domain: "relivehealth.com",
      homepageHtml: `<a href="/west-nashville-tn/contact/">Contact</a><a href="/west-nashville-tn/about-us/">About</a>`,
      sitemapXml: null,
      extraSitemapXml: [
        sitemap([
          "https://relivehealth.com/west-nashville-tn/contact/",
          "https://relivehealth.com/west-nashville-tn/about-us/",
          "https://relivehealth.com/west-nashville-tn/",
          "https://relivehealth.com/west-nashville-tn/hydrafacial/",
          "https://relivehealth.com/great-neck-ny/contact/",
          "https://relivehealth.com/memorial-houston-tx/contact/",
          "https://relivehealth.com/minnetonka-mn/contact/",
          "https://relivehealth.com/services/hormone-therapy-for-women/",
        ]),
      ],
    });
    assert.ok(picked.some((url) => url.includes("/west-nashville-tn/contact")));
    assert.ok(picked.some((url) => url.includes("/west-nashville-tn/about-us")));
    assert.equal(picked.some((url) => /great-neck|houston|minnetonka/.test(url)), false);
    assert.ok(picked.filter((url) => url.includes("/west-nashville-tn/")).length >= 2);
    assert.equal(picked.some((url) => /\/west-nashville-tn\/?$/.test(new URL(url).pathname)), false);
  });

  it("does not let catalog item pages crowd out the collection page", () => {
    const picked = pickSubpageUrls({
      homepageUrl: "https://livingwatersbrewing.com/",
      domain: "livingwatersbrewing.com",
      homepageHtml: `<a href="/beers/">Menu</a>`,
      sitemapXml: sitemap([
        "https://livingwatersbrewing.com/beers/",
        "https://livingwatersbrewing.com/beers/bier/",
        "https://livingwatersbrewing.com/beers/conrad/",
        "https://livingwatersbrewing.com/beers/echo/",
        "https://livingwatersbrewing.com/beers/taki/",
        "https://livingwatersbrewing.com/glass/",
        "https://livingwatersbrewing.com/glass/taster/",
      ]),
      extraSitemapXml: [],
    });
    const paths = picked.map((url) => new URL(url).pathname);
    assert.ok(paths.some((path) => path === "/beers/" || path === "/beers"));
    assert.ok(paths.some((path) => path === "/glass/" || path === "/glass"));
    assert.equal(paths.filter((path) => /^\/beers\/.+/.test(path)).length, 0);
  });
});

describe("html parsing polish", () => {
  it("drops decorative icon text from headings and ignores a null site name", () => {
    const parsed = parseHtml(
      `<html><head>
        <title>Coco's</title>
        <meta content="null" property="og:site_name"/>
        <meta property="og:title" content="Coco's"/>
      </head><body>
        <h1><a class="banner-pin" href="#map"><i class="fa fa-map-marker"></i><span class="off-screen">map marker pin</span></a>411 51st Avenue North, Nashville, TN 37209</h1>
        <h1><img src="/logo.png" alt="Coco logo"/>Coco's Italian Market</h1>
      </body></html>`,
      "https://cocositalianmarket.com/",
    );
    assert.deepEqual(parsed.h1, ["411 51st Avenue North, Nashville, TN 37209", "Coco's Italian Market"]);
    assert.equal(parsed.openGraph["og:site_name"], undefined);
    assert.equal(parsed.nameSignals.some((signal) => signal.source === "og:site_name"), false);
    assert.equal(parsed.openGraph["og:title"], "Coco's");
  });
});

describe("accuracy and copy polish", () => {
  it("asks only for a main heading when the homepage title is already clear", () => {
    const brief = buildPlainBrief(
      auditFixture({
        title: "Haven Hair Company",
        h1: [],
        fixes: [
          {
            rank: 1,
            title: "Give the page one main heading",
            impact: "heading",
            effort: "low",
            exactFix: "add heading",
            evidence: "H1 count: 0",
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.headline, "Give the homepage one clear main heading");
    assert.match(brief.fixes[0]?.found ?? "", /has a clear title/);
    assert.doesNotMatch(brief.fixes[0]?.found ?? "", /missing a clear title/);
  });

  it("asks only for a title when the main heading is already present", () => {
    const brief = buildPlainBrief(
      auditFixture({
        title: null,
        h1: ["Welcome"],
        fixes: [
          {
            rank: 1,
            title: "Give the page a clear title",
            impact: "title",
            effort: "low",
            exactFix: "add title",
            evidence: "Title missing",
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.headline, "Give the homepage a clear title");
    assert.equal(brief.fixes[0]?.found, "The homepage is missing a clear title.");
  });

  it("does not claim the site lacks FAQs when a checked page already answers them", () => {
    const brief = buildPlainBrief(
      auditFixture({
        fixes: [
          {
            rank: 1,
            title: "Answer the questions customers actually ask, in plain language",
            impact: "faq",
            effort: "medium",
            exactFix: "add faq",
            evidence: "homepage",
          },
        ],
        subpages: [
          {
            url: "https://example.com/faqs/",
            status: 200,
            title: "FAQs",
            duplicateTitle: false,
            schemaTypes: ["FAQPage"],
            missingAlt: 0,
            anomalies: [],
            error: null,
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.headline, "Make your customer answers easy to find on the homepage");
    assert.match(brief.fixes[0]?.found ?? "", /FAQ page is available/);
    assert.match(brief.fixes[0]?.found ?? "", /homepage does not clearly answer/);
    assert.doesNotMatch(JSON.stringify(brief.fixes[0]), /does not clearly answer common customer questions\.$/);
  });

  it("names only the homepage facts that are actually missing and does not tell a pricing-page owner to add prices", () => {
    const brief = buildPlainBrief(
      auditFixture({
        facts: { hours: true, phone: true, address: false, pricing: false, evidence: [] },
        fixes: [
          {
            rank: 1,
            title: "Put hours, phone, address, and prices in visible page text",
            impact: "facts",
            effort: "low",
            exactFix: "add facts",
            evidence: "homepage",
          },
        ],
        subpages: [
          {
            url: "https://example.com/pricing/",
            status: 200,
            title: "Pricing & Exam Fees",
            duplicateTitle: false,
            schemaTypes: [],
            missingAlt: 0,
            anomalies: [],
            error: null,
          },
        ],
      }),
      null,
    );
    assert.equal(brief.fixes[0]?.headline, "Put your street address in visible homepage text");
    assert.match(brief.fixes[0]?.found ?? "", /street address/);
    assert.match(brief.fixes[0]?.found ?? "", /Prices are on your Pricing page/);
    assert.doesNotMatch(brief.fixes[0]?.headline ?? "", /hours, phone, address, and prices/);
    assert.equal(brief.fixes[0]?.badge, "Quick fix");
  });

  it("explains partial business details differently from a fully missing set", () => {
    const missing = buildPlainBrief(
      auditFixture({
        jsonLdBlockCount: 0,
        fixes: [
          {
            rank: 1,
            title: "Publish a machine-readable business card (LocalBusiness JSON-LD)",
            impact: "missing",
            effort: "medium",
            exactFix: "add",
            evidence: "none",
          },
        ],
      }),
      null,
    );
    const partial = buildPlainBrief(
      auditFixture({
        jsonLdBlockCount: 2,
        missingFields: ["Restaurant.address"],
        fixes: [
          {
            rank: 1,
            title: "Fill in the missing business details machines look for",
            impact: "partial",
            effort: "low",
            exactFix: "fill",
            evidence: "address",
          },
        ],
      }),
      null,
    );
    assert.equal(missing.fixes[0]?.badge, "Medium");
    assert.match(missing.fixes[0]?.found ?? "", /does not clearly publish the core facts/);
    assert.equal(partial.fixes[0]?.badge, "Quick fix");
    assert.match(partial.fixes[0]?.found ?? "", /already published/);
  });

  it("uses one unchanged sentence when no customer-facing problem appeared or cleared", () => {
    const brief: ChangeBrief = {
      domain: "example.com",
      earlierId: "a",
      laterId: "b",
      earlierAt: "2026-12-23T00:00:00.000Z",
      laterAt: "2026-12-24T00:00:00.000Z",
      isExample: false,
      improved: [],
      regressed: [],
      changed: [
        {
          kind: "changed",
          area: "Title",
          summary: "Title tag changed.",
          before: "A",
          after: "B",
        },
      ],
    };
    assert.equal(plainChangeNote(brief), "Nothing important changed since the last check.");
    assert.equal(plainChangeNote({ ...brief, changed: [] }), "Nothing important changed since the last check.");
  });
});

describe("report credibility fixes", () => {
  it("does not call a site open to Google and AI search when public access could not be confirmed", () => {
    const brief = buildPlainBrief(
      auditFixture({
        robotsPresent: false,
        robotsStatus: 200,
        bots: [
          {
            name: "Googlebot",
            class: "search",
            purpose: "search",
            status: "unknown",
            matchedGroup: null,
            matchedRule: null,
            pathChecked: "/",
          },
          {
            name: "OAI-SearchBot",
            class: "ai_retrieval",
            purpose: "ai",
            status: "unknown",
            matchedGroup: null,
            matchedRule: null,
            pathChecked: "/",
          },
        ],
        fixes: [
          {
            rank: 1,
            title: "Answer the questions customers actually ask, in plain language",
            impact: "faq",
            effort: "medium",
            exactFix: "add faq",
            evidence: "homepage",
          },
          {
            rank: 2,
            title: "Connect your official social and directory profiles (`Organization.sameAs`)",
            impact: "profiles",
            effort: "low",
            exactFix: "add profiles",
            evidence: "sameAs",
          },
        ],
      }),
      null,
    );
    assert.match(brief.bottomLine[0], /could not be confirmed from public settings/);
    assert.doesNotMatch(brief.bottomLine[0], /open to Google and AI search tools/);
    assert.doesNotMatch(JSON.stringify(brief), /robots\.txt|Googlebot|crawler/i);
  });

  it("keeps a blocked search case distinct from an unconfirmed one", () => {
    const brief = buildPlainBrief(
      auditFixture({
        bots: [
          {
            name: "Googlebot",
            class: "search",
            purpose: "search",
            status: "blocked",
            matchedGroup: "*",
            matchedRule: "Disallow: /",
            pathChecked: "/",
          },
        ],
      }),
      null,
    );
    assert.match(brief.bottomLine[0], /blocked from reading it/);
    assert.doesNotMatch(brief.bottomLine[0], /open to Google and AI search tools/);
  });

  it("excludes prefixed job slugs and sibling location pages", () => {
    const jobs = pickSubpageUrls({
      homepageUrl: "https://www.zenblossombodywork.com/",
      domain: "zenblossombodywork.com",
      homepageHtml: `<a href="/nashville-jobs">Jobs</a><a href="/pricing">Pricing</a><a href="/join-our-team">Join</a>`,
      sitemapXml: sitemap([
        "https://www.zenblossombodywork.com/nashville-jobs",
        "https://www.zenblossombodywork.com/careers",
        "https://www.zenblossombodywork.com/hiring",
        "https://www.zenblossombodywork.com/employment",
        "https://www.zenblossombodywork.com/pricing",
        "https://www.zenblossombodywork.com/about-us",
      ]),
      extraSitemapXml: [],
    });
    assert.equal(jobs.some((url) => /job|career|hiring|employment|join-our-team/i.test(url)), false);
    assert.ok(jobs.some((url) => url.includes("/pricing")));

    const locations = pickSubpageUrls({
      homepageUrl: "https://thecarcarecenter.com/locations/nashville-tn/",
      domain: "thecarcarecenter.com",
      homepageHtml: `<a href="/locations/nashville-tn/services/">Services</a><a href="/about-us/">About</a>`,
      sitemapXml: sitemap([
        "https://thecarcarecenter.com/locations/nashville-tn/services/",
        "https://thecarcarecenter.com/locations/nashville-tn/contact-us/",
        "https://thecarcarecenter.com/locations/pegram-tn/",
        "https://thecarcarecenter.com/about-us/",
        "https://thecarcarecenter.com/contact-us/",
      ]),
      extraSitemapXml: [],
    });
    assert.equal(locations.some((url) => url.includes("/locations/pegram-tn")), false);
    assert.ok(locations.some((url) => url.includes("/locations/nashville-tn/services")));
    assert.ok(locations.some((url) => url.includes("/about-us")));
  });

  it("keeps key-page issue notes in sentence case", () => {
    const brief = buildPlainBrief(
      auditFixture({
        subpages: [
          {
            url: "https://example.com/our-story/",
            status: 200,
            title: "Our Story",
            duplicateTitle: false,
            schemaTypes: [],
            missingAlt: 3,
            anomalies: [],
            error: null,
          },
        ],
      }),
      null,
    );
    assert.equal(brief.pages[0]?.note, "3 images have no short description.");
    const owner = readFileSync(new URL("../src/components/OwnerBrief.tsx", import.meta.url), "utf8");
    const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
    assert.match(owner, /className="page-note"/);
    assert.doesNotMatch(owner, /pill pill-warn">\{page\.note\}/);
    assert.match(css, /\.page-note\s*\{[^}]*text-transform:\s*none/);
    assert.match(css, /\.pill\s*\{[^}]*text-transform:\s*uppercase/);
  });
});

describe("root-cause copy and key-page filters", () => {
  it("acknowledges visible social links instead of saying profiles are unlinked", () => {
    const parsed = parseHtml(
      `<html><body><a href="https://facebook.com/TheCarCareCenterNashville">Facebook</a><a href="https://www.yelp.com/biz/car-care">Yelp</a></body></html>`,
      "https://thecarcarecenter.com/locations/nashville-tn/",
    );
    assert.equal(parsed.socialLinksVisible, true);

    const visible = buildPlainBrief(
      auditFixture({
        jsonLdBlockCount: 1,
        missingFields: ["LocalBusiness.sameAs"],
        socialLinksVisible: true,
        fixes: [
          {
            rank: 1,
            title: "Connect your official social and directory profiles (`LocalBusiness.sameAs`)",
            impact: "profiles",
            effort: "low",
            exactFix: "add profiles",
            evidence: "sameAs",
          },
        ],
      }),
      null,
    );
    const visibleText = JSON.stringify(visible);
    assert.match(visible.fixes[0]?.found ?? "", /links are on the page/i);
    assert.match(visible.fixes[0]?.found ?? "", /behind-the-scenes business details/);
    assert.match(visible.checklist.find((item) => item.label.startsWith("Business info"))?.detail ?? "", /links on the page aren't connected/i);
    assert.doesNotMatch(visible.checklist.find((item) => item.label.startsWith("Business info"))?.detail ?? "", /but .* but /i);
    assert.doesNotMatch(visibleText, /aren't linked|are not linked|does not clearly connect/i);
    assert.doesNotMatch(visibleText, /sameAs|JSON-LD|schema/i);

    const hidden = buildPlainBrief(
      auditFixture({
        jsonLdBlockCount: 1,
        missingFields: ["Organization.sameAs"],
        socialLinksVisible: false,
        fixes: [
          {
            rank: 1,
            title: "Connect your official social and directory profiles (`Organization.sameAs`)",
            impact: "profiles",
            effort: "low",
            exactFix: "add profiles",
            evidence: "sameAs",
          },
        ],
      }),
      null,
    );
    assert.match(hidden.fixes[0]?.found ?? "", /aren't tied into the behind-the-scenes business details/);
    assert.doesNotMatch(JSON.stringify(hidden), /sameAs|JSON-LD|schema/i);
  });

  it("explains sameAs-only profile gaps without saying search tools have to guess the business name", () => {
    const profileWhy =
      "Connecting your official profiles helps Google and AI tools confirm they belong to the same business instead of treating them as separate listings.";
    for (const socialLinksVisible of [true, false]) {
      const brief = buildPlainBrief(
        auditFixture({
          jsonLdBlockCount: 1,
          missingFields: ["LocalBusiness.sameAs"],
          socialLinksVisible,
          fixes: [
            {
              rank: 1,
              title: "Connect your official social and directory profiles (`LocalBusiness.sameAs`)",
              impact: "profiles",
              effort: "low",
              exactFix: "add profiles",
              evidence: "sameAs",
            },
          ],
        }),
        null,
      );
      assert.equal(brief.fixes[0]?.why, profileWhy);
      assert.match(brief.bottomLine[1], /Connecting your official profiles helps Google and AI tools confirm they belong to the same business/);
      assert.doesNotMatch(brief.bottomLine.join(" "), /have to guess the business name/);
      assert.doesNotMatch(brief.fixes[0]?.why ?? "", /have to guess the business name/);
    }

    const missingSchema = buildPlainBrief(
      auditFixture({
        jsonLdBlockCount: 0,
        fixes: [
          {
            rank: 1,
            title: "Publish a machine-readable business card (LocalBusiness JSON-LD)",
            impact: "missing",
            effort: "medium",
            exactFix: "add data",
            evidence: "none",
          },
        ],
      }),
      null,
    );
    assert.match(missingSchema.fixes[0]?.why ?? "", /have to guess the business name, place, and contact facts/);
    assert.match(missingSchema.bottomLine[1], /have to guess the business name, place, and contact facts/);
  });

  it("does not flag missing flat prices for estimate-based local trades", () => {
    assert.equal(expectsPostedPrices("local_service", "HVAC", "Music City Heating"), false);
    assert.equal(expectsPostedPrices("general", "plumbing", "Example"), false);
    assert.equal(expectsPostedPrices("local_service", "salon", "Haven Hair Company"), true);
    assert.equal(expectsPostedPrices("restaurant", "restaurant", "Example"), true);
    assert.equal(expectsPostedPrices("ecommerce", "shop", "Example"), true);

    const hvac = auditFixture({
      businessType: "local_service",
      niche: "HVAC",
      businessName: "Music City Heating",
      facts: { hours: false, phone: false, address: true, pricing: false, evidence: [] },
      fixes: [
        {
          rank: 1,
          title: "Put hours, phone, and address in visible page text",
          impact: "facts",
          effort: "low",
          exactFix: "add facts",
          evidence: "homepage",
        },
      ],
    });
    const hvacBrief = buildPlainBrief(hvac, null);
    assert.match(hvacBrief.fixes[0]?.headline ?? "", /hours and phone number/);
    assert.doesNotMatch(JSON.stringify(hvacBrief.fixes[0]), /price/i);
    assert.equal(
      rankFixes(hvac).some((fix) => /price/i.test(`${fix.title} ${fix.exactFix}`)),
      false,
    );

    const salon = buildPlainBrief(
      auditFixture({
        businessType: "local_service",
        niche: "salon",
        businessName: "Haven Hair Company",
        facts: { hours: true, phone: true, address: true, pricing: false, evidence: [] },
        fixes: [
          {
            rank: 1,
            title: "Put hours, phone, address, and prices in visible page text",
            impact: "facts",
            effort: "low",
            exactFix: "add facts",
            evidence: "homepage",
          },
        ],
      }),
      null,
    );
    assert.match(salon.fixes[0]?.headline ?? "", /prices/);

    const restaurant = buildPlainBrief(
      auditFixture({
        facts: { hours: true, phone: true, address: true, pricing: false, evidence: [] },
        fixes: [
          {
            rank: 1,
            title: "Put hours, phone, address, and prices in visible page text",
            impact: "facts",
            effort: "low",
            exactFix: "add facts",
            evidence: "homepage",
          },
        ],
      }),
      null,
    );
    assert.match(restaurant.fixes[0]?.headline ?? "", /prices/);
  });

  it("softens security-block wording without claiming every search tool is blocked", () => {
    const brief = buildPlainBrief(
      auditFixture({
        status: 403,
        htmlParsed: false,
        pageNote: "The host returned HTTP 403 with a Cloudflare or bot-challenge page.",
        fixes: [
          {
            rank: 1,
            title: "Make the public page readable to search and AI crawlers",
            impact: "blocked",
            effort: "medium",
            exactFix: "allow",
            evidence: "HTTP 403",
          },
        ],
      }),
      null,
    );
    const text = JSON.stringify(brief);
    assert.match(brief.bottomLine[0], /security settings blocked this automated visibility check/);
    assert.match(brief.bottomLine[1], /confirming with your web person/);
    assert.match(brief.checklist[0]?.detail ?? "", /security settings blocked this automated visibility check/);
    assert.match(brief.fixes[0]?.found ?? "", /security settings blocked this automated visibility check/);
    assert.match(brief.fixes[0]?.todo ?? "", /search tools and AI assistants aren't being blocked too/);
    assert.doesNotMatch(text, /did not open cleanly|Google are blocked|all search tools/i);
    assert.doesNotMatch(text, /HTTP 403|WAF|Googlebot|crawler/i);

    const challenge = buildPlainBrief(
      auditFixture({
        status: 503,
        htmlParsed: false,
        pageNote: "The response looks like a bot-challenge interstitial rather than the public page HTML.",
        fixes: [
          {
            rank: 1,
            title: "Make the public page readable to search and AI crawlers",
            impact: "blocked",
            effort: "medium",
            exactFix: "allow",
            evidence: "challenge",
          },
        ],
      }),
      null,
    );
    assert.match(challenge.bottomLine[0], /security settings blocked this automated visibility check/);
  });

  it("excludes confirmation and thank-you pages from key-page selection", () => {
    const picked = pickSubpageUrls({
      homepageUrl: "https://www.zenblossombodywork.com/",
      domain: "zenblossombodywork.com",
      homepageHtml: `<a href="/booking-confirmation">Thanks</a><a href="/pricing">Pricing</a><a href="/about-us">About</a>`,
      sitemapXml: sitemap([
        "https://www.zenblossombodywork.com/booking-confirmation",
        "https://www.zenblossombodywork.com/order-confirmation",
        "https://www.zenblossombodywork.com/thank-you",
        "https://www.zenblossombodywork.com/thanks",
        "https://www.zenblossombodywork.com/confirmation",
        "https://www.zenblossombodywork.com/receipt",
        "https://www.zenblossombodywork.com/success",
        "https://www.zenblossombodywork.com/pricing",
        "https://www.zenblossombodywork.com/about-us",
        "https://www.zenblossombodywork.com/contact",
      ]),
      extraSitemapXml: [],
    });
    assert.equal(
      picked.some((url) => /booking-confirmation|order-confirmation|thank-you|\/thanks|confirmation|receipt|\/success/i.test(url)),
      false,
    );
    assert.ok(picked.some((url) => url.includes("/pricing")));
    assert.ok(picked.some((url) => url.includes("/about-us")));
  });
});
