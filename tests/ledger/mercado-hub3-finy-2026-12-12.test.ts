import { describe, expect, it } from 'vitest';
import {
  B3_OFFICIAL_LINKS,
  buildCompareColumns,
  buildMarketAlerts,
  normalizeTicker,
  normalizeWatchlist,
  portfolioDistribution,
  rankQuotes,
  toggleCompare,
  toggleWatchlist,
  type MarketQuote,
} from '../../src/lib/market';
import { parseCurrencyQuote, parseQuoteExtras } from '../../server/brapi';
import type { Asset, Dividend } from '../../src/types';

const quote = (partial: Partial<MarketQuote>): MarketQuote => ({
  symbol: 'PETR4',
  price: 40,
  changePercent: 0,
  volume: 1000,
  inPortfolio: true,
  inWatchlist: false,
  ...partial,
});

const asset = (partial: Partial<Asset>): Asset =>
  ({
    id: '1',
    symbol: 'PETR4',
    name: 'PETROBRAS S.A.',
    type: 'STOCK',
    quantity: 100,
    averagePrice: 35,
    currentPrice: 40,
    lastUpdated: '2026-12-12',
    ...partial,
  }) as Asset;

const dividend = (partial: Partial<Dividend>): Dividend =>
  ({
    id: 'd1',
    symbol: 'PETR4',
    amount: 50,
    amountPerShare: 0.5,
    quantity: 100,
    date: '2026-12-20',
    type: 'DIVIDEND',
    status: 'ANNOUNCED',
    ...partial,
  }) as Dividend;

describe('watchlist', () => {
  it('normaliza ticker e rejeita inválido', () => {
    expect(normalizeTicker(' vale3 ')).toBe('VALE3');
    expect(normalizeTicker('mxrf11')).toBe('MXRF11');
    expect(normalizeTicker('!!')).toBeNull();
    expect(normalizeTicker('')).toBeNull();
  });
  it('limpa duplicados/inválidos e alterna favorito', () => {
    expect(normalizeWatchlist(['petr4', 'PETR4', 'x', 42, 'VALE3'])).toEqual([
      'PETR4',
      'VALE3',
    ]);
    expect(toggleWatchlist(['PETR4'], 'VALE3')).toEqual(['PETR4', 'VALE3']);
    expect(toggleWatchlist(['PETR4', 'VALE3'], 'petr4')).toEqual(['VALE3']);
  });
});

describe('rankings', () => {
  it('altas/baixas/mais negociados só com dado real', () => {
    const r = rankQuotes([
      quote({ symbol: 'AAA3', changePercent: 5, volume: 10 }),
      quote({ symbol: 'BBB3', changePercent: -4, volume: 999 }),
      quote({ symbol: 'CCC3', changePercent: 1, volume: 500 }),
      quote({ symbol: 'DDD3', changePercent: null, volume: null }),
    ]);
    expect(r.gainers.map((q) => q.symbol)).toEqual(['AAA3', 'CCC3']);
    expect(r.losers.map((q) => q.symbol)).toEqual(['BBB3']);
    expect(r.mostTraded.map((q) => q.symbol)).toEqual(['BBB3', 'CCC3', 'AAA3']);
    expect(r.withoutChange).toBe(1);
    expect(r.withoutVolume).toBe(1);
  });
});

describe('distribuição', () => {
  it('categoria pela classificação e setor só com dado', () => {
    const d = portfolioDistribution([
      asset({ symbol: 'PETR4', sector: 'Energia', quantity: 100, currentPrice: 40 }),
      asset({
        symbol: 'MXRF11',
        name: 'MAXI RENDA FUNDO DE INVESTIMENTO IMOBILIARIO',
        type: 'FII',
        quantity: 100,
        currentPrice: 10,
      }),
    ]);
    expect(d.byCategory.map((s) => [s.label, s.pct])).toEqual([
      ['Ações', 80],
      ['FIIs', 20],
    ]);
    // Mapa curado local preenche setor/segmento (PETR4/MXRF11).
    expect(d.bySector[0].label).toBe('Petróleo e gás');
    expect(d.bySector[1].label).toBe('FII de papel (recebíveis)');
    expect(d.sectorCoveragePct).toBe(100);
  });
});

describe('alertas', () => {
  it('provento próximo e variação acima do limiar, sem recomendação', () => {
    const alerts = buildMarketAlerts(
      [quote({ symbol: 'PETR4', changePercent: -4.2 }), quote({ symbol: 'VALE3', changePercent: 1 })],
      [dividend({}), dividend({ id: 'd2', date: '2027-03-01' }), dividend({ id: 'd3', status: 'PAID', date: '2026-12-13' })],
      '2026-12-12',
    );
    expect(alerts).toHaveLength(2);
    expect(alerts[0].kind).toBe('provento');
    expect(alerts[0].title).toContain('8 dias');
    expect(alerts[1].title).toContain('-4,20%');
    expect(alerts.map((a) => a.detail).join(' ')).not.toMatch(/compre|venda/i);
  });
});

describe('comparador', () => {
  it('teto de 3 e colunas com null sem dado', () => {
    let sel: string[] = [];
    for (const t of ['PETR4', 'VALE3', 'ITUB4', 'BBAS3']) sel = toggleCompare(sel, t);
    expect(sel).toEqual(['PETR4', 'VALE3', 'ITUB4']);
    const cols = buildCompareColumns(
      ['PETR4', 'VALE3'],
      [quote({ symbol: 'PETR4', indicators: { pl: 5, pvp: 1, dy: 10, roe: 20 } })],
      [
        dividend({ status: 'PAID', date: '2026-06-01', amountPerShare: 1.5 }),
        dividend({ id: 'd2', status: 'PAID', date: '2025-01-01', amountPerShare: 9 }),
        dividend({ id: 'd3', date: '2026-12-20' }),
      ],
      '2026-12-12',
    );
    expect(cols[0].pl).toBe(5);
    expect(cols[0].dividends12mPerShare).toBe(1.5);
    expect(cols[0].nextDividendDate).toBe('2026-12-20');
    expect(cols[1].price).toBeNull();
    expect(cols[1].dividends12mPerShare).toBeNull();
  });
});

describe('parse da fonte (servidor)', () => {
  it('extras: variação calculada do fechamento anterior e setor', () => {
    const extras = parseQuoteExtras({
      regularMarketPrice: 44,
      regularMarketPreviousClose: 40,
      regularMarketVolume: 123,
      summaryProfile: { sector: 'Energia', industry: 'Petróleo' },
    });
    expect(extras.changePercent).toBeCloseTo(10);
    expect(extras.volume).toBe(123);
    expect(extras.sector).toBe('Energia');
    expect(parseQuoteExtras(null)).toEqual({
      changePercent: null,
      volume: null,
      sector: null,
      industry: null,
    });
  });
  it('câmbio defensivo', () => {
    expect(parseCurrencyQuote({ results: [{ bidPrice: '5,25', pctChange: 0.4 }] })).toEqual({
      value: 5.25,
      changePercent: 0.4,
    });
    expect(parseCurrencyQuote(null)).toEqual({ value: null, changePercent: null });
  });
});

describe('links B3', () => {
  it('só domínios oficiais B3', () => {
    for (const link of B3_OFFICIAL_LINKS) {
      expect(link.url).toMatch(/^https:\/\/([a-z]+\.)*b3\.com\.br\//);
    }
  });
});
