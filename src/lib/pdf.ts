/**
 * Gerador de PDF mínimo, 100% no cliente (sem custo de servidor e sem
 * dependência nova): escreve um PDF 1.4 válido com fonte Helvetica
 * (WinAnsi — cobre acentos do pt-BR), tabelas paginadas com cabeçalho
 * repetido, cabeçalho/rodapé em toda página e totais em destaque.
 *
 * O modelo (ReportDoc) é puro e testável: quem monta o conteúdo são os
 * builders em reports.ts; aqui só se desenha. Nada sai do navegador —
 * o arquivo é gerado e baixado localmente (privacidade do usuário).
 */

export interface ReportColumn {
  header: string;
  /** Largura relativa (fração da largura útil). */
  width: number;
  align?: 'left' | 'right' | 'center';
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: string[][];
  /** Linha de total (negrito, com linha acima). */
  totalRow?: string[];
  emptyText?: string;
}

export interface ReportSection {
  heading: string;
  paragraphs?: string[];
  table?: ReportTable;
  notes?: string[];
}

export interface ReportDoc {
  title: string;
  subtitle: string;
  /** Data/hora de geração já formatada (pt-BR). */
  generatedAt: string;
  /** Selo de conferência/data-base (Claude 2026-12-12): fonte, data-base e status. */
  seal?: string;
  sections: ReportSection[];
  /** Ressalva/fonte repetida no rodapé de toda página. */
  footerNote: string;
}

// A4 retrato em pontos.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
const TOP = PAGE_H - 92; // abaixo do cabeçalho
const BOTTOM = 64; // acima do rodapé

/** Escapa texto p/ string literal do PDF e troca o que WinAnsi não tem. */
export function pdfEscape(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/** Largura aproximada do texto em Helvetica (fração do corpo). */
function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    if ('iljtf.,:;|! '.includes(ch)) w += 0.28;
    else if ('mwMW'.includes(ch)) w += 0.86;
    else if (ch >= 'A' && ch <= 'Z') w += 0.67;
    else if (ch >= '0' && ch <= '9') w += 0.556;
    else w += 0.5;
  }
  return w * size * (bold ? 1.04 : 1);
}

/** Quebra em linhas que cabem em maxWidth (por palavras; palavra gigante corta). */
export function wrapText(text: string, size: number, maxWidth: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= maxWidth || !line) {
        line = candidate;
      } else {
        lines.push(line);
        line = word;
      }
      while (textWidth(line, size, bold) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size, bold) > maxWidth) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

interface DrawOp {
  text: string;
  x: number;
  y: number;
  size: number;
  bold?: boolean;
  gray?: number; // 0 preto … 1 branco
  color?: [number, number, number];
}

class PageBuilder {
  ops: DrawOp[] = [];
  rects: { x: number; y: number; w: number; h: number; gray: number }[] = [];
  lines: { x1: number; x2: number; y: number; gray: number }[] = [];
  y = TOP;

  text(t: string, x: number, size = 9, bold = false, gray = 0.1) {
    this.ops.push({ text: t, x, y: this.y, size, bold, gray });
  }
  textRight(t: string, rightX: number, size = 9, bold = false, gray = 0.1) {
    this.ops.push({ text: t, x: rightX - textWidth(t, size, bold), y: this.y, size, bold, gray });
  }
  textCenter(t: string, centerX: number, size = 9, bold = false, gray = 0.1) {
    this.ops.push({ text: t, x: centerX - textWidth(t, size, bold) / 2, y: this.y, size, bold, gray });
  }
}

function renderPage(page: PageBuilder, doc: ReportDoc, pageNum: number, totalPages: number): string {
  const out: string[] = [];
  // Cabeçalho
  out.push('0.06 0.45 0.33 rg'); // verde Fluxy (emerald-700 aprox.)
  out.push(`0 ${PAGE_H - 54} ${PAGE_W} 54 re f`);
  out.push('1 1 1 rg');
  out.push(`BT /F2 15 Tf ${MARGIN} ${PAGE_H - 34} Td (${pdfEscape('FLUXY.')}) Tj ET`);
  const gen = `Gerado em ${doc.generatedAt}`;
  out.push(
    `BT /F1 8 Tf ${PAGE_W - MARGIN - textWidth(gen, 8)} ${PAGE_H - 34} Td (${pdfEscape(gen)}) Tj ET`,
  );
  // Rodapé
  out.push('0.45 g');
  const footerLines = wrapText(doc.footerNote, 7, CONTENT_W - 70);
  footerLines.slice(0, 2).forEach((line, i) => {
    out.push(`BT /F1 7 Tf ${MARGIN} ${46 - i * 9} Td (${pdfEscape(line)}) Tj ET`);
  });
  const pageLabel = `Página ${pageNum} de ${totalPages}`;
  out.push(
    `BT /F1 7 Tf ${PAGE_W - MARGIN - textWidth(pageLabel, 7)} 46 Td (${pdfEscape(pageLabel)}) Tj ET`,
  );
  out.push(`0.85 g 0.5 w ${MARGIN} 56 m ${PAGE_W - MARGIN} 56 l S`);
  // Fundo zebrado / faixas
  for (const r of page.rects) {
    out.push(`${r.gray} g ${r.x} ${r.y} ${r.w} ${r.h} re f`);
  }
  for (const l of page.lines) {
    out.push(`${l.gray} g 0.5 w ${l.x1} ${l.y} m ${l.x2} ${l.y} l S`);
  }
  for (const op of page.ops) {
    const g = op.gray ?? 0.1;
    out.push(`${g} g BT /${op.bold ? 'F2' : 'F1'} ${op.size} Tf ${op.x.toFixed(1)} ${op.y.toFixed(1)} Td (${pdfEscape(op.text)}) Tj ET`);
  }
  return out.join('\n');
}

/** Monta o PDF (bytes) a partir do documento. */
export function buildPdf(doc: ReportDoc): Uint8Array {
  const pages: PageBuilder[] = [];
  let page = new PageBuilder();
  pages.push(page);
  const newPage = () => {
    page = new PageBuilder();
    pages.push(page);
  };
  const ensure = (needed: number) => {
    if (page.y - needed < BOTTOM) newPage();
  };

  // Título
  for (const line of wrapText(doc.title, 17, CONTENT_W, true)) {
    ensure(22);
    page.text(line, MARGIN, 17, true, 0.05);
    page.y -= 21;
  }
  for (const line of wrapText(doc.subtitle, 9.5, CONTENT_W)) {
    ensure(13);
    page.text(line, MARGIN, 9.5, false, 0.4);
    page.y -= 13;
  }
  if (doc.seal) {
    page.y -= 4;
    for (const line of wrapText(doc.seal, 8, CONTENT_W - 16, true)) {
      ensure(12);
      page.rects.push({ x: MARGIN, y: page.y - 3, w: CONTENT_W, h: 13, gray: 0.94 });
      page.text(line, MARGIN + 8, 8, true, 0.25);
      page.y -= 13;
    }
    page.y -= 2;
  }
  page.y -= 8;
  page.lines.push({ x1: MARGIN, x2: PAGE_W - MARGIN, y: page.y + 4, gray: 0.8 });
  page.y -= 6;

  for (const section of doc.sections) {
    ensure(30);
    page.y -= 10;
    page.text(section.heading.toUpperCase(), MARGIN, 11, true, 0.08);
    page.y -= 16;

    for (const paragraph of section.paragraphs ?? []) {
      for (const line of wrapText(paragraph, 9.5, CONTENT_W)) {
        ensure(13);
        page.text(line, MARGIN, 9.5, false, 0.2);
        page.y -= 13;
      }
      page.y -= 3;
    }

    const table = section.table;
    if (table) {
      const totalWidth = table.columns.reduce((s, c) => s + c.width, 0) || 1;
      const widths = table.columns.map((c) => (c.width / totalWidth) * CONTENT_W);
      const xs: number[] = [];
      let acc = MARGIN;
      for (const w of widths) {
        xs.push(acc);
        acc += w;
      }
      const drawHeader = () => {
        ensure(20);
        page.rects.push({ x: MARGIN, y: page.y - 4, w: CONTENT_W, h: 16, gray: 0.92 });
        table.columns.forEach((col, i) => {
          const label = wrapText(col.header, 8, widths[i]! - 8, true)[0] ?? col.header;
          if (col.align === 'right') page.textRight(label, xs[i]! + widths[i]! - 4, 8, true, 0.25);
          else if (col.align === 'center') page.textCenter(label, xs[i]! + widths[i]! / 2, 8, true, 0.25);
          else page.text(label, xs[i]! + 4, 8, true, 0.25);
        });
        page.y -= 18;
      };
      const drawRow = (row: string[], bold: boolean, zebra: boolean) => {
        const cellLines = table.columns.map((col, i) =>
          wrapText(row[i] ?? '', 8.5, widths[i]! - 8, bold),
        );
        const height = Math.max(...cellLines.map((l) => l.length), 1) * 11 + 4;
        if (page.y - height < BOTTOM) {
          newPage();
          drawHeader();
        }
        if (zebra) page.rects.push({ x: MARGIN, y: page.y - height + 9, w: CONTENT_W, h: height, gray: 0.97 });
        const startY = page.y;
        table.columns.forEach((col, i) => {
          cellLines[i]!.forEach((line, li) => {
            page.y = startY - li * 11;
            if (col.align === 'right') page.textRight(line, xs[i]! + widths[i]! - 4, 8.5, bold, 0.12);
            else if (col.align === 'center') page.textCenter(line, xs[i]! + widths[i]! / 2, 8.5, bold, 0.12);
            else page.text(line, xs[i]! + 4, 8.5, bold, 0.12);
          });
        });
        page.y = startY - height;
      };

      drawHeader();
      if (table.rows.length === 0) {
        ensure(14);
        page.text(table.emptyText ?? 'Sem registros no período.', MARGIN + 4, 8.5, false, 0.45);
        page.y -= 15;
      }
      table.rows.forEach((row, i) => drawRow(row, false, i % 2 === 1));
      if (table.totalRow) {
        page.lines.push({ x1: MARGIN, x2: PAGE_W - MARGIN, y: page.y + 9, gray: 0.6 });
        drawRow(table.totalRow, true, false);
      }
      page.y -= 4;
    }

    for (const note of section.notes ?? []) {
      for (const line of wrapText(note, 8, CONTENT_W - 10)) {
        ensure(11);
        page.text(line, MARGIN + 10, 8, false, 0.45);
        page.y -= 11;
      }
      page.y -= 2;
    }
  }

  // Serializa objetos PDF com xref correto (offsets em bytes Latin-1).
  const streams = pages.map((p, i) => renderPage(p, doc, i + 1, pages.length));
  const objects: string[] = [];
  const pageObjNums = streams.map((_, i) => 5 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${streams.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  streams.forEach((stream, i) => {
    const pageNum = pageObjNums[i]!;
    objects[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageNum + 1} 0 R >>`;
    objects[pageNum + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  const maxObj = objects.length - 1;
  for (let n = 1; n <= maxObj; n += 1) {
    offsets[n] = pdf.length;
    pdf += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${maxObj + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= maxObj; n += 1) {
    pdf += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxObj + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;

  // Latin-1: cada caractere = 1 byte (WinAnsi), offsets acima valem.
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

/** Baixa o PDF no navegador (sem servidor). */
export function downloadPdf(doc: ReportDoc, filename: string): void {
  const bytes = buildPdf(doc);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** CSV do mesmo modelo do PDF (separador ; p/ Excel pt-BR, BOM UTF-8). */
export function reportToCsv(doc: ReportDoc): string {
  const cell = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines: string[] = [
    cell(doc.title),
    cell(doc.subtitle),
    cell(`Gerado em ${doc.generatedAt}`),
    ...(doc.seal ? [cell(doc.seal)] : []),
    '',
  ];
  for (const section of doc.sections) {
    lines.push(cell(section.heading.toUpperCase()));
    for (const paragraph of section.paragraphs ?? []) lines.push(cell(paragraph));
    if (section.table) {
      lines.push(section.table.columns.map((c) => cell(c.header)).join(';'));
      for (const row of section.table.rows) lines.push(row.map(cell).join(';'));
      if (section.table.totalRow) lines.push(section.table.totalRow.map(cell).join(';'));
      if (section.table.rows.length === 0 && section.table.emptyText)
        lines.push(cell(section.table.emptyText));
    }
    for (const note of section.notes ?? []) lines.push(cell(note));
    lines.push('');
  }
  lines.push(cell(doc.footerNote));
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCsv(doc: ReportDoc, filename: string): void {
  const blob = new Blob([reportToCsv(doc)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
