import { Agent, fetch as undiciFetch } from "undici";
import { lookup as dnsLookup } from "node:dns";
import { assertPublicHost, isBlockedIp, normalizePublicUrl, SsrfError } from "./ssrf";
import type { FetchRecord } from "./types";

const USER_AGENT =
  "AEOBrief/1.0 (technical AEO audit; fetches public HTML, robots.txt, sitemap.xml, and llms.txt)";

const PAGE_LIMIT = 1_500_000;
const TEXT_LIMIT = 400_000;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;

const dispatcher = new Agent({
  connect: {
    lookup(hostname, options, callback) {
      dnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
        const wantAll = Boolean(options && typeof options === "object" && "all" in options && options.all);
        if (err) {
          if (wantAll) callback(err, []);
          else callback(err, "", 4);
          return;
        }
        const list = Array.isArray(addresses) ? addresses : [];
        if (list.length === 0) {
          const empty = new Error("No addresses");
          if (wantAll) callback(empty, []);
          else callback(empty, "", 4);
          return;
        }
        for (const item of list) {
          if (isBlockedIp(item.address)) {
            const blocked = new Error("Blocked private address");
            if (wantAll) callback(blocked, []);
            else callback(blocked, "", 4);
            return;
          }
        }
        if (wantAll) {
          callback(null, list);
          return;
        }
        const first = list[0];
        callback(null, first.address, first.family);
      });
    },
  },
});

export type FetchedBody = FetchRecord & { body: string | null };

function emptyRecord(requestedUrl: string, error: string, note: string | null = null): FetchedBody {
  return {
    requestedUrl,
    finalUrl: null,
    status: null,
    ok: false,
    contentType: null,
    bytes: 0,
    redirected: false,
    note,
    error,
    body: null,
  };
}

function cloudflareNote(status: number, headers: Headers, body: string): string | null {
  const server = (headers.get("server") || "").toLowerCase();
  const cfRay = headers.get("cf-ray");
  const challenge =
    /just a moment|cf-browser-verification|challenge-platform|attention required|checking your browser/i.test(
      body.slice(0, 4000),
    );
  if (status === 403 || status === 503) {
    if (cfRay || server.includes("cloudflare") || challenge) {
      return `The host returned HTTP ${status} with a Cloudflare or bot-challenge page. The audit records that status honestly; HTML checks that need the page body may be incomplete.`;
    }
    return `The host returned HTTP ${status}. The audit continues with whatever public files could still be read.`;
  }
  if (challenge) {
    return "The response looks like a bot-challenge interstitial rather than the public page HTML.";
  }
  return null;
}

async function readLimited(res: Awaited<ReturnType<typeof undiciFetch>>, limit: number): Promise<{ text: string; bytes: number; truncated: boolean }> {
  if (!res.body) return { text: "", bytes: 0, truncated: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    bytes += value.byteLength;
    if (bytes > limit) {
      truncated = true;
      const overflow = bytes - limit;
      const keep = value.byteLength - overflow;
      if (keep > 0) chunks.push(value.subarray(0, keep));
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      break;
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: buf.toString("utf8"), bytes: buf.byteLength, truncated };
}

export async function fetchPublic(
  rawUrl: string,
  options: { limit?: number; accept?: string } = {},
): Promise<FetchedBody> {
  const limit = options.limit ?? TEXT_LIMIT;
  let current: URL;
  try {
    current = normalizePublicUrl(rawUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid URL";
    return emptyRecord(rawUrl, message);
  }

  const requestedUrl = current.toString();
  let redirected = false;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublicHost(current.hostname);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      let res: Awaited<ReturnType<typeof undiciFetch>>;
      try {
        res = await undiciFetch(current.toString(), {
          method: "GET",
          redirect: "manual",
          dispatcher,
          signal: controller.signal,
          headers: {
            "user-agent": USER_AGENT,
            accept: options.accept ?? "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8",
            "accept-language": "en",
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get("location");
        try {
          await res.body?.cancel();
        } catch {
          /* ignore */
        }
        if (!location) {
          return {
            requestedUrl,
            finalUrl: current.toString(),
            status: res.status,
            ok: false,
            contentType: res.headers.get("content-type"),
            bytes: 0,
            redirected,
            note: "Redirect response had no Location header.",
            error: null,
            body: null,
          };
        }
        let next: URL;
        try {
          next = normalizePublicUrl(new URL(location, current).toString());
        } catch (error) {
          const message = error instanceof Error ? error.message : "Redirect blocked";
          return emptyRecord(requestedUrl, `Redirect blocked: ${message}`);
        }
        current = next;
        redirected = true;
        continue;
      }

      const contentType = res.headers.get("content-type");
      const { text, bytes, truncated } = await readLimited(res, limit);
      const noteParts: string[] = [];
      const cf = cloudflareNote(res.status, res.headers as unknown as Headers, text);
      if (cf) noteParts.push(cf);
      if (truncated) noteParts.push(`Response was truncated at ${limit.toLocaleString()} bytes.`);
      return {
        requestedUrl,
        finalUrl: current.toString(),
        status: res.status,
        ok: res.status >= 200 && res.status < 300,
        contentType,
        bytes,
        redirected,
        note: noteParts.length ? noteParts.join(" ") : null,
        error: null,
        body: text,
      };
    }
    return emptyRecord(requestedUrl, `Too many redirects (limit ${MAX_REDIRECTS}).`);
  } catch (error) {
    const err = error as { name?: string; cause?: { message?: string }; message?: string };
    if (err?.name === "AbortError") {
      return emptyRecord(requestedUrl, "The request timed out after 10 seconds.", "Timeout while fetching this URL.");
    }
    if (error instanceof SsrfError) {
      return emptyRecord(requestedUrl, error.message);
    }
    const message = err?.cause?.message || err?.message || "Fetch failed";
    if (/blocked private|private address/i.test(message)) {
      return emptyRecord(requestedUrl, "That hostname resolves to a private or reserved address and cannot be audited.");
    }
    return emptyRecord(requestedUrl, message, "The server could not complete this fetch.");
  }
}

export async function fetchPage(url: string): Promise<FetchedBody> {
  return fetchPublic(url, {
    limit: PAGE_LIMIT,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  });
}

export function originOf(url: URL): string {
  return `${url.protocol}//${url.host}`;
}
