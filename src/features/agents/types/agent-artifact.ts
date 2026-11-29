/** One file an agent wrote or edited, as the agent artifacts API returns it. */
export interface ArtifactRow {
  id: string;
  file_path: string;
  tool_name: string;
  type: 'create' | 'modify' | 'delete';
  timestamp: number | null;
  content_size: number;
}
