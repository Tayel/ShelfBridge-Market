import { featureOn, type FeatureKey } from "@/lib/features";
import { useSession, useStore } from "@/lib/store";

/**
 * Is a module available to this person? It is when its switch is on, and always for the InRaf team (so they can
 * check it on the live site before switching it on for everyone). `preview` is true when only the team sees it.
 */
export function useFeature(key: FeatureKey): { on: boolean; preview: boolean } {
  const st = useStore();
  const session = useSession();
  const forAll = featureOn(st, key);
  const team = session.live ? !!session.me?.isAdmin : st.role === "admin";
  return { on: forAll || team, preview: !forAll && team };
}
