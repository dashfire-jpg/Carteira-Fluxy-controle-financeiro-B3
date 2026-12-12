import { describe, expect, it } from 'vitest';
import {
  mergeIndicators,
  portfolioDistribution,
  sectorFor,
  buildCompareColumns,
  type MarketQuote,
} from '../../src/lib/market';
import { classifyAssetType } from '../../src/lib/ledger/assetType';
import { parsePtax, parseQuoteExtras, quoteCloseDate } from '../../server/brapi';
import { formatBRL4 } from '../../src/lib/utils';
import type { Asset } from '../../src/types';

const asset = (partial: Partial<Asset>): Asset =>
  ({ id: '1', symbol: 'PETR4', name: '', type: 'STOCK', quantity: 100,
     currentPrice: 40, averagePrice: 35, lastUpdated: '2026-12-12', ...partial }) as Asset;

describe('comparador × Carteira: fonte única de indicadores', () => {
  it('ao vivo com null não esconde o salvo (PETR4)', () => {
    const merged = mergeIndicators(
      { pl: null, pvp: null, dy: null, roe: null },
      { pl: 3.65, pvp: 1.02, dy: 8.34, roe: 27.82 },
    );
    expect(merged).toEqual({ pl: 3.65, pvp: 1.02, dy: 8.34, roe: 27.82 });
  });
  it('ao vivo vence campo a campo; tudo null = null', () => {
    expect(mergeIndicators({ dy: 9 }, { dy: 8, pl: 4 })).toEqual(
      { pl: 4, pvp: null, dy: 9, roe: null });
    expect(mergeIndicators(null, null)).toBeNull();
    expect(mergeIndicators({ pl: null }, {})).toBeNull();
  });
  it('coluna do comparador traz indicador mesclado e setor curado', () => {
    const q: MarketQuote = {
      symbol: 'PETR4', price: 39.79, changePercent: 1, volume: 1,
      inPortfolio: true, inWatchlist: false, sector: null,
      indicators: mergeIndicators({ pl: null }, { pl: 3.65, dy: 8.34 }),
    };
    const [col] = buildCompareColumns(['PETR4'], [q], [], '2026-12-12');
    expect(col.pl).toBe(3.65);
    expect(col.dy).toBe(8.34);
    expect(col.sector).toBe('Petróleo e gás');
  });
});

describe('setor curado', () => {
  it('preenche os 23 da carteira real sem setor da fonte', () => {
    const tickers = ['CPLE3','TAEE11','ITUB4','SNEL11','MXRF11','GGBR4','KLBN11',
      'GARE11','DCRA11','BBSE3','FTCA11','B3SA3','RURA11','XPSF11','CXSE3',
      'BBAS3','VINO11','RAIZ55','HGLG11','KLBN3','VGIR11','ALOS3','PETR4'];
    for (const t of tickers) expect(sectorFor(t, null), t).toBeTruthy();
  });
  it('fora do mapa usa fonte; sem fonte = null (não inventa)', () => {
    expect(sectorFor('ZZZZ3', 'Setor X')).toBe('Setor X');
    expect(sectorFor('ZZZZ3', null)).toBeNull();
  });
  it('distribuição por setor cobre 100% com mapa curado', () => {
    const d = portfolioDistribution([
      asset({ symbol: 'PETR4' }), asset({ symbol: 'MXRF11', type: 'FII' }),
      asset({ symbol: 'RAIZ55', quantity: 19, currentPrice: 0.17 }),
    ]);
    expect(d.sectorCoveragePct).toBeCloseTo(100);
    expect(d.bySector.map((s) => s.label)).toContain('Petróleo e gás');
  });
  it('parseQuoteExtras preenche setor curado pelo símbolo', () => {
    const extras = parseQuoteExtras({ symbol: 'HGLG11', regularMarketPrice: 139.75 });
    expect(extras.sector).toBe('FII logístico (galpões)');
  });
});

describe('categoria direito × RAIZ55', () => {
  it('direitos/recibos = DIREITO', () => {
    for (const t of ['RAIZ1', 'RAIZ14', 'RAIZ16', 'KNRI12']) {
      expect(classifyAssetType(t), t).toBe('DIREITO');
    }
  });
  it('RAIZ55 é PNA (ação), não direito', () => {
    expect(classifyAssetType('RAIZ55', 'RAIZEN S.A.')).toBe('ACAO');
    const d = portfolioDistribution([asset({ symbol: 'RAIZ55' }),
      asset({ symbol: 'RAIZ16', quantity: 10, currentPrice: 0.04 })]);
    expect(d.byCategory.map((s) => s.label)).toContain('Direitos de subscrição');
    expect(d.byCategory.map((s) => s.label)).toContain('Ações');
  });
});

describe('dólar PTAX BCB', () => {
  it('último fechamento + variação vs anterior', () => {
    const parsed = parsePtax({ value: [
      { cotacaoVenda: 5.7344, dataHoraCotacao: '2026-12-10 13:06:31' },
      { cotacaoVenda: 5.7407, dataHoraCotacao: '2026-12-11 13:09:20' },
    ]});
    expect(parsed.value).toBe(5.7407);
    expect(parsed.updatedAt).toBe('2026-12-11');
    expect(parsed.changePercent).toBeCloseTo(0.11, 2);
  });
  it('sem dado = null honesto', () => {
    expect(parsePtax(null)).toEqual({ value: null, changePercent: null, updatedAt: null });
    expect(parsePtax({ value: [] }).value).toBeNull();
  });
  it('PTAX exibido com 4 casas', () => {
    expect(formatBRL4(5.7407)).toContain('5,7407');
    expect(formatBRL4(5.74)).toContain('5,7400');
  });
});

describe('aliases de indicadores (salvo antigo × fonte)', () => {
  it('priceEarnings/priceToBook/returnOnEquity viram pl/pvp/roe', () => {
    expect(mergeIndicators(null, {
      priceEarnings: 3.65, priceToBook: 1.02,
      dividendYield: 0.0834, returnOnEquity: 0.2782,
    } as never)).toEqual({ pl: 3.65, pvp: 1.02, dy: 8.34, roe: 27.82 });
  });
  it('número como string pt-BR e decimal', () => {
    expect(mergeIndicators({ pl: '3,65' } as never, { pvp: '1.02' } as never))
      .toEqual({ pl: 3.65, pvp: 1.02, dy: null, roe: null });
  });
});

describe('data do índice = último fechamento', () => {
  it('sábado mostra sexta (regularMarketTime), não hoje', () => {
    // Fechamento sex 11/12/2026 18h SP = 21h UTC; consulta no sábado.
    expect(quoteCloseDate({ regularMarketTime: '2026-12-11T21:00:00Z' }))
      .toBe('2026-12-11');
    expect(quoteCloseDate({ regularMarketTime: Date.parse('2026-12-11T21:00:00Z') / 1000 }))
      .toBe('2026-12-11');
  });
  it('sem horário na fonte = null (não inventa hoje)', () => {
    expect(quoteCloseDate({})).toBeNull();
    expect(quoteCloseDate(null)).toBeNull();
  });
});
