/** How many windows hold the page. They can close in any order: going back removes the card mode before its own window. */
let holding = 0;
let release: () => void = () => undefined;

/** Holds the page still behind a full-screen modal, including mobile Safari. The last window to close lets it go. */
export function lockViewport() {
  if (holding++ === 0) release = hold();
  let locked = true;
  return () => {
    if (!locked) return;
    locked = false;
    if (--holding === 0) release();
  };
}

function hold() {
  const root = document.documentElement.style;
  const body = document.body.style;
  const left = window.scrollX;
  const top = window.scrollY;
  const previousRoot = { overflow: root.overflow, overscrollBehavior: root.overscrollBehavior };
  const previousBody = { position: body.position, top: body.top, left: body.left, width: body.width, overflow: body.overflow };
  Object.assign(root, { overflow: "hidden", overscrollBehavior: "none" });
  Object.assign(body, { position: "fixed", top: -top + "px", left: -left + "px", width: "100%", overflow: "hidden" });
  return () => {
    Object.assign(root, previousRoot);
    Object.assign(body, previousBody);
    window.scrollTo({ left, top, behavior: "instant" });
  };
}
