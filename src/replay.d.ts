export const LAB_URL: string;
export function replayUrl(logs: unknown, appUrl?: string): string;
export function fetchReplay(
  tableId: string,
  context: { document: Document; fetch: typeof fetch },
): Promise<string>;
