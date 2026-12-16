import { describe, expect, it } from 'vitest';
import { parseFdx } from '../fdxParser';
import { parseFountainOrText } from '../fountainParser';
import { parsePastedScript } from '../index';
import { parseCharacterCue } from '../normalize';
import { classifyPdfLines, type RawPdfLine } from '../pdfParser';

describe('parseCharacterCue', () => {
  it('strips modifiers and caret while normalizing character name', () => {
    expect(parseCharacterCue('LEVI (V.O.) (CONT\'D)^')).toEqual({
      character: 'LEVI',
      modifier: "(V.O.) (CONT'D)",
    });
    expect(parseCharacterCue('  maya  (o.s.) ')).toEqual({
      character: 'MAYA',
      modifier: '(o.s.)',
    });
  });
});

describe('parseFountainOrText', () => {
  it('parses title page, scenes, character modifiers, parentheticals, and transitions', () => {
    const fountain = `Title: The Late Call
Author: Levi Vance

/* Boneyard comment that should be stripped */

INT. DISPATCH ROOM - NIGHT

Rain taps against the glass.

LEVI (V.O.)
(quietly)
Tell me the east bridge is still clear.

MAYA
It is for the next five minutes.

LEVI (CONT'D)
Then don't look back.

CUT TO:

EXT. BRIDGE - CONTINUOUS

> THE END <
`;

    const doc = parseFountainOrText(fountain, { format: 'fountain' });
    expect(doc.title).toBe('The Late Call');
    expect(doc.author).toBe('Levi Vance');
    expect(doc.scenes).toHaveLength(2);
    expect(doc.scenes[0].heading).toBe('INT. DISPATCH ROOM - NIGHT');
    expect(doc.scenes[0].characters).toEqual(['LEVI', 'MAYA']);
    expect(doc.scenes[1].heading).toBe('EXT. BRIDGE - CONTINUOUS');

    expect(doc.characters[0]).toMatchObject({
      name: 'LEVI',
      lineCount: 2,
      sceneCount: 1,
    });
    expect(doc.characters[1]).toMatchObject({
      name: 'MAYA',
      lineCount: 1,
      sceneCount: 1,
    });

    const blocks = doc.blocks;
    expect(blocks.some((b) => b.text.includes('Boneyard'))).toBe(false);
    expect(blocks.find((b) => b.type === 'parenthetical')?.text).toBe('(quietly)');
    expect(blocks.find((b) => b.type === 'transition')?.text).toBe('CUT TO:');
    expect(blocks.find((b) => b.type === 'centered')?.text).toBe('THE END');
  });

  it('parses plain-text colon dialogue scripts including mixed-case speakers', () => {
    const plain = `INT. COFFEE SHOP - DAY

Levi: You're twenty minutes late.
Maya (out of breath): The downtown train got stuck between stations.
Levi: That's what you said Tuesday.
`;

    const doc = parsePastedScript(plain, 'Coffee Shop Scene');
    expect(doc.title).toBe('Coffee Shop Scene');
    expect(doc.scenes).toHaveLength(1);
    expect(doc.characters.map((c) => c.name)).toEqual(['LEVI', 'MAYA']);
    expect(doc.blocks.filter((b) => b.type === 'dialogue')).toHaveLength(3);
    expect(doc.blocks.find((b) => b.type === 'parenthetical')?.text).toBe(
      '(out of breath)'
    );
  });
});

describe('parseFdx', () => {
  it('parses Final Draft XML paragraphs and title page metadata', () => {
    const fdx = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <TitlePage>
    <Content>
      <Paragraph><Text>ROOFTOP SIDES</Text></Paragraph>
      <Paragraph><Text>Written by</Text></Paragraph>
      <Paragraph><Text>Claire Mercer</Text></Paragraph>
    </Content>
  </TitlePage>
  <Content>
    <Paragraph Type="Scene Heading">
      <Text>EXT. ROOFTOP - DUSK</Text>
    </Paragraph>
    <Paragraph Type="Action">
      <Text>Wind whips across the gravel.</Text>
    </Paragraph>
    <Paragraph Type="Character">
      <Text>CLAIRE</Text>
    </Paragraph>
    <Paragraph Type="Parenthetical">
      <Text>(smiling)</Text>
    </Paragraph>
    <Paragraph Type="Dialogue">
      <Text>You actually came up here.</Text>
    </Paragraph>
    <Paragraph Type="Character">
      <Text>LEVI (O.S.)</Text>
    </Paragraph>
    <Paragraph Type="Dialogue">
      <Text>You left the stairwell door propped open.</Text>
    </Paragraph>
    <Paragraph Type="Transition">
      <Text>SMASH CUT TO:</Text>
    </Paragraph>
  </Content>
</FinalDraft>`;

    const doc = parseFdx(fdx);
    expect(doc.title).toBe('ROOFTOP SIDES');
    expect(doc.author).toBe('Claire Mercer');
    expect(doc.format).toBe('fdx');
    expect(doc.scenes).toHaveLength(1);
    expect(doc.characters.map((c) => c.name)).toEqual(['CLAIRE', 'LEVI']);
    expect(doc.blocks.map((b) => b.type)).toEqual([
      'scene_heading',
      'action',
      'character',
      'parenthetical',
      'dialogue',
      'character',
      'dialogue',
      'transition',
    ]);
  });

  it('throws a clear error on malformed XML', () => {
    expect(() => parseFdx('<FinalDraft><Content><Broken')).toThrow(
      /malformed|valid Final Draft/i
    );
  });
});

describe('classifyPdfLines', () => {
  it('classifies standard screenplay PDF coordinates and strips page headers', () => {
    const w = 612;
    const h = 792;
    const lines: RawPdfLine[] = [
      { text: '2.', minX: 520, maxX: 536, y: 740, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'INT. STUDIO - NIGHT', minX: 108, maxX: 250, y: 690, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'A single desk lamp flickers over stacks', minX: 108, maxX: 420, y: 662, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'of marked-up audition pages.', minX: 108, maxX: 300, y: 648, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'LEVI', minX: 266, maxX: 295, y: 620, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: '(checking the clock)', minX: 220, maxX: 350, y: 606, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'One more pass from the top,', minX: 180, maxX: 380, y: 592, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'before we call it a night.', minX: 180, maxX: 365, y: 578, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: '(MORE)', minX: 266, maxX: 310, y: 60, pageWidth: w, pageHeight: h, pageNumber: 2 },
      { text: 'FADE OUT.', minX: 430, maxX: 504, y: 540, pageWidth: w, pageHeight: h, pageNumber: 2 },
    ];

    const doc = classifyPdfLines(lines, 'Studio Test');
    expect(doc.format).toBe('pdf');
    expect(doc.blocks.some((b) => b.text === '2.' || b.text === '(MORE)')).toBe(false);
    expect(doc.blocks.map((b) => b.type)).toEqual([
      'scene_heading',
      'action',
      'character',
      'parenthetical',
      'dialogue',
      'transition',
    ]);
    expect(doc.blocks[1].text).toBe(
      'A single desk lamp flickers over stacks of marked-up audition pages.'
    );
    expect(doc.blocks[4].text).toBe(
      'One more pass from the top, before we call it a night.'
    );
    expect(doc.blocks[4].pageNumber).toBe(2);
    expect(doc.characters[0]).toMatchObject({ name: 'LEVI', lineCount: 1 });
  });

  it('falls back to Fountain/text parsing for left-aligned PDF lines', () => {
    const w = 612;
    const h = 792;
    const lines: RawPdfLine[] = [
      { text: 'EXT. ALLEY - NIGHT', minX: 72, maxX: 220, y: 700, pageWidth: w, pageHeight: h, pageNumber: 1 },
      { text: 'LEVI: Did you hear that?', minX: 72, maxX: 260, y: 672, pageWidth: w, pageHeight: h, pageNumber: 1 },
      { text: 'MAYA: Keep walking.', minX: 72, maxX: 230, y: 654, pageWidth: w, pageHeight: h, pageNumber: 1 },
    ];

    const doc = classifyPdfLines(lines, 'Flat PDF');
    expect(doc.scenes).toHaveLength(1);
    expect(doc.characters.map((c) => c.name)).toEqual(['LEVI', 'MAYA']);
    expect(doc.blocks.filter((b) => b.type === 'dialogue')).toHaveLength(2);
  });
});
