import type { Page } from "playwright";

/** From a small phone to a laptop, with the widths around every breakpoint. */
export const WIDTHS = [320, 360, 390, 640, 768, 1024, 1180, 1280];

/** What a person would notice on the page at these widths. Every sentence ends with the widths where it is true. */
export async function layoutProblems(page: Page, widths = WIDTHS) {
  await page.evaluate(async () => {
    document.querySelectorAll("details").forEach((details) => (details.open = true));
    await document.fonts.ready;
  });
  const found = new Map<string, number[]>();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const problem of await page.evaluate(findProblems)) found.set(problem, [...(found.get(problem) ?? []), width]);
  }
  // Text at 200 %, on a common phone: the page may get longer, but everything stays readable.
  await page.setViewportSize({ width: 360, height: 900 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  for (const problem of await page.evaluate(findProblems)) if (/wider|cut off/.test(problem)) found.set(`Large text: ${problem}`, [360]);
  return [...found].map(([problem, at]) => `${problem} (${at.join(", ")} px)`);
}

/** Runs in the browser. */
function findProblems() {
  type Side = "Left" | "Right" | "Top" | "Bottom";
  type Line = { rect: DOMRect; node: Text; block: Element | null; floats: boolean };

  const LONG_WORD = 16;
  const ROOM = 3;
  const problems = new Set<string>();
  const page = document.documentElement;
  const lines: Line[] = [];

  const styles = new Map<Element, CSSStyleDeclaration>();
  const styleOf = (element: Element) => styles.get(element) ?? styles.set(element, getComputedStyle(element)).get(element)!;
  const closest = (from: Element, matches: (style: CSSStyleDeclaration, element: Element) => boolean) => {
    for (let element: Element | null = from; element && element !== document.body; element = element.parentElement) if (matches(styleOf(element), element)) return element;
    return null;
  };
  const isPainted = (style: CSSStyleDeclaration) => style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none";
  const scrolls = (style: CSSStyleDeclaration, element: Element) => /auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth;
  const nameOf = ({ data }: Text) => {
    const text = data.replace(/[\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
    return `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;
  };

  if (page.scrollWidth > page.clientWidth) problems.add("The page is wider than the screen");

  const range = document.createRange();
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
    const holder = node.parentElement!;
    // The labels in the drawing are shortened on purpose. Beside or below it, they are written out.
    if (!node.data.trim() || holder.closest("option, script, style, [role=group], .window")) continue;
    if (!holder.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (closest(holder, ({ position }, { clientWidth }) => position === "absolute" && clientWidth === 1)) continue; // sr-only

    for (const { 0: word, index } of node.data.matchAll(/\S+@\S+|[^\s\-–/]+/g)) {
      if (word.length > LONG_WORD) continue;
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const tops = [...range.getClientRects()].filter(({ width }) => width > 1).map(({ top }) => top);
      if (Math.max(...tops) - Math.min(...tops) > 5) problems.add(`The word “${word}” is broken in ${nameOf(node)}`);
    }

    range.selectNodeContents(node);
    const parts = [...range.getClientRects()].filter(({ width }) => width > 1);
    const slack = Number.parseFloat(styleOf(holder).fontSize) * 0.3;
    for (const side of ["Left", "Right", "Top", "Bottom"] as Side[]) {
      const box = closest(holder, (style, element) => isPainted(style) || Number.parseFloat(style[`border${side}Width`]) > 0 || style.overflowX === "hidden" || scrolls(style, element));
      if (box && scrolls(styleOf(box), box)) continue;
      const style = box && styleOf(box);
      const edges = box?.getBoundingClientRect() ?? new DOMRect(0, -1e6, page.clientWidth, 2e6);
      const border = style ? Number.parseFloat(style[`border${side}Width`]) : 0;
      const gap = Math.min(
        ...parts.map((part) => ({ Left: part.left - edges.left, Right: edges.right - part.right, Top: part.top - edges.top, Bottom: edges.bottom - part.bottom })[side] - border),
      );
      const isSideways = side === "Left" || side === "Right";
      if (gap < (isSideways ? -0.5 : -slack)) problems.add(`${nameOf(node)} ${style?.overflowX === "hidden" ? "is cut off" : "leaves its box"}`);
      else if (isSideways && gap < ROOM && (!style || isPainted(style) || border > 0)) problems.add(`${nameOf(node)} touches the edge of its box`);
    }

    const block = closest(holder, ({ display }) => !display.startsWith("inline"));
    const floats = closest(holder, ({ position }) => position === "fixed" || position === "sticky") !== null;
    lines.push(...parts.map((rect) => ({ rect, node, block, floats })));
  }

  lines.forEach((a, index) => {
    for (const b of lines.slice(index + 1)) {
      if (a.node === b.node || a.block === b.block || a.floats !== b.floats) continue;
      const across = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const down = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (across > 2 && down > 0.4 * Math.min(a.rect.height, b.rect.height)) problems.add(`${nameOf(a.node)} and ${nameOf(b.node)} lie over each other`);
    }
  });
  return [...problems];
}
