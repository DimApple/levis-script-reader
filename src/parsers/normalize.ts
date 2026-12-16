import type {
  BlockType,
  CharacterStats,
  Scene,
  ScriptBlock,
  ScriptDocument,
  ScriptFormat,
} from '../types/script';

export interface RawScriptBlock {
  type: BlockType;
  text: string;
  character?: string;
  modifier?: string;
  pageNumber?: number;
}

export interface BuildScriptParams {
  id?: string;
  title: string;
  author?: string;
  format: ScriptFormat;
  rawBlocks: RawScriptBlock[];
  isSample?: boolean;
  importedAt?: number;
}

export function createScriptId(prefix = 'script'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function cleanInlineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function parseCharacterCue(raw: string): {
  character: string;
  modifier?: string;
} {
  let working = raw.trim().replace(/\s*\^\s*$/, '').trim();
  const modifiers: string[] = [];

  // Extract trailing parenthetical modifiers like (V.O.), (O.S.), (CONT'D)
  const trailingParenRegex = /\s*(\([^)]+\))\s*$/;
  let match = trailingParenRegex.exec(working);
  while (match) {
    modifiers.unshift(match[1].replace(/\s+/g, ' ').trim());
    working = working.slice(0, match.index).trim();
    match = trailingParenRegex.exec(working);
  }

  // Handle common non-parenthesized CONT'D suffix if present
  const contdMatch = /\s+(CONT['’]D)$/i.exec(working);
  if (contdMatch) {
    modifiers.unshift(`(${contdMatch[1].toUpperCase()})`);
    working = working.slice(0, contdMatch.index).trim();
  }

  const normalizedName = working.replace(/\s+/g, ' ').trim().toUpperCase();
  const modifier = modifiers.length > 0 ? modifiers.join(' ') : undefined;

  return {
    character: normalizedName || raw.trim().toUpperCase(),
    modifier,
  };
}

function estimateBlockLineHeight(type: BlockType, text: string): number {
  const wrapWidth =
    type === 'dialogue'
      ? 35
      : type === 'parenthetical'
        ? 25
        : type === 'character'
          ? 38
          : 58;
  const lines = Math.max(1, Math.ceil(text.length / wrapWidth));
  const spacingBefore =
    type === 'scene_heading'
      ? 2
      : type === 'action' || type === 'character' || type === 'transition'
        ? 1
        : 0;
  return lines + spacingBefore;
}

export function buildScriptDocument(params: BuildScriptParams): ScriptDocument {
  const {
    id = createScriptId(),
    title,
    author,
    format,
    rawBlocks,
    isSample = false,
    importedAt = Date.now(),
  } = params;

  const blocks: ScriptBlock[] = [];
  const scenes: Scene[] = [];
  const sceneCharSets = new Map<string, Set<string>>();
  const charLineCounts = new Map<string, number>();
  const charWordCounts = new Map<string, number>();
  const charSceneIds = new Map<string, Set<string>>();

  let currentScene: Scene | null = null;
  let currentCharacter: string | undefined;
  let estimatedLines = 0;

  const ensureScene = (heading: string, startIndex: number, pageNumber: number): Scene => {
    if (currentScene) {
      currentScene.endBlockIndex = Math.max(currentScene.startBlockIndex, startIndex - 1);
    }
    const nextNumber = scenes.length + 1;
    const sceneId = `scene-${nextNumber}`;
    const scene: Scene = {
      id: sceneId,
      number: nextNumber,
      heading: heading.trim() || `SCENE ${nextNumber}`,
      startBlockIndex: startIndex,
      endBlockIndex: startIndex,
      pageNumber,
      characters: [],
    };
    scenes.push(scene);
    sceneCharSets.set(sceneId, new Set<string>());
    currentScene = scene;
    return scene;
  };

  for (const raw of rawBlocks) {
    const trimmed =
      raw.type === 'centered' ? raw.text.trim() : cleanInlineText(raw.text);
    if (!trimmed) continue;

    const index = blocks.length;
    estimatedLines += estimateBlockLineHeight(raw.type, trimmed);
    const pageNumber =
      typeof raw.pageNumber === 'number' && raw.pageNumber >= 1
        ? raw.pageNumber
        : Math.max(1, Math.ceil(estimatedLines / 52));

    if (raw.type === 'scene_heading') {
      currentCharacter = undefined;
      const heading = trimmed.toUpperCase();
      const scene = ensureScene(heading, index, pageNumber);
      blocks.push({
        id: `b-${index}`,
        index,
        type: 'scene_heading',
        text: heading,
        sceneId: scene.id,
        pageNumber,
      });
      scene.endBlockIndex = index;
      continue;
    }

    if (!currentScene) {
      ensureScene('OPENING', index, pageNumber);
    }
    const activeScene = currentScene!;
    activeScene.endBlockIndex = index;

    if (raw.type === 'character') {
      const parsed = raw.character
        ? {
            character: raw.character.trim().toUpperCase(),
            modifier: raw.modifier,
          }
        : parseCharacterCue(trimmed);
      currentCharacter = parsed.character;
      blocks.push({
        id: `b-${index}`,
        index,
        type: 'character',
        text: parsed.character,
        character: parsed.character,
        modifier: parsed.modifier,
        sceneId: activeScene.id,
        pageNumber,
      });
      continue;
    }

    if (raw.type === 'parenthetical') {
      const owner = raw.character?.trim().toUpperCase() || currentCharacter;
      const parenText =
        trimmed.startsWith('(') && trimmed.endsWith(')')
          ? trimmed
          : `(${trimmed.replace(/^\(|\)$/g, '')})`;
      blocks.push({
        id: `b-${index}`,
        index,
        type: 'parenthetical',
        text: parenText,
        character: owner,
        sceneId: activeScene.id,
        pageNumber,
      });
      continue;
    }

    if (raw.type === 'dialogue') {
      const owner = raw.character?.trim().toUpperCase() || currentCharacter;
      blocks.push({
        id: `b-${index}`,
        index,
        type: 'dialogue',
        text: trimmed,
        character: owner,
        sceneId: activeScene.id,
        pageNumber,
      });

      if (owner) {
        sceneCharSets.get(activeScene.id)?.add(owner);
        charLineCounts.set(owner, (charLineCounts.get(owner) ?? 0) + 1);
        const words = trimmed.split(/\s+/).filter(Boolean).length;
        charWordCounts.set(owner, (charWordCounts.get(owner) ?? 0) + words);
        if (!charSceneIds.has(owner)) {
          charSceneIds.set(owner, new Set<string>());
        }
        charSceneIds.get(owner)!.add(activeScene.id);
      }
      continue;
    }

    currentCharacter = undefined;
    blocks.push({
      id: `b-${index}`,
      index,
      type: raw.type,
      text: raw.type === 'transition' ? trimmed.toUpperCase() : trimmed,
      sceneId: activeScene.id,
      pageNumber,
    });
  }

  for (const scene of scenes) {
    scene.characters = Array.from(sceneCharSets.get(scene.id) ?? []);
  }

  const characters: CharacterStats[] = Array.from(charLineCounts.entries())
    .map(([name, lineCount]) => ({
      name,
      lineCount,
      wordCount: charWordCounts.get(name) ?? 0,
      sceneCount: charSceneIds.get(name)?.size ?? 0,
    }))
    .sort((a, b) => b.lineCount - a.lineCount || a.name.localeCompare(b.name));

  const pageCount =
    blocks.length > 0
      ? blocks.reduce((max, block) => Math.max(max, block.pageNumber), 1)
      : 1;

  return {
    id,
    title: title.trim() || 'Untitled Script',
    author: author?.trim() || undefined,
    format,
    importedAt,
    isSample,
    pageCount,
    blocks,
    scenes,
    characters,
  };
}
