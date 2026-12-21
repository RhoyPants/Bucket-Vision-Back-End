/** Reads ?page=&pageSize=&search= for server-side paged lists. */
export function parsePaging(query: any) {
  const page = Math.max(1, Math.trunc(Number(query?.page)) || 1);
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query?.pageSize)) || 25));
  const search = typeof query?.search === "string" ? query.search.trim().slice(0, 100) : "";
  return { page, pageSize, search, skip: (page - 1) * pageSize };
}
