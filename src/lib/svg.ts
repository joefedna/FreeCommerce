/**
 * Why a drawing cannot be used, or null when it can. An SVG is a small web page: it could carry scripts, or fetch
 * things from elsewhere. Drawing programs write neither, so such a file is refused instead of repaired.
 */
export function svgProblem(source: string): string | null {
  const text = source.replace(/<!--[\s\S]*?-->/g, '');
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE[^>[]*(\[[^\]]*\]\s*)?>\s*)?<svg[\s>]/i.test(text)) return 'This is not an SVG file';
  if (/<!ENTITY/i.test(text)) return 'This SVG uses shorthand that browsers may not read. Export it again as plain SVG';
  if (/<([\w-]+:)?(script|foreignObject|iframe|embed|object|handler)[\s/>]/i.test(text) || /[\s"'/]on[a-z]+\s*=/i.test(text) || /javascript\s*:/i.test(text)) return 'This SVG has a script in it. Export it again as plain SVG';
  if (/(href|src)\s*=\s*["']?\s*(https?:)?\/\//i.test(text) || /url\(\s*["']?\s*(https?:)?\/\//i.test(text) || /@import/i.test(text)) return 'This SVG loads something from another website. Export it again with everything inside';
  return null;
}
