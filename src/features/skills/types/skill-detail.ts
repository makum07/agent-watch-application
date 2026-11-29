import type {
  ProjectContextFileSummary,
  SkillContextFileSummary,
  SkillDetailData,
} from '@/types/skills';

// The skill-detail endpoint strips extractedText from contextFiles/
// projectContextFiles before sending to the browser (it can be large and
// the UI never needs it).
export type ClientSkillDetailData = Omit<
  SkillDetailData,
  'contextFiles' | 'projectContextFiles'
> & {
  contextFiles: SkillContextFileSummary[];
  projectContextFiles: ProjectContextFileSummary[];
};

// Text documents return their extracted text; image attachments return a
// base64 data URL instead (see the attachments/[fileId] routes).
export type ViewedContextFile =
  | { filename: string; extractedText: string }
  | { filename: string; mimeType: string; dataUrl: string };
