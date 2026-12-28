import { useState } from "react";
import { useLocation, useSearch } from "wouter";

/** Change parts of this page's address without adding a step to the Back button. */
export function useSetParams() {
  const [path, go] = useLocation();
  return (patch: Record<string, string | null>, opts: { push?: boolean; state?: unknown } = {}) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) if (v === null) p.delete(k); else p.set(k, v);
    const q = p.toString();
    go(q ? `${path}?${q}` : path, { replace: !opts.push, state: opts.push ? opts.state : window.history.state });
  };
}

/** A small piece of page state kept in the address, so changing the language keeps it. `on` false: plain state. */
export function useUrlParam(name: string, on = true): [string | null, (v: string | null) => void] {
  const fromUrl = new URLSearchParams(useSearch()).get(name);
  const [local, setLocal] = useState<string | null>(null);
  const set = useSetParams();
  return on ? [fromUrl, (v) => set({ [name]: v })] : [local, setLocal];
}
