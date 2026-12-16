import { SessionWorkspace } from './session-workspace';

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SessionWorkspace sessionId={id} />;
}
