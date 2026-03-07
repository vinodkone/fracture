// In-memory Supabase mock for testing
import { v4 as uuidv4 } from 'uuid';

type Row = Record<string, unknown>;
type Store = { [table: string]: Row[] };

// Shared in-memory store - persists within a test run, cleared by clearData()
const store: Store = {
  users: [],
  members: [],
  groups: [],
  expenses: [],
  settlements: [],
};

function makeBuilder(table: string) {
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  const filters: Array<(row: Row) => boolean> = [];
  let insertData: Row | null = null;
  let updateData: Row | null = null;
  let isSingle = false;
  let hasSelectAfterWrite = false;

  const builder = {
    select(_fields?: string) {
      if (op === 'insert' || op === 'update') {
        hasSelectAfterWrite = true;
      } else {
        op = 'select';
      }
      return builder;
    },
    insert(data: Row) {
      op = 'insert';
      insertData = data;
      return builder;
    },
    update(data: Row) {
      op = 'update';
      updateData = data;
      return builder;
    },
    delete() {
      op = 'delete';
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push((row) => row[col] === val);
      return builder;
    },
    neq(col: string, val: unknown) {
      filters.push((row) => row[col] !== val);
      return builder;
    },
    in(col: string, arr: unknown[]) {
      filters.push((row) => arr.includes(row[col]));
      return builder;
    },
    contains(col: string, arr: unknown[]) {
      filters.push((row) => {
        const rowArr = (row[col] as unknown[]) || [];
        return (arr as unknown[]).every((item) => rowArr.includes(item));
      });
      return builder;
    },
    or(str: string) {
      // Parse "col.eq.val,col.eq.val" format used for settlements delete
      filters.push((row) =>
        str.split(',').some((part) => {
          const m = part.match(/^(\w+)\.eq\.(.+)$/);
          return m ? row[m[1]] === m[2] : false;
        })
      );
      return builder;
    },
    order(_col: string, _opts?: unknown) {
      return builder;
    },
    single() {
      isSingle = true;
      return builder;
    },
    then(
      resolve: (value: { data: unknown; error: unknown }) => void,
      reject: (reason?: unknown) => void
    ) {
      try {
        if (!store[table]) store[table] = [];
        const tableData = store[table];
        const matchFn = (row: Row) => filters.every((f) => f(row));

        if (op === 'select') {
          const results = tableData.filter(matchFn);
          if (isSingle) {
            if (results.length === 0) {
              resolve({ data: null, error: { code: 'PGRST116' } });
            } else {
              resolve({ data: { ...results[0] }, error: null });
            }
          } else {
            resolve({ data: results.map((r) => ({ ...r })), error: null });
          }
        } else if (op === 'insert') {
          const newRow: Row = {
            id: uuidv4(),
            created_at: new Date().toISOString(),
            ...insertData,
          };
          store[table].push(newRow);
          if (isSingle) {
            resolve({ data: { ...newRow }, error: null });
          } else {
            resolve({ data: [{ ...newRow }], error: null });
          }
        } else if (op === 'update') {
          let updated: Row | null = null;
          store[table] = tableData.map((row) => {
            if (matchFn(row)) {
              updated = { ...row, ...updateData };
              return updated;
            }
            return row;
          });
          if (hasSelectAfterWrite && isSingle) {
            if (!updated) {
              resolve({ data: null, error: { code: 'PGRST116' } });
            } else {
              resolve({ data: { ...updated }, error: null });
            }
          } else {
            resolve({ data: null, error: null });
          }
        } else if (op === 'delete') {
          store[table] = tableData.filter((row) => !matchFn(row));
          resolve({ data: null, error: null });
        }
      } catch (e) {
        reject(e);
      }
    },
  };

  return builder;
}

export const supabase = {
  from: (table: string) => makeBuilder(table),
};

// Type stubs (these interfaces are erased at runtime; only needed for TS)
export interface DbUser { id: string; email: string; name: string | null; image: string | null; google_id: string; linked_member_ids: string[]; created_at: string; updated_at: string; }
export interface DbMember { id: string; name: string; created_at: string; }
export interface DbGroup { id: string; name: string; member_ids: string[]; created_at: string; }
export interface DbExpense { id: string; group_id: string; description: string; amount: number; paid_by_member_id: string; split_type: string; split_details: { memberId: string; value: number }[]; created_at: string; }
export interface DbSettlement { id: string; group_id: string; from_member_id: string; to_member_id: string; amount: number; created_at: string; }
