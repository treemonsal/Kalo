/**
 * Kalo is dark only. Earlier versions saved Hell/Dunkel/System in this cookie on the device.
 * The value is no longer read: any saved "light" or "system" ends up dark, and the client removes the cookie.
 */
export const legacyAppearanceCookie = "kalo-appearance";

export function clearLegacyAppearance() {
  document.cookie = legacyAppearanceCookie + "=; Path=/; Max-Age=0; SameSite=Lax"
    + (location.protocol === "https:" ? "; Secure" : "");
}
