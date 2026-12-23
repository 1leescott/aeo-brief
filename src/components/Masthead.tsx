import Link from "next/link";

export function Masthead({ compact = false }: { compact?: boolean }) {
  return (
    <header className="mast">
      <div className="wrap">
        <div className="kicker">{compact ? "Can customers find you on Google and AI search?" : "Technical intelligence · AEO"}</div>
        <h1>
          <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>
            AEO Brief
          </Link>
        </h1>
        {compact ? null : (
          <>
            <p className="lede">
              Live technical audit and monthly change brief for small businesses. The server fetches the public page,
              robots.txt, sitemap.xml, and optional llms.txt, then reports crawler access, schema, and citability.
            </p>
            <p className="honesty">
              This tool does not query ChatGPT, Perplexity, Gemini, or X, and it does not invent rankings, traffic, or
              mention counts. Findings come from files the server actually retrieved.
            </p>
          </>
        )}
      </div>
    </header>
  );
}
