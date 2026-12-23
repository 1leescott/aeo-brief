import type { AccessStatus, BotAccess, BotClass } from "./types";

export const BOTS: { name: string; class: BotClass; purpose: string }[] = [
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

type Rule = { allow: boolean; path: string };
type Group = { agents: string[]; rules: Rule[] };

export type RobotsDoc = {
  groups: Group[];
  sitemaps: string[];
};

function stripComment(line: string): string {
  const i = line.indexOf("#");
  return (i === -1 ? line : line.slice(0, i)).trim();
}

export function parseRobots(text: string): RobotsDoc {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let sawRule = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = stripComment(raw);
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }
    if (field === "allow" || field === "disallow") {
      if (!current) {
        current = { agents: ["*"], rules: [] };
        groups.push(current);
      }
      sawRule = true;
      current.rules.push({ allow: field === "allow", path: value });
    }
  }
  return { groups, sitemaps };
}

function agentMatches(ruleAgent: string, bot: string): boolean {
  if (ruleAgent === "*") return true;
  const b = bot.toLowerCase();
  return b === ruleAgent || b.startsWith(ruleAgent) || ruleAgent.startsWith(b);
}

function groupsForBot(doc: RobotsDoc, bot: string): Group[] {
  const specific = doc.groups.filter((g) => g.agents.some((a) => a !== "*" && agentMatches(a, bot)));
  if (specific.length) return specific;
  return doc.groups.filter((g) => g.agents.includes("*"));
}

function pathMatches(rulePath: string, path: string): boolean {
  if (rulePath === "") return false;
  if (rulePath === "/") return true;
  const escaped = rulePath
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\\\$$/, "$");
  try {
    return new RegExp(`^${escaped}`).test(path);
  } catch {
    return path.startsWith(rulePath);
  }
}

function evaluatePath(groups: Group[], path: string): { allowed: boolean; rule: string | null } {
  const matches: { allow: boolean; path: string; len: number }[] = [];
  for (const group of groups) {
    for (const rule of group.rules) {
      if (rule.path === "" && !rule.allow) {
        // Empty Disallow means allow all; skip as a matcher.
        continue;
      }
      if (pathMatches(rule.path || "/", path) || (rule.path === "/" && path.startsWith("/"))) {
        if (rule.path === "" ) continue;
        matches.push({ allow: rule.allow, path: rule.path, len: rule.path.length });
      }
    }
  }
  if (matches.length === 0) return { allowed: true, rule: null };
  matches.sort((a, b) => b.len - a.len || Number(b.allow) - Number(a.allow));
  const winner = matches[0];
  return {
    allowed: winner.allow,
    rule: `${winner.allow ? "Allow" : "Disallow"}: ${winner.path}`,
  };
}

export function evaluateBots(doc: RobotsDoc | null, pagePath: string): BotAccess[] {
  return BOTS.map((bot) => {
    if (!doc) {
      return {
        name: bot.name,
        class: bot.class,
        purpose: bot.purpose,
        status: "unknown" as AccessStatus,
        matchedGroup: null,
        matchedRule: null,
        pathChecked: pagePath,
      };
    }
    const groups = groupsForBot(doc, bot.name);
    const matchedGroup = groups[0]?.agents.join(", ") ?? null;
    const home = evaluatePath(groups, "/");
    const page = evaluatePath(groups, pagePath || "/");
    let status: AccessStatus = "allowed";
    if (!home.allowed && !page.allowed) status = "blocked";
    else if (home.allowed !== page.allowed) status = "partial";
    else if (!page.allowed) status = "blocked";
    return {
      name: bot.name,
      class: bot.class,
      purpose: bot.purpose,
      status,
      matchedGroup,
      matchedRule: page.rule ?? home.rule,
      pathChecked: pagePath,
    };
  });
}

export function unknownBots(pagePath: string): BotAccess[] {
  return evaluateBots(null, pagePath);
}
