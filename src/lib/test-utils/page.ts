import { vi } from "vitest";

/** Hides the page or brings it back, as the browser tells it. */
export function setPageVisible(visible: boolean): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(
    visible ? "visible" : "hidden",
  );
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}
