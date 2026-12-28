/**
 * The 3D shop walk-in and everything added with it. On for previews and local work, off on the live site until
 * VITE_SHOP_WALKIN=on is set. vite.config.ts and the server use the same rule.
 */
export function walkinSwitch(value: string | undefined, vercelEnv: string | undefined) {
  if (value) return /^(on|1|true|yes)$/i.test(value.trim());
  return vercelEnv !== "production";
}
