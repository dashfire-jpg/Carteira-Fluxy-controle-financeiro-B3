/**
 * Núcleo puro da tela Mercado (funções estilo HUB3/Finy, zero custo):
 * rankings da carteira+watchlist, distribuição, alertas in-app,
 * comparador e watchlist. Sem recomendação de compra/venda e sem
 * inventar dado: campo ausente na fonte fica null/"sem dado".
 */
import type { Asset, Dividend } from '../types';
import { classifyAssetType } from './ledger/assetType';

export interface MarketQuote {
  symbol: string;
  name?: string | null;
  price: number | null;
  changePercent: number | null; // variação do dia em %
  volume: number | null; // volume negociado no dia (papéis)
  sector?: string | null;
  industry?: string | null;
  inPortfolio: boolean;
  inWatchlist: boolean;
  positionValue?: number | null; // só carteira
  indicators?: {
    pl?: number | null;
    pvp?: number | null;
    dy?: number | null;
    roe?: number | null;
  } | null;
}

export interface MarketIndex {
  id: 'ibovespa' | 'ifix' | 'dolar';
  label: string;
  value: number | null;
  changePercent: number | null;
  updatedAt: string | null;
  /** Motivo honesto quando a fonte não entregou (ex.: plano gratuito). */
  unavailableReason?: string | null;
}

/** Links oficiais B3 (calendário/educação/área do investidor). */
export const B3_OFFICIAL_LINKS = [
  {
    label: 'Calendário de negociação B3 2026',
    url: 'https://www.b3.com.br/pt_br/noticias/calendario-de-negociacao-da-b3-confira-o-funcionamento-da-bolsa-em-2026.htm',
    description: 'Feriados e funcionamento do pregão, direto da B3.',
  },
  {
    label: 'Bora Investir — educação B3',
    url: 'https://borainvestir.b3.com.br/',
    description: 'Conteúdo educativo oficial da B3 para investidores.',
  },
  {
    label: 'Área do Investidor B3',
    url: 'https://www.investidor.b3.com.br/',
    description: 'Posição, movimentações e proventos oficiais na B3.',
  },
] as const;


// ---------------------------------------------------------------------------
// Setor/segmento curado por ticker (fallback local conhecido)
// A brapi gratuita raramente entrega summaryProfile p/ FIIs e parte das
// ações (22/23 sem setor na carteira real). Mapa curado dos tickers
// conhecidos (ações = setor, FII/FIAGRO = segmento) preenche sem inventar:
// ticker fora do mapa e sem setor da fonte continua "sem dado".
// ---------------------------------------------------------------------------

export const CURATED_SECTOR: Record<string, string> = {
  // Ações / units
  PETR4: 'Petróleo e gás', PETR3: 'Petróleo e gás', RAIZ55: 'Açúcar, álcool e energia',
  VALE3: 'Mineração', GGBR4: 'Siderurgia', USIM5: 'Siderurgia', CSNA3: 'Siderurgia',
  ITUB4: 'Bancos', ITUB3: 'Bancos', BBAS3: 'Bancos', BBDC4: 'Bancos', SANB11: 'Bancos',
  BPAC11: 'Bancos', BBSE3: 'Seguros', CXSE3: 'Seguros', PSSA3: 'Seguros',
  B3SA3: 'Bolsa e serviços financeiros',
  CPLE3: 'Energia elétrica', CPLE6: 'Energia elétrica', TAEE11: 'Transmissão de energia',
  ELET3: 'Energia elétrica', ELET6: 'Energia elétrica', EGIE3: 'Energia elétrica',
  KLBN11: 'Papel e celulose', KLBN3: 'Papel e celulose', KLBN4: 'Papel e celulose',
  SUZB3: 'Papel e celulose', ALOS3: 'Shoppings', IGTI11: 'Shoppings',
  ABEV3: 'Bebidas', WEGE3: 'Bens industriais', RENT3: 'Locação de veículos',
  MGLU3: 'Varejo', LREN3: 'Varejo', VIVT3: 'Telecomunicações', TIMS3: 'Telecomunicações',
  SBSP3: 'Saneamento', SAPR11: 'Saneamento', RADL3: 'Saúde (farmácias)',
  HAPV3: 'Saúde', RDOR3: 'Saúde', PRIO3: 'Petróleo e gás', RECV3: 'Petróleo e gás',
  // FIIs / FIAGROs (segmento)
  MXRF11: 'FII de papel (recebíveis)', VGIR11: 'FII de papel (recebíveis)',
  KNCR11: 'FII de papel (recebíveis)', IRDM11: 'FII de papel (recebíveis)',
  CPTS11: 'FII de papel (recebíveis)', MCCI11: 'FII de papel (recebíveis)',
  HGLG11: 'FII logístico (galpões)', GARE11: 'FII híbrido', VINO11: 'FII de lajes corporativas',
  KNRI11: 'FII híbrido', XPLG11: 'FII logístico (galpões)', BTLG11: 'FII logístico (galpões)',
  VISC11: 'FII de shoppings', XPML11: 'FII de shoppings', HGRU11: 'FII híbrido',
  XPSF11: 'FII fundo de fundos', SNEL11: 'FII de energias limpas',
  DCRA11: 'FIAGRO', FTCA11: 'FIAGRO', RURA11: 'FIAGRO', RZAG11: 'FIAGRO',
};

/** Setor exibido: mapa curado (PT, consistente) vence; senão o da fonte. */
export function sectorFor(symbol: string, sourceSector?: string | null): string | null {
  const curated = CURATED_SECTOR[(symbol || '').toUpperCase().trim()];
  if (curated) return curated;
  const src = typeof sourceSector === 'string' ? sourceSector.trim() : '';
  return src || null;
}

export interface IndicatorSet {
  pl?: number | null;
  pvp?: number | null;
  dy?: number | null;
  roe?: number | null;
}

/**
 * Fonte única de indicadores (comparador × Carteira): mescla campo a
 * campo — valor ao vivo quando existe, senão o salvo na carteira.
 * Antes o objeto ao vivo (com campos null) escondia o salvo via `??`
 * e o comparador mostrava "sem dado" p/ PETR4 com indicador na Carteira.
 */
/**
 * Normaliza indicadores de qualquer origem p/ {pl,pvp,dy,roe}:
 * aceita aliases da fonte/salvos antigos (priceEarnings, priceToBook,
 * dividendYield, returnOnEquity) e número como string ("3,65").
 * ROE/DY vindos como fração (0,2782) nos aliases crus viram % —
 * só nos aliases: pl/pvp/dy/roe canônicos já são % no Fluxy.
 */
export function normalizeIndicators(raw: unknown): IndicatorSet {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => {
    const s = typeof v === 'string' ? v.trim() : '';
    const n =
      typeof v === 'string'
        ? Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
        : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  };
  const pct = (canonical: unknown, alias: unknown): number | null => {
    const c = num(canonical);
    if (c != null) return c;
    const a = num(alias);
    return a == null ? null : Math.abs(a) <= 1 ? a * 100 : a;
  };
  return {
    pl: num(r.pl) ?? num(r.priceEarnings) ?? num(r.pe),
    pvp: num(r.pvp) ?? num(r.priceToBook) ?? num(r.pb),
    dy: pct(r.dy, r.dividendYield ?? r.yield),
    roe: pct(r.roe, r.returnOnEquity),
  };
}

export function mergeIndicators(
  live?: IndicatorSet | Record<string, unknown> | null,
  saved?: IndicatorSet | Record<string, unknown> | null,
): IndicatorSet | null {
  const a = normalizeIndicators(live);
  const b = normalizeIndicators(saved);
  const pick = (x?: number | null, y?: number | null): number | null => x ?? y ?? null;
  const merged = {
    pl: pick(a.pl, b.pl),
    pvp: pick(a.pvp, b.pvp),
    dy: pick(a.dy, b.dy),
    roe: pick(a.roe, b.roe),
  };
  return Object.values(merged).some((v) => v != null) ? merged : null;
}

// ---------------------------------------------------------------------------
// Watchlist (favoritos persistidos no perfil)
// ---------------------------------------------------------------------------

const TICKER_RE = /^[A-Z][A-Z0-9]{3,9}$/;

/** Normaliza ticker digitado; null quando não parece ticker B3. */
export function normalizeTicker(raw: string): string | null {
  const t = (raw || '').trim().toUpperCase().replace(/\s+/g, '');
  return TICKER_RE.test(t) ? t : null;
}

/** Watchlist limpa: maiúsculas, sem duplicados/inválidos, teto de 30. */
export function normalizeWatchlist(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    const t = typeof item === 'string' ? normalizeTicker(item) : null;
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 30) break;
  }
  return out;
}

/** Adiciona/remove favorito (imutável). */
export function toggleWatchlist(list: string[], rawTicker: string): string[] {
  const t = normalizeTicker(rawTicker);
  const clean = normalizeWatchlist(list);
  if (!t) return clean;
  return clean.includes(t)
    ? clean.filter((x) => x !== t)
    : normalizeWatchlist([...clean, t]);
}

// ---------------------------------------------------------------------------
// Rankings (carteira + watchlist; só quem tem o dado entra no ranking)
// ---------------------------------------------------------------------------

export interface MarketRankings {
  gainers: MarketQuote[];
  losers: MarketQuote[];
  mostTraded: MarketQuote[];
  /** Quantos ficaram fora por falta de variação/volume na fonte. */
  withoutChange: number;
  withoutVolume: number;
}

export function rankQuotes(quotes: MarketQuote[], limit = 5): MarketRankings {
  const withChange = quotes.filter(
    (q): q is MarketQuote & { changePercent: number } =>
      typeof q.changePercent === 'number' && Number.isFinite(q.changePercent),
  );
  const withVolume = quotes.filter(
    (q): q is MarketQuote & { volume: number } =>
      typeof q.volume === 'number' && Number.isFinite(q.volume) && q.volume > 0,
  );
  const byChangeDesc = [...withChange].sort((a, b) => b.changePercent - a.changePercent);
  return {
    gainers: byChangeDesc.filter((q) => q.changePercent > 0).slice(0, limit),
    losers: [...byChangeDesc].reverse().filter((q) => q.changePercent < 0).slice(0, limit),
    mostTraded: [...withVolume].sort((a, b) => b.volume - a.volume).slice(0, limit),
    withoutChange: quotes.length - withChange.length,
    withoutVolume: quotes.length - withVolume.length,
  };
}

// ---------------------------------------------------------------------------
// Distribuição por categoria/setor (só com dado real; resto = "sem dado")
// ---------------------------------------------------------------------------

export interface DistributionSlice {
  label: string;
  value: number;
  pct: number; // % do patrimônio considerado
  count: number;
}

function slicesFrom(
  entries: { label: string; value: number }[],
): DistributionSlice[] {
  const total = entries.reduce((acc, e) => acc + e.value, 0);
  if (total <= 0) return [];
  const byLabel = new Map<string, { value: number; count: number }>();
  for (const e of entries) {
    const cur = byLabel.get(e.label) ?? { value: 0, count: 0 };
    cur.value += e.value;
    cur.count += 1;
    byLabel.set(e.label, cur);
  }
  return [...byLabel.entries()]
    .map(([label, v]) => ({ label, value: v.value, count: v.count, pct: (v.value / total) * 100 }))
    .sort((a, b) => b.value - a.value);
}

const CATEGORY_LABEL: Record<string, string> = {
  ACAO: 'Ações',
  FII: 'FIIs',
  FIAGRO: 'FIAGROs',
  ETF: 'ETFs',
  BDR: 'BDRs',
  DIREITO: 'Direitos de subscrição',
  A_CLASSIFICAR: 'A classificar',
};

/** Distribuição por categoria (classificação existente) e por setor
 *  (só quando a fonte entregou setor; sem setor = fatia "Sem dado de
 *  setor", nunca chute). Valor = qtd × preço atual salvo. */
export function portfolioDistribution(assets: Asset[]): {
  byCategory: DistributionSlice[];
  bySector: DistributionSlice[];
  sectorCoveragePct: number;
} {
  const valued = assets
    .map((a) => ({ asset: a, value: a.quantity * a.currentPrice }))
    .filter((x) => x.value > 0);
  const byCategory = slicesFrom(
    valued.map(({ asset, value }) => ({
      label: CATEGORY_LABEL[classifyAssetType(asset.symbol, asset.name)] ?? 'Outros',
      value,
    })),
  );
  const bySector = slicesFrom(
    valued.map(({ asset, value }) => ({
      label: sectorFor(asset.symbol, asset.sector) ?? 'Sem dado de setor',
      value,
    })),
  );
  const total = valued.reduce((acc, x) => acc + x.value, 0);
  const withSector = valued
    .filter(({ asset }) => sectorFor(asset.symbol, asset.sector))
    .reduce((acc, x) => acc + x.value, 0);
  return {
    byCategory,
    bySector,
    sectorCoveragePct: total > 0 ? (withSector / total) * 100 : 0,
  };
}

// ---------------------------------------------------------------------------
// Alertas in-app (proventos próximos + variação relevante do dia)
// ---------------------------------------------------------------------------

export interface MarketAlert {
  id: string;
  kind: 'provento' | 'variacao';
  symbol: string;
  title: string;
  detail: string;
  date?: string;
}

function daysBetween(fromDay: string, toDay: string): number {
  const ms = Date.parse(`${toDay}T12:00:00Z`) - Date.parse(`${fromDay}T12:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * Alertas factuais (sem recomendação): provento anunciado/pagamento nos
 * próximos `windowDays` e variação do dia acima do limiar. `today` =
 * YYYY-MM-DD (injetável p/ teste).
 */
export function buildMarketAlerts(
  quotes: MarketQuote[],
  dividends: Dividend[],
  today: string,
  opts: { windowDays?: number; changeThresholdPct?: number } = {},
): MarketAlert[] {
  const windowDays = opts.windowDays ?? 15;
  const threshold = opts.changeThresholdPct ?? 3;
  const alerts: MarketAlert[] = [];

  for (const d of dividends) {
    if (d.status === 'PAID') continue;
    const day = (d.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const inDays = daysBetween(today, day);
    if (inDays < 0 || inDays > windowDays) continue;
    alerts.push({
      id: `provento-${d.symbol}-${day}-${d.id}`,
      kind: 'provento',
      symbol: d.symbol.toUpperCase(),
      title:
        inDays === 0
          ? `${d.symbol.toUpperCase()}: provento com pagamento hoje`
          : `${d.symbol.toUpperCase()}: provento em ${inDays} dia${inDays === 1 ? '' : 's'}`,
      detail: `Pagamento em ${day.split('-').reverse().join('/')}${
        d.amount > 0 ? ` · valor estimado da sua posição já registrado no Fluxy` : ''
      }. Confira a data-com na Área do Investidor da B3.`,
      date: day,
    });
  }

  for (const q of quotes) {
    if (typeof q.changePercent !== 'number' || Math.abs(q.changePercent) < threshold) continue;
    const sign = q.changePercent > 0 ? '+' : '';
    alerts.push({
      id: `variacao-${q.symbol}`,
      kind: 'variacao',
      symbol: q.symbol,
      title: `${q.symbol}: variação de ${sign}${q.changePercent.toFixed(2).replace('.', ',')}% no dia`,
      detail: q.inPortfolio
        ? 'Ativo da sua carteira — variação factual do pregão, sem recomendação.'
        : 'Ativo da sua watchlist — variação factual do pregão, sem recomendação.',
    });
  }

  return alerts.sort((a, b) =>
    a.kind === b.kind
      ? (a.date ?? '').localeCompare(b.date ?? '') || a.symbol.localeCompare(b.symbol)
      : a.kind === 'provento'
        ? -1
        : 1,
  );
}

// ---------------------------------------------------------------------------
// Comparador (até 3 ativos, indicadores/proventos lado a lado)
// ---------------------------------------------------------------------------

export const MAX_COMPARE = 3;

export function toggleCompare(selected: string[], rawTicker: string): string[] {
  const t = normalizeTicker(rawTicker);
  if (!t) return selected;
  if (selected.includes(t)) return selected.filter((x) => x !== t);
  if (selected.length >= MAX_COMPARE) return selected;
  return [...selected, t];
}

export interface CompareColumn {
  symbol: string;
  name: string | null;
  price: number | null;
  changePercent: number | null;
  pl: number | null;
  pvp: number | null;
  dy: number | null;
  roe: number | null;
  sector: string | null;
  /** Proventos pagos nos últimos 12 meses por cota (soma registrada). */
  dividends12mPerShare: number | null;
  nextDividendDate: string | null;
  inPortfolio: boolean;
}

/** Monta colunas do comparador a partir de cotações + proventos
 *  registrados. Sem dado = null (tela mostra "sem dado"). */
export function buildCompareColumns(
  selected: string[],
  quotes: MarketQuote[],
  dividends: Dividend[],
  today: string,
): CompareColumn[] {
  const yearAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 365 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return selected.slice(0, MAX_COMPARE).map((symbol) => {
    const q = quotes.find((x) => x.symbol === symbol);
    const mine = dividends.filter((d) => d.symbol.toUpperCase() === symbol);
    const paid12m = mine.filter(
      (d) => d.status === 'PAID' && d.date.slice(0, 10) >= yearAgo && d.date.slice(0, 10) <= today,
    );
    const next = mine
      .filter((d) => d.status !== 'PAID' && d.date.slice(0, 10) >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return {
      symbol,
      name: q?.name ?? null,
      price: q?.price ?? null,
      changePercent: q?.changePercent ?? null,
      pl: q?.indicators?.pl ?? null,
      pvp: q?.indicators?.pvp ?? null,
      dy: q?.indicators?.dy ?? null,
      roe: q?.indicators?.roe ?? null,
      sector: sectorFor(symbol, q?.sector),
      dividends12mPerShare:
        paid12m.length > 0
          ? paid12m.reduce((acc, d) => acc + (d.amountPerShare || 0), 0)
          : null,
      nextDividendDate: next ? next.date.slice(0, 10) : null,
      inPortfolio: q?.inPortfolio ?? false,
    };
  });
}
