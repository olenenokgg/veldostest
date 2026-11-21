export function alphabeticalProducts<T extends { name: string }>(products: readonly T[]): T[] {
  return [...products].sort((a, b) => a.name.trim().localeCompare(b.name.trim(), "ru", {
    sensitivity: "base",
    numeric: true,
  }));
}