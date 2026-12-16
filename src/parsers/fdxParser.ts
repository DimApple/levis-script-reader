import type { BlockType, ScriptDocument } from '../types/script';
import { buildScriptDocument, type RawScriptBlock } from './normalize';

export interface ParseFdxOptions {
  id?: string;
  title?: string;
  author?: string;
}

function mapFdxParagraphType(fdxType: string | null): BlockType {
  const normalized = (fdxType ?? 'Action').trim().toLowerCase();
  switch (normalized) {
    case 'scene heading':
      return 'scene_heading';
    case 'character':
      return 'character';
    case 'parenthetical':
      return 'parenthetical';
    case 'dialogue':
      return 'dialogue';
    case 'transition':
      return 'transition';
    case 'action':
    case 'general':
    case 'shot':
    default:
      return 'action';
  }
}

function getParagraphText(paragraph: Element): string {
  const textNodes = Array.from(paragraph.children).filter(
    (child) => child.tagName === 'Text'
  );
  if (textNodes.length > 0) {
    return textNodes
      .map((node) => node.textContent ?? '')
      .join('')
      .trim();
  }
  return (paragraph.textContent ?? '').trim();
}

function extractFdxTitlePage(root: Element): { title?: string; author?: string } {
  const titlePage = Array.from(root.children).find(
    (child) => child.tagName === 'TitlePage'
  );
  if (!titlePage) return {};

  const content = Array.from(titlePage.children).find(
    (child) => child.tagName === 'Content'
  );
  if (!content) return {};

  const lines = Array.from(content.children)
    .filter((child) => child.tagName === 'Paragraph')
    .map((p) => getParagraphText(p))
    .filter(Boolean);

  let title: string | undefined;
  let author: string | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^(written\s+by|by)$/i.test(line)) {
      if (i + 1 < lines.length) {
        author = lines[i + 1];
      }
      continue;
    }
    if (!title && !/^(copyright|draft|contact)/i.test(line)) {
      title = line;
    }
  }

  return { title, author };
}

export function parseFdx(
  xmlText: string,
  options: ParseFdxOptions = {}
): ScriptDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const parserErrors = doc.getElementsByTagName('parsererror');
  if (parserErrors.length > 0) {
    throw new Error(
      'Unable to parse Final Draft (.fdx) file: the XML appears malformed.'
    );
  }

  const root = doc.documentElement;
  if (!root || root.tagName !== 'FinalDraft') {
    throw new Error(
      'This file does not appear to be a valid Final Draft (.fdx) document.'
    );
  }

  const titleMeta = extractFdxTitlePage(root);
  const contentEl = Array.from(root.children).find(
    (child) => child.tagName === 'Content'
  );

  if (!contentEl) {
    throw new Error('This Final Draft (.fdx) document has no <Content> section.');
  }

  const paragraphs = Array.from(contentEl.children).filter(
    (child) => child.tagName === 'Paragraph'
  );

  const rawBlocks: RawScriptBlock[] = [];
  for (const paragraph of paragraphs) {
    const text = getParagraphText(paragraph);
    if (!text) continue;
    const typeAttr = paragraph.getAttribute('Type');
    rawBlocks.push({
      type: mapFdxParagraphType(typeAttr),
      text,
    });
  }

  return buildScriptDocument({
    id: options.id,
    title: options.title || titleMeta.title || 'Untitled Final Draft Script',
    author: options.author || titleMeta.author,
    format: 'fdx',
    rawBlocks,
  });
}
