import type { jsPDF as JsPdfDoc } from 'jspdf';
import type { ParsedScriptureRef } from './scriptureParser';

export interface StudyNotePdfInput {
  title: string;
  commentary: string;
  passages: ParsedScriptureRef[];
  /** Date shown in the header. Defaults to today. */
  date?: Date | null;
}

const PAGE_W = 612; // US Letter, points
const PAGE_H = 792;
const MARGIN_X = 58;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 60;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const BOTTOM = PAGE_H - MARGIN_BOTTOM;

const NAVY: [number, number, number] = [11, 20, 40];
const GOLD: [number, number, number] = [184, 144, 47];
const GOLD_DEEP: [number, number, number] = [138, 103, 22];
const INK: [number, number, number] = [28, 32, 44];
const MUTED: [number, number, number] = [95, 100, 117];
const HAIRLINE: [number, number, number] = [214, 200, 160];
const CARD_LINE: [number, number, number] = [222, 210, 178];
const CARD_BG: [number, number, number] = [253, 251, 245];
const LABEL_BG: [number, number, number] = [247, 239, 216];

/** Old Flutter app filename style: "The Abomination of Desolation" -> "the_abomination_of_desolation.pdf". */
export function studyNotePdfFilename(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_\-]+|[_\-]+$/g, '')
    .toLowerCase()
    .slice(0, 80)
    .replace(/_+$/g, '');
  return slug ? `${slug}.pdf` : 'bible_study_notes.pdf';
}

/** Map characters outside the standard PDF font encoding to safe equivalents. */
function pdfSafe(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u2010\u2011\u2012\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[\u2039\u203a\u00b6\[\]]/g, '')
    .replace(/[^\x20-\x7e\u00a1-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\n]/g, '');
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

interface Run {
  text: string;
  bold?: boolean;
  color?: [number, number, number];
  size?: number;
  rise?: number;
}

interface Line {
  runs: Run[];
  indent: number;
}

class Layout {
  doc: JsPdfDoc;
  y = MARGIN_TOP;
  title: string;

  constructor(doc: JsPdfDoc, title: string) {
    this.doc = doc;
    this.title = title;
  }

  newPage() {
    this.doc.addPage();
    this.y = MARGIN_TOP + 18;
  }

  ensure(height: number) {
    if (this.y + height > BOTTOM) this.newPage();
  }

  setFont(style: 'normal' | 'bold' | 'italic', size: number, color: [number, number, number]) {
    this.doc.setFont('times', style);
    this.doc.setFontSize(size);
    this.doc.setTextColor(color[0], color[1], color[2]);
  }

  width(text: string, style: 'normal' | 'bold' | 'italic', size: number): number {
    this.doc.setFont('times', style);
    this.doc.setFontSize(size);
    return this.doc.getTextWidth(text);
  }
}

/** Wrap mixed-style runs into lines. `firstIndent`/`restIndent` are left offsets. */
function wrapRuns(layout: Layout, runs: Run[], width: number, firstIndent: number, restIndent: number, baseSize: number): Line[] {
  type Token = { text: string; run: Run; space: boolean };
  const tokens: Token[] = [];
  for (const run of runs) {
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (part.includes('\n')) {
        const segs = part.split('\n');
        segs.forEach((seg, i) => {
          if (i > 0) tokens.push({ text: '\n', run, space: true });
          if (seg) tokens.push({ text: seg, run, space: /^\s+$/.test(seg) });
        });
      } else {
        tokens.push({ text: part, run, space: /^\s+$/.test(part) });
      }
    }
  }

  const lines: Line[] = [];
  let current: Line = { runs: [], indent: firstIndent };
  let used = 0;
  const avail = () => width - current.indent;

  const pushLine = () => {
    // trim trailing spaces
    while (current.runs.length && /^\s+$/.test(current.runs[current.runs.length - 1].text)) current.runs.pop();
    lines.push(current);
    current = { runs: [], indent: restIndent };
    used = 0;
  };

  const append = (text: string, run: Run) => {
    const last = current.runs[current.runs.length - 1];
    if (last && last.bold === run.bold && last.color === run.color && last.size === run.size && last.rise === run.rise) {
      last.text += text;
    } else {
      current.runs.push({ ...run, text });
    }
  };

  for (const token of tokens) {
    if (token.text === '\n') {
      pushLine();
      continue;
    }
    const size = token.run.size ?? baseSize;
    const style = token.run.bold ? 'bold' : 'normal';
    if (token.space) {
      if (current.runs.length === 0) continue;
      const w = layout.width(' ', style, size);
      append(' ', token.run);
      used += w;
      continue;
    }
    let word = token.text;
    let w = layout.width(word, style, size);
    if (current.runs.length > 0 && used + w > avail() + 0.5) {
      pushLine();
    }
    // Break extremely long words that cannot fit on one line.
    while (w > avail() && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && layout.width(word.slice(0, cut), style, size) > avail()) cut--;
      append(word.slice(0, cut), token.run);
      pushLine();
      word = word.slice(cut);
      w = layout.width(word, style, size);
    }
    append(word, token.run);
    used += w;
  }
  if (current.runs.length > 0 || lines.length === 0) pushLine();
  return lines.filter((line, i, arr) => line.runs.length > 0 || i < arr.length - 1);
}

function drawLine(layout: Layout, line: Line, x: number, baseline: number, baseSize: number) {
  let cx = x + line.indent;
  for (const run of line.runs) {
    const size = run.size ?? baseSize;
    layout.setFont(run.bold ? 'bold' : 'normal', size, run.color ?? INK);
    layout.doc.text(run.text, cx, baseline - (run.rise ?? 0));
    cx += layout.doc.getTextWidth(run.text);
  }
}

function drawLines(layout: Layout, lines: Line[], x: number, baseSize: number, lineHeight: number, keepTogether = false) {
  if (keepTogether && lines.length * lineHeight <= BOTTOM - (MARGIN_TOP + 18)) {
    layout.ensure(lines.length * lineHeight);
  }
  for (const line of lines) {
    layout.ensure(lineHeight);
    drawLine(layout, line, x, layout.y + baseSize * 0.82, baseSize);
    layout.y += lineHeight;
  }
}

function sectionHeading(layout: Layout, label: string, note?: string, keepWith = 44) {
  const headingH = 26;
  layout.ensure(headingH + keepWith); // keep heading with the content that follows it
  layout.y += 6;
  layout.setFont('bold', 11.5, NAVY);
  layout.doc.setCharSpace(0.9);
  layout.doc.text(label.toUpperCase(), MARGIN_X, layout.y + 11);
  layout.doc.setCharSpace(0);
  if (note) {
    layout.setFont('italic', 9.5, MUTED);
    layout.doc.text(note, PAGE_W - MARGIN_X, layout.y + 11, { align: 'right' });
  }
  layout.doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  layout.doc.setLineWidth(1);
  layout.doc.line(MARGIN_X, layout.y + 18, MARGIN_X + 34, layout.y + 18);
  layout.doc.setDrawColor(HAIRLINE[0], HAIRLINE[1], HAIRLINE[2]);
  layout.doc.setLineWidth(0.5);
  layout.doc.line(MARGIN_X + 38, layout.y + 18, PAGE_W - MARGIN_X, layout.y + 18);
  layout.y += headingH + 6;
}

function drawHeader(layout: Layout, title: string, date: Date, passageCount: number, verseCount: number) {
  const doc = layout.doc;
  layout.setFont('bold', 9, GOLD_DEEP);
  doc.setCharSpace(1.6);
  doc.text('BIBLE STUDY LESSON', MARGIN_X, layout.y + 8);
  doc.setCharSpace(0);
  layout.setFont('normal', 10, MUTED);
  doc.text(formatDate(date), PAGE_W - MARGIN_X, layout.y + 8, { align: 'right' });
  layout.y += 20;

  const titleSize = title.length > 70 ? 21 : 25;
  const titleLines = wrapRuns(layout, [{ text: title, bold: true, color: NAVY }], CONTENT_W, 0, 0, titleSize);
  const titleLH = titleSize * 1.18;
  for (const line of titleLines) {
    drawLine(layout, line, MARGIN_X, layout.y + titleSize * 0.8, titleSize);
    layout.y += titleLH;
  }
  layout.y += 4;

  const meta = [
    'Bible Study Notes \u2022 KJV',
    passageCount > 0 ? `${passageCount} scripture passage${passageCount === 1 ? '' : 's'}` : '',
    verseCount > 0 ? `${verseCount} verse${verseCount === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join('   \u2022   ');
  layout.setFont('normal', 9.5, MUTED);
  doc.text(meta, MARGIN_X, layout.y + 8);
  layout.y += 18;

  doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.setLineWidth(1.8);
  doc.line(MARGIN_X, layout.y, PAGE_W - MARGIN_X, layout.y);
  layout.y += 14;
}

function drawFooters(doc: JsPdfDoc, title: string) {
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    if (p > 1) {
          doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      const t = doc.splitTextToSize(title, CONTENT_W - 120)[0] as string;
      doc.text(t, MARGIN_X, MARGIN_TOP - 4);
      doc.setDrawColor(HAIRLINE[0], HAIRLINE[1], HAIRLINE[2]);
      doc.setLineWidth(0.5);
      doc.line(MARGIN_X, MARGIN_TOP + 2, PAGE_W - MARGIN_X, MARGIN_TOP + 2);
    }
    const fy = PAGE_H - 36;
    doc.setDrawColor(HAIRLINE[0], HAIRLINE[1], HAIRLINE[2]);
    doc.setLineWidth(0.5);
    doc.line(MARGIN_X, fy, PAGE_W - MARGIN_X, fy);
    doc.setFont('times', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    doc.text('Bible Study Notes \u2022 King James Version', MARGIN_X, fy + 13);
    doc.text(`Page ${p} of ${pages}`, PAGE_W - MARGIN_X, fy + 13, { align: 'right' });
  }
}

function commentaryParagraphs(commentary: string): string[][] {
  // Blank lines separate paragraphs; single newlines are kept as line breaks.
  return pdfSafe(commentary)
    .trim()
    .split(/\n\s*\n+/)
    .map((para) => para.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean))
    .filter((lines) => lines.length > 0);
}

interface PassageBlock {
  label: string;
  verses: { number: string; lines: Line[] }[];
  labelH: number;
  padTop: number;
  padBottom: number;
  verseLH: number;
  verseGap: number;
}

const CARD_PAD_X = 14;
const VERSE_SIZE = 11.5;
const VERSE_LH = 16.2;

function buildPassage(layout: Layout, passage: ParsedScriptureRef): PassageBlock {
  const innerW = CONTENT_W - CARD_PAD_X * 2;
  const verses = passage.verses.map((verse) => {
    const number = String(verse.verse);
    const numW = layout.width(number, 'bold', 8.5);
    const indent = Math.max(18, numW + 7);
    const text = pdfSafe(verse.plainText).replace(/\s+/g, ' ').trim();
    const lines = wrapRuns(layout, [{ text, color: INK }], innerW, indent, indent, VERSE_SIZE);
    return { number, lines };
  });
  return { label: pdfSafe(passage.referenceLabel), verses, labelH: 20, padTop: 11, padBottom: 9, verseLH: VERSE_LH, verseGap: 3.5 };
}

function passageHeight(block: PassageBlock): number {
  const versesH = block.verses.reduce((sum, v) => sum + v.lines.length * block.verseLH + block.verseGap, 0);
  return block.padTop + block.labelH + 8 + versesH + block.padBottom;
}

function drawCardFrame(layout: Layout, top: number, bottom: number) {
  const doc = layout.doc;
  doc.setDrawColor(CARD_LINE[0], CARD_LINE[1], CARD_LINE[2]);
  doc.setFillColor(CARD_BG[0], CARD_BG[1], CARD_BG[2]);
  doc.setLineWidth(0.6);
  doc.roundedRect(MARGIN_X, top, CONTENT_W, bottom - top, 5, 5, 'FD');
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.rect(MARGIN_X, top + 5, 2.4, Math.max(0, bottom - top - 10), 'F');
}

function drawPassageLabel(layout: Layout, label: string, top: number, continued: boolean) {
  const doc = layout.doc;
  const text = continued ? `${label} (continued)` : label;
  layout.setFont('bold', 11, GOLD_DEEP);
  const w = doc.getTextWidth(text);
  doc.setFillColor(LABEL_BG[0], LABEL_BG[1], LABEL_BG[2]);
  doc.roundedRect(MARGIN_X + CARD_PAD_X, top, w + 14, 18, 3, 3, 'F');
  doc.text(text, MARGIN_X + CARD_PAD_X + 7, top + 12.8);
}

export async function buildStudyNotePdf(input: StudyNotePdfInput): Promise<{ doc: JsPdfDoc; filename: string }> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const title = pdfSafe(input.title).replace(/\s+/g, ' ').trim() || 'Bible Study Notes';
  const date = input.date ?? new Date();
  const passages = input.passages.filter((p) => p.verses.length > 0);
  const verseCount = passages.reduce((sum, p) => sum + p.verses.length, 0);

  doc.setProperties({ title, subject: 'Bible Study Notes (KJV)', creator: 'Bible Study App' });

  const layout = new Layout(doc, title);
  drawHeader(layout, title, date, passages.length, verseCount);

  const paragraphs = commentaryParagraphs(input.commentary);
  if (paragraphs.length > 0) {
    sectionHeading(layout, 'Study Commentary & Notes');
    const size = 11.5;
    const lh = 16.8;
    paragraphs.forEach((lines, pi) => {
      const runs: Run[] = [];
      lines.forEach((l, i) => {
        if (i > 0) runs.push({ text: '\n' });
        runs.push({ text: l });
      });
      const wrapped = wrapRuns(layout, runs, CONTENT_W, 0, 0, size);
      // Keep short paragraphs together; avoid leaving a single line stranded.
      drawLines(layout, wrapped, MARGIN_X, size, lh, wrapped.length <= 8);
      if (pi < paragraphs.length - 1) layout.y += 7;
    });
    layout.y += 12;
  }

  if (passages.length > 0) {
    sectionHeading(layout, 'Scripture Passages', 'King James Version', 11 + 20 + 8 + 4 * VERSE_LH + 9 + 12);
    for (const passage of passages) {
      const block = buildPassage(layout, passage);
      renderPassage(layout, block);
      layout.y += 12;
    }
  }

  if (paragraphs.length === 0 && passages.length === 0) {
    layout.setFont('italic', 11, MUTED);
    doc.text('No commentary or scripture references were added to this note.', MARGIN_X, layout.y + 12);
  }

  drawFooters(doc, title);
  return { doc, filename: studyNotePdfFilename(input.title.trim() || title) };
}

function numberColumnWidth(layout: Layout, block: PassageBlock): number {
  let widest = 0;
  for (const verse of block.verses) widest = Math.max(widest, layout.width(verse.number, 'bold', 8.5));
  return Math.max(18, widest + 7) - 6;
}

function renderPassage(layout: Layout, block: PassageBlock) {
  const total = passageHeight(block);
  const fullPage = BOTTOM - (MARGIN_TOP + 18);

  if (total <= fullPage) {
    layout.ensure(total);
  } else {
    // Start a long passage on this page only if the label and roughly the first four
    // verse lines fit; otherwise begin it at the top of the next page.
    const firstLines = block.verses.slice(0, 3).reduce((sum, v) => sum + v.lines.length, 0);
    layout.ensure(block.padTop + block.labelH + 8 + Math.min(Math.max(firstLines, 1), 4) * block.verseLH + block.padBottom + 4);
  }

  type Item = { number: string; line: Line; first: boolean; endVerse: boolean };
  type Seg = { page: number; top: number; bottom: number; continued: boolean; items: { item: Item; y: number }[] };
  const segments: Seg[] = [];
  let seg: Seg = { page: layout.doc.getCurrentPageInfo().pageNumber, top: layout.y, bottom: 0, continued: false, items: [] };
  let y = layout.y + block.padTop + block.labelH + 8;

  const startNewSegment = () => {
    seg.bottom = BOTTOM;
    segments.push(seg);
    layout.newPage();
    seg = { page: layout.doc.getCurrentPageInfo().pageNumber, top: layout.y, bottom: 0, continued: true, items: [] };
    y = layout.y + block.padTop + block.labelH + 8;
  };

  for (const verse of block.verses) {
    const verseH = verse.lines.length * block.verseLH;
    const capacity = fullPage - block.padTop - block.labelH - 8 - block.padBottom;
    const remaining = BOTTOM - block.padBottom - y;
    if (verseH > remaining && verseH <= capacity && verse.lines.length > 1) startNewSegment();
    verse.lines.forEach((line, idx) => {
      if (y + block.verseLH > BOTTOM - block.padBottom) startNewSegment();
      seg.items.push({ item: { number: verse.number, line, first: idx === 0, endVerse: idx === verse.lines.length - 1 }, y });
      y += block.verseLH;
    });
    y += block.verseGap;
  }
  seg.bottom = y - block.verseGap + block.padBottom;
  segments.push(seg);

  const endPage = seg.page;
  const endY = seg.bottom;

  for (const s of segments) {
    layout.doc.setPage(s.page);
    drawCardFrame(layout, s.top, s.bottom);
    drawPassageLabel(layout, block.label, s.top + block.padTop, s.continued);
    for (const { item, y: iy } of s.items) {
      const baseX = MARGIN_X + CARD_PAD_X;
      if (item.first) {
        layout.setFont('bold', 8.5, GOLD_DEEP);
        // Right-align verse numbers against the verse text so 1- and 3-digit numbers line up.
        layout.doc.text(item.number, baseX + numberColumnWidth(layout, block), iy + VERSE_SIZE * 0.82 - 3.2, { align: 'right' });
      }
      drawLine(layout, item.line, baseX, iy + VERSE_SIZE * 0.82, VERSE_SIZE);
    }
  }
  layout.doc.setPage(endPage);
  layout.y = endY;
}

/** Build the study note PDF and download it with a title-based filename. */
export async function downloadStudyNotePdf(input: StudyNotePdfInput): Promise<string> {
  const { doc, filename } = await buildStudyNotePdf(input);
  doc.save(filename);
  return filename;
}
