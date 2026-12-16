import { queryOptions, useQuery } from '@tanstack/react-query';
import type { QueryConfig } from '@/lib/react-query';

// Client-side loader for a file a session touched, shared by the agent and session artifact views.

export type FileContentResult =
  { ok: true; content: string } | { ok: false; error: string };

/** A server error comes back as `{ ok: false }`; a network error rejects. */
export async function fetchSessionFile(
  sessionId: string,
  filePath: string,
): Promise<FileContentResult> {
  const r = await fetch(
    `/api/v2/sessions/${sessionId}/file?path=${encodeURIComponent(filePath)}`,
  );
  const d = await r.json();
  return r.ok
    ? { ok: true, content: d.content }
    : { ok: false, error: d.error || `HTTP ${r.status}` };
}

export const getSessionFileQueryOptions = ({
  sessionId,
  filePath,
}: {
  sessionId: string;
  filePath: string;
}) => {
  return queryOptions({
    queryKey: ['session-file', sessionId, filePath],
    queryFn: () => fetchSessionFile(sessionId, filePath),
  });
};

type UseSessionFileOptions = {
  sessionId: string;
  filePath: string;
  queryConfig?: QueryConfig<typeof getSessionFileQueryOptions>;
};

export const useSessionFile = ({
  sessionId,
  filePath,
  queryConfig,
}: UseSessionFileOptions) => {
  return useQuery({
    ...getSessionFileQueryOptions({ sessionId, filePath }),
    ...queryConfig,
  });
};
