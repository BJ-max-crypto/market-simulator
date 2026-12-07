import type { CustomerRef } from "@/lib/customers/types";
import type { Segment, SegmentReport, SelectionReport } from "./schema";

export const ALGORITHM_VERSION = "stratified-seeded-v1";
export const BACKFILL_SEGMENT_KEY = "backfill";

export type SelectedMember = {
  customer_id: string;
  population_id: string;
  segment_key: string;
  intent: Segment["intent"] | "backfill";
  position: number;
};

function hashString(input: string): number {
  // cyrb53, truncated to 32 bits for mulberry32.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic shuffle: same items, seed, and salt always give the same order. */
export function seededShuffle<T extends { id: string }>(items: readonly T[], seed: string, salt: string): T[] {
  const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const random = mulberry32(hashString(`${seed}:${salt}`));
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  }
  return sorted;
}

/** Splits `size` across segments by share using the largest-remainder method. */
export function allocateQuotas(segments: Pick<Segment, "share">[], size: number): number[] {
  const totalShare = segments.reduce((sum, s) => sum + s.share, 0);
  if (totalShare <= 0) return segments.map(() => 0);
  const exact = segments.map((s) => (s.share / totalShare) * size);
  const quotas = exact.map(Math.floor);
  let remaining = size - quotas.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (remaining <= 0) break;
    quotas[index] += 1;
    remaining -= 1;
  }
  return quotas;
}

export function generateSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Stratified, seeded sampling without replacement. Segments draw from their
 * own candidate pools, most constrained first, never picking a customer
 * twice. Unfilled quota is backfilled from the general pool.
 */
export function selectMembers({
  segments,
  size,
  seed,
  candidatesBySegment,
  backfillPool,
}: {
  segments: Segment[];
  size: number;
  seed: string;
  candidatesBySegment: Map<string, CustomerRef[]>;
  backfillPool: CustomerRef[] | null;
}): { members: SelectedMember[]; report: SelectionReport } {
  const quotas = allocateQuotas(segments, size);
  const chosen = new Set<string>();
  const members: SelectedMember[] = [];
  const reports = new Map<string, SegmentReport>();

  const order = segments
    .map((segment, index) => ({ segment, quota: quotas[index], pool: candidatesBySegment.get(segment.key) ?? [] }))
    .sort((a, b) => a.pool.length - b.pool.length || a.segment.key.localeCompare(b.segment.key));

  for (const { segment, quota, pool } of order) {
    let selected = 0;
    if (quota > 0) {
      for (const candidate of seededShuffle(pool, seed, segment.key)) {
        if (selected >= quota) break;
        if (chosen.has(candidate.id)) continue;
        chosen.add(candidate.id);
        members.push({
          customer_id: candidate.id,
          population_id: candidate.population_id,
          segment_key: segment.key,
          intent: segment.intent,
          position: 0,
        });
        selected++;
      }
    }
    reports.set(segment.key, {
      key: segment.key,
      label: segment.label,
      intent: segment.intent,
      requested: quota,
      available: pool.length,
      selected,
      shortfall: quota - selected,
    });
  }

  const warnings: string[] = [];
  let backfilled = 0;
  const missing = size - members.length;
  if (missing > 0 && backfillPool) {
    for (const candidate of seededShuffle(backfillPool, seed, BACKFILL_SEGMENT_KEY)) {
      if (backfilled >= missing) break;
      if (chosen.has(candidate.id)) continue;
      chosen.add(candidate.id);
      members.push({
        customer_id: candidate.id,
        population_id: candidate.population_id,
        segment_key: BACKFILL_SEGMENT_KEY,
        intent: "backfill",
        position: 0,
      });
      backfilled++;
    }
  }

  const segmentReports = segments.map((s) => reports.get(s.key)!);
  for (const r of segmentReports) {
    if (r.shortfall > 0) {
      warnings.push(
        r.available === 0
          ? `No customers match "${r.label}".`
          : `Only ${r.selected} of ${r.requested} requested customers were available for "${r.label}".`,
      );
    }
  }
  if (backfilled > 0) {
    warnings.push(`${backfilled} customers were added from the general population to reach the requested size.`);
  }
  if (members.length < size) {
    warnings.push(`Only ${members.length} customers could be selected; the database has no more eligible profiles.`);
  }

  members.forEach((member, index) => {
    member.position = index;
  });

  return { members, report: { segments: segmentReports, backfilled, warnings } };
}
