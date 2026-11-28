/** Small fetch helpers for bundled asset indexes. */

export async function fetchJSON<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Asset failed to load (${response.status}): ${url}`);
  return (await response.json()) as T;
}

/** DawnLike lookup by semantic id or human name ("iron_golem" / "iron golem"). */
export function monsterById<T extends { id: string; name: string }>(
  index: { monsters: T[] },
  idOrName: string,
): T | undefined {
  const needle = String(idOrName || "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return index.monsters.find(
    (monster) =>
      monster.id === needle ||
      monster.name.toLowerCase().replace(/[\s-]+/g, "_") === needle,
  );
}