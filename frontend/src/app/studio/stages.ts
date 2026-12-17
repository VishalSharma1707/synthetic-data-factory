/** The five stages of a dataset. Each has its own colour (in styles.css), icon and object. */
export const STAGES = ['register', 'generate', 'utility', 'privacy', 'publish'] as const;
export type Stage = (typeof STAGES)[number];
/** What the studio can draw: one object per stage, and the longer line for a running job. */
export type Subject = Stage | 'assemble';

export const ACCENTS: Record<Stage, string> = {
  register: '#0b55d9',
  generate: '#6d2fd6',
  utility: '#0a7480',
  privacy: '#a3218e',
  publish: '#1d3170',
};
