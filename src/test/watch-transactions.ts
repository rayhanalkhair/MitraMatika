import { vi } from "vitest";

/**
 * Test helper: records the text of every statement a handler runs through `db.transaction`, so a
 * test can prove a lookup ran under the teacher's database role (`runAsUser` sets the role and the
 * JWT subject at the start of its transaction) instead of on the service connection.
 */
export function watchTransactions(db: { transaction: unknown }) {
  const statements: string[] = [];
  let transactions = 0;
  const target = db as {
    transaction: (
      callback: (tx: { execute: (query: unknown) => unknown }) => unknown,
      config?: unknown,
    ) => unknown;
  };
  const original = target.transaction.bind(target);
  const spy = vi.spyOn(target, "transaction").mockImplementation((callback, config) => {
    transactions += 1;
    return original((tx: { execute: (query: unknown) => unknown }) => {
      const execute = tx.execute.bind(tx);
      tx.execute = (query: unknown) => {
        statements.push(
          JSON.stringify((query as { queryChunks?: unknown }).queryChunks ?? query),
        );
        return execute(query);
      };
      return callback(tx);
    }, config);
  });
  return {
    statements,
    transactions: () => transactions,
    /** True when some transaction switched to the teacher's role and named the teacher. */
    ranAsTeacher: () =>
      statements.some((s) => s.includes("set local role authenticated")) &&
      statements.some((s) => s.includes("request.jwt.claim.sub")),
    restore: () => {
      spy.mockRestore();
    },
  };
}
