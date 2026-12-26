/** How many rows of a long list fit on one page. */
export const PAGE_ROWS = 50;

/** One page of a list that is loaded as a whole, because its order or its counts need every row. */
export const pageOf = <Row>(rows: Row[], page = 1) => ({ rows: rows.slice((page - 1) * PAGE_ROWS, page * PAGE_ROWS), hasMore: rows.length > page * PAGE_ROWS });
