import Link from "next/link";
import { Masthead } from "@/components/Masthead";

export default function NotFound() {
  return (
    <>
      <Masthead compact />
      <main className="wrap">
        <section className="panel">
          <h2>Not found</h2>
          <p>That snapshot or domain is not in this workspace.</p>
          <p className="navline"><Link href="/">Return to the workspace</Link></p>
        </section>
      </main>
    </>
  );
}
