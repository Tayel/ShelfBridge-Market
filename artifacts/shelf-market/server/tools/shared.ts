import { createHash } from "node:crypto";

/** A short, non-secret id for a database (host + name), so tools can tell two databases apart without printing the URL. */
export function identityOf(url: string) {
  const u = new URL(url);
  return createHash("sha256").update(`${u.hostname}:${u.port || 5432}/${u.pathname.slice(1)}`).digest("hex").slice(0, 16);
}
