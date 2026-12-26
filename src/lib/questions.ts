import type { BusinessType, BuyerQuestion } from "./types";

export function parseBusinessType(value: string | null | undefined): BusinessType {
  if (
    value === "local_service" ||
    value === "restaurant" ||
    value === "publisher" ||
    value === "ecommerce" ||
    value === "general"
  ) {
    return value;
  }
  return "general";
}

const POSTED_PRICE_NICHE =
  /\b(salon|barber|studio|spa|nail|hair|restaurant|cafe|bakery|diner|menu|shop|store|ecommerce|e-commerce|retail)\b/i;
const ESTIMATE_TRADE =
  /\b(hvac|heating|cooling|air conditioning|furnace|plumb(?:ing|er)|electrical|electrician|roof(?:ing|er)|mechanical|auto repair|automotive|car care|mechanic|contractor|remodel(?:ing)?|landscap(?:e|ing)|tree service|pest control|exterminator|handyman|garage door)\b/i;

export function expectsPostedPrices(
  businessType: BusinessType | null | undefined,
  niche: string | null,
  businessName?: string | null,
): boolean {
  const text = `${niche ?? ""} ${businessName ?? ""}`;
  if (POSTED_PRICE_NICHE.test(text)) return true;
  if (businessType === "restaurant" || businessType === "ecommerce") return true;
  if (businessType === "publisher") return false;
  if (businessType === "local_service") return false;
  if (ESTIMATE_TRADE.test(text)) return false;
  return true;
}

export function inferBusinessType(niche: string | null, explicit?: string | null): BusinessType {
  if (explicit) return parseBusinessType(explicit);
  const n = (niche || "").toLowerCase();
  if (/restaurant|cafe|bakery|bar|food|bbq|pizza|diner/.test(n)) return "restaurant";
  if (/blog|publisher|magazine|newsletter|media|travel/.test(n)) return "publisher";
  if (/shop|store|ecommerce|e-commerce|retail|product/.test(n)) return "ecommerce";
  if (/dent|plumb|hvac|clinic|salon|lawyer|contractor|local/.test(n)) return "local_service";
  return "general";
}

export function defaultQuestions(
  niche: string | null,
  location: string | null,
  businessType?: string | null,
): string[] {
  const place = location?.trim() || "my area";
  const type = inferBusinessType(niche, businessType);

  if (type === "restaurant") {
    return [
      `Where are you located in ${place}?`,
      "What are your hours today?",
      "What is on the menu, and what is the price range for a typical meal?",
      "Do you offer catering or family meals?",
      "Do you offer takeout or delivery?",
      "Do you take reservations, and for what party size?",
      "Do you have vegetarian, vegan, or allergy-friendly options?",
      "Are you open on holidays?",
    ];
  }

  if (type === "publisher") {
    return [
      "What is this publication about, and who is it for?",
      "Who writes or edits the material, and how can a reader verify that?",
      "How often is new material published?",
      "What topics or destinations does this site cover?",
      "How can a reader contact the author or editor?",
      "Is there a newsletter, RSS feed, or other way to follow new posts?",
      "What is the corrections or editorial policy?",
      "Where can a reader find the about page and author bios?",
    ];
  }

  if (type === "ecommerce") {
    return [
      "What products do you sell, and who are they for?",
      "What does shipping cost, and how long does delivery take?",
      "What is your return or exchange policy?",
      "How do I track an order?",
      "What payment methods do you accept?",
      "How is stock or availability shown?",
      "Do you offer a warranty or guarantee?",
      "How do I contact support about an order?",
    ];
  }

  if (type === "local_service") {
    const n = (niche || "").toLowerCase();
    if (/dent|ortho|clinic|doctor|medical|chiro/.test(n)) {
      return [
        `Are you accepting new patients in ${place}?`,
        "Do you take my insurance, and what does a visit cost without it?",
        "What are your hours, and do you offer emergency appointments?",
        `Where are you located in ${place}, and is parking available?`,
        "Do you treat children as well as adults?",
        "What should I expect at a first visit?",
        "How do I book, cancel, or reschedule?",
        "What payment options do you accept?",
      ];
    }
    return [
      `Do you serve ${place}, and how quickly can you come out?`,
      "What services do you offer?",
      "What are your hours, including emergency or after-hours coverage?",
      "How is pricing quoted?",
      `Where are you located in ${place}?`,
      "Are you licensed and insured?",
      "How do I book a visit?",
      "What should I expect at the appointment?",
    ];
  }

  return [
    `Do you serve customers in ${place}?`,
    "What exactly do you offer, and who is it for?",
    "What does it cost, and how is pricing structured?",
    "How quickly do you respond, and how can someone reach you?",
    `Where are you based, or do you work remotely from ${place}?`,
    "How do I book, buy, or get started?",
    "What proof do you have — reviews, credentials, or case examples?",
    "What should a first-time customer know before getting started?",
  ];
}

export function blankQuestions(
  niche: string | null,
  location: string | null,
  businessType?: string | null,
): Omit<BuyerQuestion, "id">[] {
  return defaultQuestions(niche, location, businessType).map((question, i) => ({
    position: i + 1,
    question,
    readiness: "Not Checked" as const,
    notes: "",
  }));
}
