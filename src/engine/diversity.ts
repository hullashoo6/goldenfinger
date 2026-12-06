/**
 * Structural diversity: how many genuinely different reasoning problems a set of instances contains,
 * measured on structural signatures (not seeds, prices or names). Normalised entropy is 1 when all
 * observed structures are equally common and 0 when every instance has the same structure.
 */
export function structuralDiversity(signatures: string[]) {
  const counts = new Map<string, number>();
  for (const s of signatures) counts.set(s, (counts.get(s) ?? 0) + 1);
  const n = signatures.length;
  const distinct = counts.size;
  let h = 0;
  for (const c of counts.values()) h -= (c / n) * Math.log(c / n);
  return {
    instances: n,
    distinct_structures: distinct,
    largest_share: n ? Math.max(...counts.values()) / n : 0,
    normalized_entropy: distinct > 1 ? h / Math.log(distinct) : 0,
  };
}
