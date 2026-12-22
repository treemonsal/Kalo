/**
 * The page asks for the library while the app itself is still loading, so both arrive side by side instead of one
 * after the other. Only the very first load uses this answer.
 */
type Early = { kaloFirstLoad?: Promise<Response> };
export const FIRST_LOAD = 'window.kaloFirstLoad=fetch("/api/workspace",{cache:"no-store"});window.kaloFirstLoad.catch(function(){})';

export function takeFirstLoad() {
  const early = (window as Early).kaloFirstLoad;
  delete (window as Early).kaloFirstLoad;
  return early;
}
