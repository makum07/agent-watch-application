/** One file write or edit in a session, as the session artifacts API returns it. */
export interface SessionArtifactRow {
  id: string;
  file_path: string;
  tool_name: string;
  type: string;
  timestamp: number | null;
  content_size: number;
  agent_id: string;
  content_preview: string | null;
}
