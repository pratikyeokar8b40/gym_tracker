/** The free-exercise-db photo CDN. Only path strings live in the catalog. */
export const imageUrl = (path: string) =>
  `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/${path}`
