import { z } from 'zod';

export const MAX_PAGE_SIZE = 100;

export const paginationShape = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
};

/** Query-string boolean. z.coerce.boolean would read "false" as true. */
export const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
}

export function offsetOf(p: { page: number; pageSize: number }): number {
  return (p.page - 1) * p.pageSize;
}

export function paginated<T>(items: T[], p: { page: number; pageSize: number }, total: number): Paginated<T> {
  return {
    items,
    pagination: { page: p.page, pageSize: p.pageSize, total, totalPages: Math.ceil(total / p.pageSize) },
  };
}

/** Escapes LIKE wildcards so user input matches literally. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
