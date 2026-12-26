export type BotClass = "search" | "ai_retrieval" | "ai_training";

export type AccessStatus = "allowed" | "blocked" | "partial" | "unknown";

export type BotAccess = {
  name: string;
  class: BotClass;
  purpose: string;
  status: AccessStatus;
  matchedGroup: string | null;
  matchedRule: string | null;
  pathChecked: string;
};

export type FetchRecord = {
  requestedUrl: string;
  finalUrl: string | null;
  status: number | null;
  ok: boolean;
  contentType: string | null;
  bytes: number;
  redirected: boolean;
  note: string | null;
  error: string | null;
};

export type JsonLdEntity = {
  types: string[];
  name: string | null;
  fields: Record<string, boolean>;
};

export type Finding = {
  id: string;
  pillar: "access" | "schema" | "content";
  severity: "high" | "medium" | "low" | "info";
  title: string;
  detail: string;
};

export const BUSINESS_TYPES = [
  "local_service",
  "restaurant",
  "publisher",
  "ecommerce",
  "general",
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  local_service: "Local Service",
  restaurant: "Restaurant / Food",
  publisher: "Blog / Publisher",
  ecommerce: "E-commerce",
  general: "General",
};

export type PriorityFix = {
  rank: number;
  title: string;
  impact: string;
  effort: "low" | "medium" | "high";
  exactFix: string;
  evidence: string;
};

export type SubpageCheck = {
  url: string;
  status: number | null;
  title: string | null;
  duplicateTitle: boolean;
  schemaTypes: string[];
  missingAlt: number;
  anomalies: string[];
  error: string | null;
};

export type AuditResult = {
  version: 1;
  input: {
    url: string;
    businessName: string | null;
    niche: string | null;
    location: string | null;
    businessType?: BusinessType | null;
    checkSubpages?: boolean;
  };
  fetchedAt: string;
  domain: string;
  page: FetchRecord & {
    https: boolean;
    title: string | null;
    metaDescription: string | null;
    canonical: string | null;
    lang: string | null;
    robotsMeta: string | null;
    htmlParsed: boolean;
  };
  robots: {
    fetch: FetchRecord;
    present: boolean;
    sitemapsDeclared: string[];
    bots: BotAccess[];
    excerpt: string | null;
  };
  sitemap: {
    fetch: FetchRecord;
    present: boolean;
    urlCount: number | null;
    isIndex: boolean;
    childSitemapsChecked: number;
    note: string | null;
  };
  llmsTxt: {
    fetch: FetchRecord;
    present: boolean;
    excerpt: string | null;
    label: "optional_unproven";
    note: string;
  };
  structuredData: {
    jsonLdBlockCount: number;
    invalidJsonLdCount: number;
    types: string[];
    entities: JsonLdEntity[];
    openGraph: Record<string, string>;
    twitter: Record<string, string>;
    missingFields: string[];
    nameSignals: { source: string; value: string }[];
    nameInconsistencies: string[];
  };
  content: {
    titleLength: number | null;
    descriptionLength: number | null;
    h1: string[];
    h2: string[];
    questionHeadings: string[];
    faqPresent: boolean;
    socialLinksVisible?: boolean;
    images: {
      total: number;
      missingAlt: number;
      emptyAlt: number;
      boilerplateAlt: number;
      samples: string[];
    };
    facts: {
      hours: boolean;
      phone: boolean;
      address: boolean;
      pricing: boolean;
      evidence: string[];
    };
  };
  findings: Finding[];
  priorityFixes: PriorityFix[];
  subpages?: {
    enabled: boolean;
    checked: SubpageCheck[];
    note: string | null;
  };
};

export type SnapshotRow = {
  id: string;
  workspace_id: string;
  domain: string;
  url: string;
  business_name: string | null;
  niche: string | null;
  location: string | null;
  business_type: string | null;
  audited_at: string;
  is_example: boolean;
  audit: AuditResult;
};

export type ChangeItem = {
  kind: "improved" | "regressed" | "changed" | "unchanged";
  area: string;
  summary: string;
  before: string;
  after: string;
};

export type ChangeBrief = {
  domain: string;
  earlierId: string;
  laterId: string;
  earlierAt: string;
  laterAt: string;
  isExample: boolean;
  improved: ChangeItem[];
  regressed: ChangeItem[];
  changed: ChangeItem[];
};

export type BuyerQuestion = {
  id: string;
  position: number;
  question: string;
  readiness: "High" | "Moderate" | "Low" | "Not Checked";
  notes: string;
};

export const READINESS = ["High", "Moderate", "Low", "Not Checked"] as const;
