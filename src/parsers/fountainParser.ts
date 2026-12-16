import type { ScriptDocument, ScriptFormat } from '../types/script';
import {
  buildScriptDocument,
  parseCharacterCue,
  type RawScriptBlock,
} from './normalize';

export interface ParseFountainOptions {
  id?: string;
  title?: string;
  author?: string;
  format?: ScriptFormat;
  isSample?: boolean;
  pageNumbersByLine?: number[];
}

const SCENE_HEADING_RE =
  /^(?:INT\.\/EXT\.|INT\/EXT\.?|I\/E\.?|INT\.|EXT\.|EST\.)(?:\s|$|-)/i;

const TRANSITION_RE =
  /^(?:FADE IN:|FADE OUT\.?|FADE TO BLACK\.?|CUT TO BLACK\.?|THE END\.?|[A-Z0-9\s.'"-]+TO:)$/;

const TITLE_PAGE_KEY_RE =
  /^(Title|Credit|Author|Authors|Source|Draft date|Contact|Copyright|Notes|Revision)\s*:\s*(.*)$/i;

const COLON_LINE_RE =
  /^([A-Za-z][A-Za-z0-9 .'-]{0,30}?)(?:\s*(\([^)]+\)))?\s*:\s+(.+)$/;

const NON_SPEAKER_COLON_PREFIXES = new Set([
  'NOTE',
  'NOTES',
  'TIME',
  'PLACE',
  'SETTING',
  'SCENE',
  'ACT',
  'TITLE',
  'AUTHOR',
  'CREDIT',
  'DATE',
  'SFX',
  'VFX',
  'MONTAGE',
  'SUPER',
  'CHYRON',
  'TITLE CARD',
  'INTERCUT',
  'FADE IN',
  'FADE OUT',
]);

function stripBoneyardComments(raw: string): string {
  return raw.replace(/\/\*[\s\S]*?\*\//g, '');
}

function isSceneHeading(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('.') && !trimmed.startsWith('..') && trimmed.length > 1) {
    return true;
  }
  return SCENE_HEADING_RE.test(trimmed);
}

function stripForcedSceneDot(line: string): string {
  const trimmed = line.trim();
  if (trimmed.startsWith('.') && !trimmed.startsWith('..')) {
    return trimmed.slice(1).trim();
  }
  return trimmed;
}

function isTransition(line: string, prevBlank: boolean, nextBlank: boolean): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('>') && !trimmed.endsWith('<')) {
    return true;
  }
  return prevBlank && nextBlank && TRANSITION_RE.test(trimmed);
}

function isCharacterCue(line: string, nextLine: string | undefined): boolean {
  const trimmed = line.trim();
  if (!trimmed || !nextLine || !nextLine.trim()) return false;

  if (trimmed.startsWith('@') && trimmed.length > 1) {
    return true;
  }

  if (trimmed.length > 52) return false;
  if (isSceneHeading(trimmed)) return false;
  if (TRANSITION_RE.test(trimmed)) return false;

  // Remove parenthetical suffixes and trailing ^ before checking uppercase
  const withoutTrailingCaret = trimmed.replace(/\s*\^\s*$/, '').trim();
  const baseName = withoutTrailingCaret
    .replace(/\s*\([^)]+\)\s*/g, ' ')
    .replace(/\s+CONT['’]D$/i, '')
    .trim();

  if (!baseName) return false;
  if (!/[A-Z]/.test(baseName)) return false;
  // Must not contain lowercase letters in the base name
  if (/[a-z]/.test(baseName)) return false;
  // Avoid prose sentences ending with period unless standard initials/suffix
  if (
    baseName.endsWith('.') &&
    !/\b(JR|SR|DR|MR|MRS|MS|ST)\.$/.test(baseName)
  ) {
    return false;
  }

  return true;
}

function isLikelyColonSpeaker(prefix: string, allowMixedCase: boolean): boolean {
  const clean = prefix.trim();
  const upper = clean.toUpperCase();
  if (NON_SPEAKER_COLON_PREFIXES.has(upper)) return false;
  if (upper.endsWith(' TO')) return false;
  if (/^(INT|EXT|EST|I\/E)\b/i.test(clean)) return false;
  if (clean.split(/\s+/).length > 4) return false;
  if (allowMixedCase) {
    return /^[A-Za-z][A-Za-z0-9 .'-]+$/.test(clean);
  }
  // When not clearly a colon-script, only treat ALL CAPS speakers as colon dialogue
  return !/[a-z]/.test(clean) && /[A-Z]/.test(clean);
}

function detectColonScriptMode(lines: string[]): boolean {
  let colonMatches = 0;
  let fountainCueMatches = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    const colonMatch = COLON_LINE_RE.exec(trimmed);
    if (colonMatch && isLikelyColonSpeaker(colonMatch[1], true)) {
      colonMatches += 1;
    }

    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextLine = lines[i + 1];
    if (prevBlank && isCharacterCue(trimmed, nextLine)) {
      fountainCueMatches += 1;
    }
  }

  return colonMatches >= 2 && colonMatches > fountainCueMatches;
}

function extractTitlePage(lines: string[]): {
  title?: string;
  author?: string;
  bodyStartIndex: number;
} {
  let title: string | undefined;
  let author: string | undefined;
  let currentKey: string | null = null;
  let hasTitlePageField = false;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      if (hasTitlePageField) {
        return { title, author, bodyStartIndex: i + 1 };
      }
      return { bodyStartIndex: 0 };
    }

    const keyMatch = TITLE_PAGE_KEY_RE.exec(trimmed);
    if (keyMatch) {
      hasTitlePageField = true;
      currentKey = keyMatch[1].toLowerCase();
      const value = keyMatch[2].trim();
      if (currentKey === 'title' && value) {
        title = value;
      } else if ((currentKey === 'author' || currentKey === 'authors') && value) {
        author = value;
      }
      i += 1;
      continue;
    }

    if (hasTitlePageField && /^\s{2,}/.test(line) && currentKey) {
      if (currentKey === 'title') {
        title = title ? `${title} ${trimmed}` : trimmed;
      } else if (currentKey === 'author' || currentKey === 'authors') {
        author = author ? `${author}, ${trimmed}` : trimmed;
      }
      i += 1;
      continue;
    }

    return { bodyStartIndex: 0 };
  }

  return {
    title: hasTitlePageField ? title : undefined,
    author: hasTitlePageField ? author : undefined,
    bodyStartIndex: hasTitlePageField ? lines.length : 0,
  };
}

export function parseFountainOrText(
  rawText: string,
  options: ParseFountainOptions = {}
): ScriptDocument {
  const normalized = stripBoneyardComments(rawText.replace(/\r\n?/g, '\n'));
  const allLines = normalized.split('\n');
  const titlePage = extractTitlePage(allLines);
  const bodyLines = allLines.slice(titlePage.bodyStartIndex);
  const linePages = options.pageNumbersByLine?.slice(titlePage.bodyStartIndex);

  const allowMixedCaseColon = detectColonScriptMode(bodyLines);
  const rawBlocks: RawScriptBlock[] = [];

  let i = 0;
  let pendingAction: string[] = [];
  let pendingActionPage: number | undefined;

  const flushAction = () => {
    if (pendingAction.length === 0) return;
    rawBlocks.push({
      type: 'action',
      text: pendingAction.join(' '),
      pageNumber: pendingActionPage,
    });
    pendingAction = [];
    pendingActionPage = undefined;
  };

  while (i < bodyLines.length) {
    const rawLine = bodyLines[i];
    const trimmed = rawLine.trim();
    const pageNumber = linePages?.[i];

    // Blank line ends any pending action paragraph
    if (!trimmed) {
      flushAction();
      i += 1;
      continue;
    }

    // Ignore Fountain synopsis (=) and section (#) and page breaks (===)
    if (trimmed.startsWith('===') || trimmed.startsWith('=') || /^#+\s/.test(trimmed)) {
      flushAction();
      i += 1;
      continue;
    }

    // Centered text: > text <
    const centeredMatch = /^>\s*(.+?)\s*<$/.exec(trimmed);
    if (centeredMatch) {
      flushAction();
      rawBlocks.push({
        type: 'centered',
        text: centeredMatch[1],
        pageNumber,
      });
      i += 1;
      continue;
    }

    // Scene heading
    if (isSceneHeading(trimmed)) {
      flushAction();
      rawBlocks.push({
        type: 'scene_heading',
        text: stripForcedSceneDot(trimmed),
        pageNumber,
      });
      i += 1;
      continue;
    }

    const prevBlank = i === 0 || bodyLines[i - 1].trim() === '';
    const nextBlank = i === bodyLines.length - 1 || bodyLines[i + 1].trim() === '';

    // Transition
    if (isTransition(trimmed, prevBlank, nextBlank)) {
      flushAction();
      rawBlocks.push({
        type: 'transition',
        text: trimmed.startsWith('>') ? trimmed.slice(1).trim() : trimmed,
        pageNumber,
      });
      i += 1;
      continue;
    }

    // Fountain character cue + dialogue/parenthetical block
    if (prevBlank && isCharacterCue(trimmed, bodyLines[i + 1])) {
      flushAction();
      const rawCue = trimmed.startsWith('@') ? trimmed.slice(1).trim() : trimmed;
      const parsedCue = parseCharacterCue(rawCue);
      rawBlocks.push({
        type: 'character',
        text: parsedCue.character,
        character: parsedCue.character,
        modifier: parsedCue.modifier,
        pageNumber,
      });

      i += 1;
      let dialogueBuffer: string[] = [];
      let dialoguePage: number | undefined;

      const flushDialogue = () => {
        if (dialogueBuffer.length === 0) return;
        rawBlocks.push({
          type: 'dialogue',
          text: dialogueBuffer.join(' '),
          character: parsedCue.character,
          pageNumber: dialoguePage,
        });
        dialogueBuffer = [];
        dialoguePage = undefined;
      };

      while (i < bodyLines.length) {
        const dRaw = bodyLines[i];
        const dTrimmed = dRaw.trim();
        const dPage = linePages?.[i];

        // Fountain allows a line of two spaces to continue dialogue, otherwise blank ends block
        if (!dTrimmed) {
          if (dRaw === '  ') {
            flushDialogue();
            i += 1;
            continue;
          }
          break;
        }

        if (/^\([^)]+\)$/.test(dTrimmed)) {
          flushDialogue();
          rawBlocks.push({
            type: 'parenthetical',
            text: dTrimmed,
            character: parsedCue.character,
            pageNumber: dPage,
          });
        } else {
          if (dialogueBuffer.length === 0) {
            dialoguePage = dPage;
          }
          dialogueBuffer.push(dTrimmed);
        }
        i += 1;
      }

      flushDialogue();
      continue;
    }

    // Plain-text colon dialogue (e.g. "LEVI: Hello" or "Maya (softly): Wait.")
    const colonMatch = COLON_LINE_RE.exec(trimmed);
    if (colonMatch && isLikelyColonSpeaker(colonMatch[1], allowMixedCaseColon)) {
      flushAction();
      const parsedCue = parseCharacterCue(colonMatch[1]);
      rawBlocks.push({
        type: 'character',
        text: parsedCue.character,
        character: parsedCue.character,
        modifier: parsedCue.modifier,
        pageNumber,
      });
      if (colonMatch[2]) {
        rawBlocks.push({
          type: 'parenthetical',
          text: colonMatch[2].trim(),
          character: parsedCue.character,
          pageNumber,
        });
      }
      rawBlocks.push({
        type: 'dialogue',
        text: colonMatch[3].trim(),
        character: parsedCue.character,
        pageNumber,
      });
      i += 1;
      continue;
    }

    // Default: Action line (strip optional Fountain forced '!' prefix)
    const cleanAction = trimmed.startsWith('!') ? trimmed.slice(1).trim() : trimmed;
    if (pendingAction.length === 0) {
      pendingActionPage = pageNumber;
    }
    pendingAction.push(cleanAction);
    i += 1;
  }

  flushAction();

  return buildScriptDocument({
    id: options.id,
    title: options.title || titlePage.title || 'Untitled Script',
    author: options.author || titlePage.author,
    format: options.format ?? 'fountain',
    rawBlocks,
    isSample: options.isSample,
  });
}
