/** Something wrong on a job that the office was told about. */
export interface JobProblem {
  id: string;
  body: string;
  reportedByName: string;
  createdAt: string;
  /** Null while someone still has to deal with it. */
  resolvedAt: string | null;
  resolvedByName: string | null;
}

export const MAX_PROBLEM_LENGTH = 2000;

/** What still needs someone, and what was dealt with. */
export const sortProblems = (problems: readonly JobProblem[]) => ({
  open: problems.filter((p) => p.resolvedAt === null),
  sorted: problems.filter((p) => p.resolvedAt !== null),
});
