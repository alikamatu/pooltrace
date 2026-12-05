/** Slices one page and reports totals; an out-of-range page is empty, not an error. */
export function paginate<T>(items: T[], page: number, limit: number) {
  const total = items.length;
  return {
    data: items.slice((page - 1) * limit, (page - 1) * limit + limit),
    pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
  };
}
