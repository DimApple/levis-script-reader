import type { ScriptDocument } from '../types/script';
import { parseFdx } from './fdxParser';
import { parseFountainOrText } from './fountainParser';
import { parsePdfFile } from './pdfParser';

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Untitled Script';
}

export async function parseScriptFile(file: File): Promise<ScriptDocument> {
  const lowerName = file.name.toLowerCase();
  const baseTitle = stripFileExtension(file.name);

  if (lowerName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    return parsePdfFile(buffer, baseTitle);
  }

  if (lowerName.endsWith('.fdx')) {
    const text = await file.text();
    return parseFdx(text, { title: baseTitle });
  }

  if (lowerName.endsWith('.fountain')) {
    const text = await file.text();
    return parseFountainOrText(text, { title: baseTitle, format: 'fountain' });
  }

  if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
    const text = await file.text();
    return parseFountainOrText(text, { title: baseTitle, format: 'text' });
  }

  // Try text fallback for unknown extensions with text content
  const text = await file.text();
  if (text.trimStart().startsWith('<?xml') || text.includes('<FinalDraft')) {
    return parseFdx(text, { title: baseTitle });
  }
  return parseFountainOrText(text, { title: baseTitle, format: 'text' });
}

export function parsePastedScript(raw: string, customTitle?: string): ScriptDocument {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Please paste some script text before importing.');
  }

  if (trimmed.startsWith('<?xml') || trimmed.includes('<FinalDraft')) {
    return parseFdx(trimmed, { title: customTitle || undefined });
  }

  return parseFountainOrText(trimmed, {
    title: customTitle || undefined,
    format: 'text',
  });
}
