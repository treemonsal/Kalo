/**
 * Kalo has one look: Graphit, dark. Earlier versions saved on the device a colour scheme
 * (kalo-appearance: dark, light or system) and a design (kalo-design: current or classic for Indigo).
 * Neither is read anymore, so every old value shows Graphit dark. The client removes both cookies.
 */
export const legacyPreferenceCookies = ["kalo-appearance", "kalo-design"] as const;

export function clearLegacyPreferences() {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  for (const name of legacyPreferenceCookies) document.cookie = name + "=; Path=/; Max-Age=0; SameSite=Lax" + secure;
}
