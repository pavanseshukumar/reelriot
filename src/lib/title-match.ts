/**
 * Judging a typed movie title. Telugu titles have no single English spelling
 * ("Baahubali"/"Bahubali", "Siva"/"Shiva"), so this is forgiving on purpose.
 */

export type Titled = { title: string; aliases?: readonly string[] };

function stripAccents(text: string) {
  try {
    return text.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  } catch {
    return text;
  }
}

export function titleKey(text: unknown) {
  return stripAccents(String(text ?? ''))
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

function phoneticKey(text: string) {
  const k = titleKey(text).replace(/ee/g, 'i').replace(/oo/g, 'u');
  // Drop the aspirate h, but not a leading h.
  const noH = k.charAt(0) + k.slice(1).replace(/h/g, '');
  return noH.replace(/w/g, 'v').replace(/(.)\1+/g, '$1');
}

export function editDistance(a: string, b: string) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const allowedTypos = (len: number) => (len >= 10 ? 2 : len >= 5 ? 1 : 0);

/** The title, its aliases, and the part before a colon ("Baahubali: The Beginning" → "Baahubali"). */
export function acceptedTitles(movie: Titled) {
  const titles = [movie.title, ...(movie.aliases ?? [])];
  const heads = titles.map((t) => t.split(':')[0]).filter((h) => titleKey(h).length >= 4);
  return [...new Set([...titles, ...heads])];
}

export function isExactTitle(movie: Titled, guess: string) {
  const plain = titleKey(guess);
  return plain.length >= 1 && acceptedTitles(movie).some((t) => titleKey(t) === plain);
}

export function isGuessCorrect(movie: Titled | null | undefined, guess: string) {
  const plain = titleKey(guess);
  if (!movie || plain.length < 2) return false;
  const titles = acceptedTitles(movie);
  if (titles.some((t) => titleKey(t) === plain)) return true; // needed for "RRR" → "r"
  const typed = phoneticKey(guess);
  return titles.some((t) => {
    const answer = phoneticKey(t);
    return (
      !!answer &&
      (typed === answer || editDistance(typed, answer) <= allowedTypos(Math.min(typed.length, answer.length)))
    );
  });
}
