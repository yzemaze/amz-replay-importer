export interface ReplayArchive {
  tableId: string;
  data: {
    table: number;
    info: unknown;
    log: { data: { logs: unknown[]; players?: unknown[]; [key: string]: unknown }; [key: string]: unknown };
  };
}
export function fetchReplay(
  tableId: string,
  context: { document: Document; fetch: typeof fetch },
): Promise<ReplayArchive>;
