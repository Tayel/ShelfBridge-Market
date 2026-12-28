import { useSyncExternalStore } from "react";

const query = () => window.matchMedia("(max-width: 1023px)");
/** True where the page is one column, so a panel beside the picture would end up far below it. */
export const useIsNarrow = () => useSyncExternalStore(
  (f) => { const q = query(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); },
  () => query().matches, () => false,
);
