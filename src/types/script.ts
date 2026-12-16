export type ScriptFormat = 'pdf' | 'fdx' | 'fountain' | 'text';

export type BlockType =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'transition'
  | 'centered';

export interface ScriptBlock {
  id: string;
  index: number;
  type: BlockType;
  text: string;
  character?: string;
  modifier?: string;
  sceneId: string;
  pageNumber: number;
}

export interface Scene {
  id: string;
  number: number;
  heading: string;
  startBlockIndex: number;
  endBlockIndex: number;
  pageNumber: number;
  characters: string[];
}

export interface CharacterStats {
  name: string;
  lineCount: number;
  wordCount: number;
  sceneCount: number;
}

export interface ScriptDocument {
  id: string;
  title: string;
  author?: string;
  format: ScriptFormat;
  importedAt: number;
  isSample?: boolean;
  pageCount: number;
  blocks: ScriptBlock[];
  scenes: Scene[];
  characters: CharacterStats[];
}

export type HideMode = 'off' | 'blur' | 'first_words' | 'blank';

export type TtsEngine = 'browser' | 'kokoro';

export type TtsEnginePreference = 'auto' | TtsEngine;

export interface CharacterVoiceConfig {
  voiceURI: string;
  pitch: number;
  rate: number;
  kokoroVoiceId?: string;
}

export interface RehearsalPrefs {
  pauseForMyLines: boolean;
  readActionLines: boolean;
  readParentheticals: boolean;
  readSceneHeadings: boolean;
  globalRate: number;
  autoAdvanceDelaySec: number;
}

export interface ScriptBookmark {
  id: string;
  blockId: string;
  blockIndex: number;
  sceneHeading: string;
  excerpt: string;
  createdAt: number;
}

export interface ScriptNote {
  id: string;
  blockId: string;
  blockIndex: number;
  text: string;
  updatedAt: number;
}

export interface ScriptWorkspaceState {
  scriptId: string;
  selectedCharacter: string | null;
  hideMode: HideMode;
  voiceConfigs: Record<string, CharacterVoiceConfig>;
  prefs: RehearsalPrefs;
  bookmarks: ScriptBookmark[];
  notes: ScriptNote[];
  lastBlockIndex?: number;
}
