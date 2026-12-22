import { LIBRARY_KEY } from "./offline";

/**
 * The page asks for the library while the app itself is still loading, so both arrive side by side instead of one
 * after the other. With a copy on this device it only asks whether something changed. Only the very first load uses this.
 */
type Early = { kaloFirstLoad?: { known: number | null; response: Promise<Response> } };
export const firstLoad = (owner: string) => `(function(){var k=null;try{var s=JSON.parse(localStorage.getItem("${LIBRARY_KEY}"));if(s&&s[0]===${JSON.stringify(owner).replace(/</g, "\\u003c")})k=s[1]}catch(e){}
var r=fetch("/api/workspace"+(k===null?"":"?known="+k),{cache:"no-store",headers:{"X-Kalo-Account":${JSON.stringify(owner).replace(/</g, "\\u003c")}}});r.catch(function(){});window.kaloFirstLoad={known:k,response:r}})()`;

export function takeFirstLoad() {
  const early = (window as Early).kaloFirstLoad;
  delete (window as Early).kaloFirstLoad;
  return early;
}
