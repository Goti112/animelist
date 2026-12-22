import { expect, test } from "@playwright/test";

interface Shift extends PerformanceEntry {
  value: number;
  sources: { node: Element | null; previousRect: DOMRect; currentRect: DOMRect }[];
}

/** Google asks for less than 0.1; what moves under a finger gets the wrong tap. */
// Not the season: with only two shows, the test data is nothing like a real week.
for (const path of ["/", "/search?q=frieren", "/genre/fantasy", "/sign-in"]) {
  test(`${path} does not jump while it loads on a phone`, async ({ page }) => {
    // Such as a page that differs from what the server sent, which React then builds again.
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      const seen = window as unknown as { shifts: object[] };
      seen.shifts = [];
      new PerformanceObserver((list) => {
        for (const { value, sources } of list.getEntries() as Shift[]) {
          const moved = sources.map(({ node, previousRect, currentRect }) => {
            const { nodeName, className } = node ?? { nodeName: "?", className: "" };
            return `${nodeName}.${className} ${previousRect.y} to ${currentRect.y}`;
          });
          seen.shifts.push({ value, moved });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(path, { waitUntil: "networkidle" });
    const shifts = await page.evaluate(
      () => (window as unknown as { shifts: { value: number }[] }).shifts,
    );
    // The title takes a line less when its font arrives late: 0.04.
    expect(shifts.filter(({ value }) => value > 0.05)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
