import { describe, expect, it } from 'vitest';
import { buildPdf, pdfEscape, wrapText } from '../../src/lib/pdf';
import {
  incomeReport,
  marketReport,
  portfolioReport,
  taxReport,
} from '../../src/lib/reports';
import type { Asset, Dividend, Transaction } from '../../src/types';

const asset = (over: Partial<Asset>): Asset => ({
  id: over.symbol ?? 'X',
  symbol: 'PETR4',
  name: 'Petrobras',
  type: 'STOCK',
  quantity: 100,
  averagePrice: 30,
  currentPrice: 39.79,
  lastUpdated: '2026-12-12',
  ...over,
});

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  symbol: 'PETR4',
  type: 'BUY',
  quantity: 100,
  price: 30,
  date: '2025-03-10',
  hash: 'h',
  index: 0,
  ...over,
});

const div = (over: Partial<Dividend>): Dividend => ({
  id: Math.random().toString(36),
  symbol: 'PETR4',
  amount: 150,
  amountPerShare: 1.5,
  quantity: 100,
  date: '2025-06-15',
  type: 'DIVIDEND',
  status: 'PAID',
  ...over,
});

const pdfText = (doc: Parameters<typeof buildPdf>[0]) =>
  Buffer.from(buildPdf(doc)).toString('latin1');

describe('gerador PDF', () => {
  it('produz PDF válido com xref, acentos e escape', () => {
    const text = pdfText({
      title: 'Relatório (teste) — ção',
      subtitle: 'sub',
      generatedAt: '12/12/2026, 18:00',
      sections: [
        {
          heading: 'Seção',
          paragraphs: ['Texto com acentuação e parênteses (ok).'],
          table: {
            columns: [
              { header: 'Ativo', width: 1 },
              { header: 'Valor', width: 1, align: 'right' },
            ],
            rows: [['PETR4', 'R$ 3.979,00']],
            totalRow: ['TOTAL', 'R$ 3.979,00'],
          },
        },
      ],
      footerNote: 'rodapé',
    });
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('%%EOF');
    expect(text).toContain('startxref');
    expect(text).toContain('Relatório \\(teste\\) - ção');
    expect(text).toContain('Página 1 de 1');
  });

  it('pagina tabela longa repetindo cabeçalho', () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`ATIVO${i}`, `R$ ${i},00`]);
    const text = pdfText({
      title: 'Longo',
      subtitle: '',
      generatedAt: '12/12/2026',
      sections: [
        {
          heading: 'Tabela',
          table: {
            columns: [
              { header: 'Ativo', width: 1 },
              { header: 'Valor', width: 1, align: 'right' },
            ],
            rows,
          },
        },
      ],
      footerNote: 'x',
    });
    expect(text).toMatch(/Página 1 de [2-9]/);
    expect(text.split('(Ativo)').length).toBeGreaterThan(2);
  });

  it('wrapText e pdfEscape', () => {
    expect(wrapText('um dois tres quatro cinco', 10, 60).length).toBeGreaterThan(1);
    expect(pdfEscape('a(b)c\\d—e')).toBe('a\\(b\\)c\\\\d-e');
  });
});

describe('relatório carteira', () => {
  it('totais em centavos somando posições arredondadas', () => {
    const doc = portfolioReport([
      asset({}),
      asset({ symbol: 'MXRF11', type: 'FII', quantity: 300, averagePrice: 8.96, currentPrice: 8.53, totalDividends: 28.5 }),
    ]);
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('R$ 6.538,00'); // 3979 + 2559
    expect(flat).toContain('R$ 5.688,00'); // custo 3000 + 2688
    expect(flat).toContain('FIIs/FIAGRO');
  });

  it('sem cotação é rotulado, carteira vazia não quebra', () => {
    const doc = portfolioReport([asset({ quoteMissing: true })]);
    expect(JSON.stringify(doc).replace(/\u00a0/g, ' ')).toContain('sem cotação nova');
    expect(() => buildPdf(portfolioReport([]))).not.toThrow();
  });
});

describe('relatório proventos', () => {
  it('separa recebido/anunciado e tipos, sem duplicar', () => {
    const doc = incomeReport(
      [
        div({}),
        div({ type: 'JCP', amount: 50, date: '2025-07-01' }),
        div({ symbol: 'MXRF11', type: 'RENDIMENTO', amount: 30, date: '2025-06-20' }),
        div({ amount: 999, date: '2024-06-15' }), // outro ano
        div({ status: 'ANNOUNCED', amount: 80, date: '2099-01-15' }),
      ],
      2025,
      new Date('2026-12-12T15:00:00Z'),
    );
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('R$ 230,00');
    expect(flat).toContain('Anunciados a receber');
    expect(flat).toContain('R$ 80,00');
  });
});

describe('relatório IR', () => {
  const assets = [asset({ quantity: 50 })];
  const transactions = [
    tx({}),
    // venda tributável: 50 x 500 = 25.000 > 20.000, lucro 50x470=23.500, 15% = 3.525
    tx({ type: 'SELL', quantity: 50, price: 500, date: '2025-08-10' }),
  ];
  const dividends = [div({})];

  it('posição 31/12, proventos, mês tributável e DARF informativo', () => {
    const doc = taxReport(assets, transactions, dividends, 2025);
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('Posição em 31/12/2025');
    expect(flat).toContain('tributável');
    expect(flat).toContain('R$ 3.525,00');
    expect(flat).toContain('DARF — apenas informativo');
    expect(flat).toContain('NÃO gera a guia');
    expect(flat).toContain('não substitui contador');
    expect(flat).not.toContain('recomendamos vender');
  });

  it('ano sem vendas: sem imposto estimado, sem inventar', () => {
    const doc = taxReport(assets, [tx({})], [], 2025);
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('Nenhum imposto estimado em 2025');
    expect(flat).toContain('Nenhuma venda registrada em 2025');
  });

  it('PDF do IR gera bytes válidos', () => {
    const text = pdfText(taxReport(assets, transactions, dividends, 2025));
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Imposto de Renda');
  });
});

describe('relatório mercado', () => {
  it('indicador ausente vira sem dado', () => {
    const doc = marketReport([
      asset({ dayChangePercent: -3.94, indicators: { pl: 3.65, pvp: 1.02, dy: 8.34, roe: 27.82 } }),
      asset({ symbol: 'MXRF11', type: 'FII', indicators: {} }),
    ]);
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('3,65');
    expect(flat).toContain('sem dado');
    expect(flat).toContain('-3,94%');
  });
});

import { reportToCsv } from '../../src/lib/pdf';
import { monthlyReport } from '../../src/lib/reports';

describe('sugestões Claude incorporadas', () => {
  it('selo de conferência/data-base e CSV do mesmo modelo', () => {
    const doc = portfolioReport([asset({})]);
    expect(doc.seal).toContain('Conferência: não verificada');
    const csv = reportToCsv(doc);
    expect(csv).toContain('Relatório da carteira');
    expect(csv).toContain('"PETR4"');
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('IR: capa com CPF mascarado, memória de custo, bruto/líquido e anexo', () => {
    const doc = taxReport(
      [asset({ quantity: 50 })],
      [tx({}), tx({ type: 'SELL', quantity: 50, price: 500, date: '2025-08-10' })],
      [div({ type: 'JCP' })],
      2025,
    );
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('CPF ***.***.***-**');
    expect(flat).toContain('Memória do custo médio');
    expect(flat).toContain('Proventos: bruto, líquido e fonte');
    expect(flat).toContain('não consta');
    expect(flat).toContain('Anexo — pendências e metodologia');
  });

  it('resumo mensal soma aportes/vendas/proventos do mês', () => {
    const doc = monthlyReport(
      [asset({})],
      [tx({ date: '2026-12-02' })],
      [div({ date: '2026-12-10' })],
      '2026-12',
    );
    const flat = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    expect(flat).toContain('Resumo mensal');
    expect(flat).toContain('R$ 3.000,00');
    expect(flat).toContain('R$ 150,00');
  });
});

describe('seletor ano-base abre no ano atual', () => {
  it('ReportsPanel e TaxPanel inicializam com currentYear (não -1)', async () => {
    const fs = await import('node:fs');
    for (const f of ['src/components/ReportsPanel.tsx', 'src/components/TaxPanel.tsx']) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).toContain('useState(currentYear)');
      expect(src).not.toContain('useState(currentYear - 1)');
    }
  });
});
