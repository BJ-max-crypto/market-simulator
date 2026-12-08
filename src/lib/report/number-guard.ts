/**
 * Claude writes the report prose but must not produce statistics of its own.
 * Every number in its text has to be traceable to a figure the backend
 * computed (or to the idea itself, such as the stated price).
 */

const NUMBER = /(?<![A-Za-z\d])\d[\d,]*(?:\.\d+)?/g;

function addVariants(set: Set<number>, value: number) {
  set.add(value);
  set.add(Math.round(value));
  set.add(Math.round(value * 10) / 10);
  if (value >= 0 && value <= 1) {
    // Shares are stored as fractions and usually written as percentages.
    set.add(Math.round(value * 100));
    set.add(Math.round(value * 1000) / 10);
  }
}

function collect(set: Set<number>, value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) addVariants(set, value);
  else if (typeof value === "string") for (const n of extractNumbers(value)) addVariants(set, n);
  else if (Array.isArray(value)) value.forEach((v) => collect(set, v));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collect(set, v));
}

export function extractNumbers(text: string): number[] {
  return [...text.matchAll(NUMBER)].map((m) => Number(m[0].replace(/,/g, ""))).filter(Number.isFinite);
}

/** Builds the set of numbers the narrative may cite. Small integers (0–10) are always allowed for ordinary prose. */
export function allowedNumbers(...sources: unknown[]): Set<number> {
  const set = new Set<number>();
  for (let i = 0; i <= 10; i++) set.add(i);
  sources.forEach((s) => collect(set, s));
  return set;
}

/** Returns the numbers in `text` that don't match any allowed figure. */
export function unsupportedNumbers(text: string, allowed: Set<number>): number[] {
  const values = [...allowed];
  return extractNumbers(text).filter((n) => !allowed.has(n) && !values.some((a) => Math.abs(a - n) < 0.051));
}

/** Walks every string in a value and reports the unsupported numbers with their paths. */
export function findUnsupportedNumbers(value: unknown, allowed: Set<number>, path: (string | number)[] = []) {
  const problems: { path: (string | number)[]; numbers: number[] }[] = [];
  if (typeof value === "string") {
    const bad = unsupportedNumbers(value, allowed);
    if (bad.length) problems.push({ path, numbers: bad });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => problems.push(...findUnsupportedNumbers(v, allowed, [...path, i])));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) problems.push(...findUnsupportedNumbers(v, allowed, [...path, k]));
  }
  return problems;
}
