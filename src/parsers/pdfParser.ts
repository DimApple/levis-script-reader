import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BlockType, ScriptDocument } from '../types/script';
import { parseFountainOrText } from './fountainParser';
import { buildScriptDocument, type RawScriptBlock } from './normalize';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RawPdfLine {
  text: string;
  minX: number;
  maxX: number;
  y: number;
  pageWidth: number;
  pageHeight: number;
  pageNumber: number;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

const SCENE_HEADING_RE =
  /^(?:\d+[A-Z]?\s+)?(?:INT\.\/EXT\.|INT\/EXT\.?|I\/E\.?|INT\.|EXT\.|EST\.)(?:\s|$|-)/i;

const TRANSITION_RE =
  /^(?:FADE IN:|FADE OUT\.?|FADE TO BLACK\.?|CUT TO BLACK\.?|THE END\.?|[A-Z0-9\s.'"-]+TO:)$/;

function isRunningHeaderOrFooter(line: RawPdfLine): boolean {
  const trimmed = line.text.trim();
  if (!trimmed) return true;

  const isNearTop = line.y > line.pageHeight * 0.89;
  const isNearBottom = line.y < line.pageHeight * 0.08;

  // Running page numbers like "12." or "12"
  if ((isNearTop || isNearBottom) && /^\d{1,4}\.?$/.test(trimmed)) {
    return true;
  }

  if (/^\(MORE\)$/i.test(trimmed) || /^(?:\()?CONTINUED(?:\))?:?$/i.test(trimmed)) {
    return true;
  }

  return false;
}

function looksLikePdfCharacterCue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 52) return false;
  if (SCENE_HEADING_RE.test(trimmed) || TRANSITION_RE.test(trimmed)) return false;

  const base = trimmed
    .replace(/\s*\^\s*$/, '')
    .replace(/\s*\([^)]+\)\s*/g, ' ')
    .replace(/\s+CONT['’]D$/i, '')
    .trim();

  if (!base || !/[A-Z]/.test(base) || /[a-z]/.test(base)) return false;
  if (base.endsWith('.') && !/\b(JR|SR|DR|MR|MRS|MS|ST)\.$/.test(base)) {
    return false;
  }
  return true;
}

function computeSingleLineLeading(lines: RawPdfLine[]): number {
  const deltas: number[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].pageNumber !== lines[i - 1].pageNumber) continue;
    const dy = lines[i - 1].y - lines[i].y;
    if (dy > 6 && dy < 22) {
      deltas.push(dy);
    }
  }
  if (deltas.length === 0) return 14;
  deltas.sort((a, b) => a - b);
  return deltas[Math.floor(deltas.length * 0.35)] || 14;
}

function hasStandardScreenplayLayout(lines: RawPdfLine[]): boolean {
  let indentedDialogueOrChar = 0;
  let leftAlignedLines = 0;

  for (const line of lines) {
    const ratio = line.minX / Math.max(1, line.pageWidth);
    if (ratio >= 0.22 && ratio <= 0.72) {
      indentedDialogueOrChar += 1;
    } else if (ratio < 0.22) {
      leftAlignedLines += 1;
    }
  }

  return indentedDialogueOrChar >= 2 && leftAlignedLines >= 1;
}

export function classifyPdfLines(
  lines: RawPdfLine[],
  title: string
): ScriptDocument {
  const cleanLines = lines.filter((line) => !isRunningHeaderOrFooter(line));

  if (cleanLines.length === 0) {
    return buildScriptDocument({
      title,
      format: 'pdf',
      rawBlocks: [],
    });
  }

  // Fallback for left-aligned / non-standard PDFs
  if (!hasStandardScreenplayLayout(cleanLines)) {
    const joined = cleanLines.map((l) => l.text).join('\n');
    const pageNumbersByLine = cleanLines.map((l) => l.pageNumber);
    return parseFountainOrText(joined, {
      title,
      format: 'pdf',
      pageNumbersByLine,
    });
  }

  const singleLeading = computeSingleLineLeading(cleanLines);
  const wrapGapThreshold = Math.min(22, Math.max(15, singleLeading * 1.45));

  const rawBlocks: RawScriptBlock[] = [];
  let activeSpeakerContext = false;
  let insideParen = false;

  let prevLine: RawPdfLine | null = null;
  let prevType: BlockType | null = null;

  for (const line of cleanLines) {
    const trimmed = line.text.trim();
    if (!trimmed) continue;

    const xRatio = line.minX / Math.max(1, line.pageWidth);
    let blockType: BlockType;

    if (SCENE_HEADING_RE.test(trimmed) && xRatio < 0.30) {
      blockType = 'scene_heading';
      activeSpeakerContext = false;
      insideParen = false;
    } else if (xRatio >= 0.62 || (xRatio >= 0.50 && TRANSITION_RE.test(trimmed))) {
      blockType = 'transition';
      activeSpeakerContext = false;
      insideParen = false;
    } else if (
      xRatio >= 0.36 &&
      xRatio <= 0.68 &&
      looksLikePdfCharacterCue(trimmed)
    ) {
      blockType = 'character';
      activeSpeakerContext = true;
      insideParen = false;
    } else if (
      activeSpeakerContext &&
      xRatio >= 0.28 &&
      xRatio <= 0.56 &&
      (trimmed.startsWith('(') || insideParen)
    ) {
      blockType = 'parenthetical';
      insideParen = !trimmed.endsWith(')');
    } else if (activeSpeakerContext && xRatio >= 0.21 && xRatio <= 0.45) {
      blockType = 'dialogue';
      insideParen = false;
    } else {
      blockType = 'action';
      activeSpeakerContext = false;
      insideParen = false;
    }

    const isSamePage = prevLine !== null && prevLine.pageNumber === line.pageNumber;
    const dy = prevLine ? prevLine.y - line.y : Infinity;
    const isTightWrap = isSamePage && dy > 0 && dy <= wrapGapThreshold;

    const canMerge =
      isTightWrap &&
      prevType === blockType &&
      rawBlocks.length > 0 &&
      (blockType === 'action' ||
        blockType === 'dialogue' ||
        blockType === 'parenthetical' ||
        blockType === 'scene_heading');

    if (canMerge) {
      const lastBlock = rawBlocks[rawBlocks.length - 1];
      lastBlock.text = `${lastBlock.text} ${trimmed}`;
    } else {
      rawBlocks.push({
        type: blockType,
        text: trimmed,
        pageNumber: line.pageNumber,
      });
    }

    prevLine = line;
    prevType = blockType;
  }

  return buildScriptDocument({
    title,
    format: 'pdf',
    rawBlocks,
  });
}

function clusterPageTextItems(
  items: PositionedTextItem[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number
): RawPdfLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const clusters: { y: number; items: PositionedTextItem[] }[] = [];

  for (const item of sorted) {
    if (!item.str.trim()) continue;
    let targetCluster = clusters.find((c) => Math.abs(c.y - item.y) <= 3.2);
    if (!targetCluster) {
      targetCluster = { y: item.y, items: [] };
      clusters.push(targetCluster);
    }
    targetCluster.items.push(item);
  }

  clusters.sort((a, b) => b.y - a.y);

  return clusters.map((cluster) => {
    const lineItems = [...cluster.items].sort((a, b) => a.x - b.x);
    let text = '';
    let lastEnd = lineItems[0].x;
    const minX = lineItems[0].x;
    let maxX = minX;

    for (let i = 0; i < lineItems.length; i += 1) {
      const item = lineItems[i];
      if (i > 0) {
        const gap = item.x - lastEnd;
        if (gap > 1.8 && !text.endsWith(' ') && !item.str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += item.str;
      const itemEnd = item.x + Math.max(0, item.width);
      lastEnd = itemEnd;
      maxX = Math.max(maxX, itemEnd);
    }

    return {
      text: text.trim(),
      minX,
      maxX,
      y: cluster.y,
      pageWidth,
      pageHeight,
      pageNumber,
    };
  });
}

export async function parsePdfFile(
  buffer: ArrayBuffer,
  title: string
): Promise<ScriptDocument> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });
  const pdf = await loadingTask.promise;
  const allLines: RawPdfLine[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const items: PositionedTextItem[] = [];
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || !rawItem.str) continue;
      const x = Number(rawItem.transform?.[4] ?? 0);
      const y = Number(rawItem.transform?.[5] ?? 0);
      const width = Number(rawItem.width ?? 0);
      items.push({ str: rawItem.str, x, y, width });
    }

    const pageLines = clusterPageTextItems(
      items,
      viewport.width,
      viewport.height,
      pageNum
    );
    allLines.push(...pageLines);
  }

  const doc = classifyPdfLines(allLines, title);
  if (doc.blocks.length === 0) {
    throw new Error(
      'No readable text found in this PDF. If it is a scanned image PDF, paste the text or use a selectable-text screenplay PDF.'
    );
  }
  return doc;
}
