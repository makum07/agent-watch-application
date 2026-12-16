// Hands file content from an artifact list (agent artifacts, session files) to the artifact pane
// it opens in, keyed by the pane tab's artifactId. Lives for the page's lifetime, like the tabs.

export type ArtifactContent = {
  filePath: string;
  content: string;
  lang: string;
};

const cache = new Map<string, ArtifactContent>();

export function putArtifactContent(
  artifactId: string,
  artifact: ArtifactContent,
) {
  cache.set(artifactId, artifact);
}

export function getArtifactContent(artifactId: string): ArtifactContent | null {
  return cache.get(artifactId) ?? null;
}
