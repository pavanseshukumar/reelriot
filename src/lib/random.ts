/** Seeds arrive on actions (Math.random() in [0,1)); turn one into a 32-bit PRNG seed. */
export function seedFrom(random: number) {
  return Math.floor(random * 2 ** 32) >>> 0;
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Never returns the original order when another order exists (so a jumble is never already solved). */
export function shuffleChanged<T>(items: readonly T[], rand: () => number, same = (a: T, b: T) => a === b): T[] {
  const distinct = items.some((x) => !same(x, items[0]));
  if (!distinct) return [...items];
  for (let tries = 0; tries < 20; tries++) {
    const out = shuffle(items, rand);
    if (out.some((x, i) => !same(x, items[i]))) return out;
  }
  // Fall back to a rotation, which always changes a list with two distinct items.
  return [...items.slice(1), items[0]];
}

/** random in [0,1) comes from the action. avoidId = the current item, so a reshuffle never repeats it at once. */
export function drawWithoutRepeat(
  allIds: readonly string[],
  usedIds: readonly string[],
  random: number,
  avoidId: string | null = null,
) {
  let used = usedIds.filter((id) => allIds.includes(id));
  let available = allIds.filter((id) => !used.includes(id));
  let recycled = false;
  if (available.length === 0) {
    recycled = true;
    used = [];
    available = allIds.length > 1 ? allIds.filter((id) => id !== avoidId) : [...allIds];
  }
  const id = available[Math.min(available.length - 1, Math.floor(random * available.length))] ?? null;
  return { id, usedIds: id ? [...used, id] : used, recycled };
}
