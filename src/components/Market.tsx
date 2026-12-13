import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  ExternalLink,
  GitCompareArrows,
  LineChart,
  PieChart,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Asset, Dividend } from '../types';
import { auth } from '../firebase';
import { SubTabs } from './SubTabs';
import { marketService } from '../services/marketService';
import { portfolioService } from '../services/portfolioService';
import { formatBRL, formatBRL4, formatDateOnly, formatNumber2, formatPct2 } from '../lib/utils';
import {
  B3_OFFICIAL_LINKS,
  MAX_COMPARE,
  buildCompareColumns,
  buildMarketAlerts,
  mergeIndicators,
  sectorFor,
  normalizeTicker,
  normalizeWatchlist,
  portfolioDistribution,
  rankQuotes,
  toggleCompare,
  toggleWatchlist,
  type MarketIndex,
  type MarketQuote,
} from '../lib/market';

/**
 * Tela Mercado (funções estilo HUB3/Finy, zero custo): índices,
 * rankings carteira+watchlist, favoritos, comparador até 3,
 * distribuição, alertas in-app e links oficiais B3.
 * Sem recomendação de compra/venda; sem dado = "sem dado".
 */

const card =
  'bg-zinc-900/50 border border-white/10 rounded-3xl p-5 backdrop-blur-xl';
const title =
  'text-[10px] font-black uppercase tracking-[0.3em] text-zinc-400 flex items-center gap-2';

function pct(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${value > 0 ? '+' : ''}${formatPct2(value)}`
    : 'sem dado';
}

// DY/ROE são taxas, não variação: sem sinal "+" (8,34%, não +8,34%).
function pctRate(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatPct2(value)
    : 'sem dado';
}

function num(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatNumber2(value)
    : 'sem dado';
}

export const Market: React.FC<{ assets: Asset[]; dividends: Dividend[] }> = ({
  assets,
  dividends,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [indices, setIndices] = useState<MarketIndex[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [fetched, setFetched] = useState<MarketQuote[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [newTicker, setNewTicker] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<'geral' | 'rankings' | 'comparador' | 'distribuicao'>('geral');

  // Watchlist persistida no perfil (users/{uid}.watchlist).
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    return portfolioService.subscribeToProfile(uid, (profile) => {
      setWatchlist(normalizeWatchlist(profile?.watchlist));
    });
  }, []);

  const portfolioSymbols = useMemo(
    () => [...new Set(assets.map((a) => a.symbol.toUpperCase()))],
    [assets],
  );
  const allSymbols = useMemo(
    () => [...new Set([...portfolioSymbols, ...watchlist])],
    [portfolioSymbols, watchlist],
  );
  const symbolsKey = allSymbols.join(',');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [idx, quotes] = await Promise.all([
        marketService.fetchIndices().catch(() => []),
        allSymbols.length
          ? marketService.fetchQuotesForSymbols(allSymbols).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (cancelled) return;
      setIndices(idx as MarketIndex[]);
      setFetched(
        quotes.map((q) => ({
          symbol: q.symbol.toUpperCase(),
          name: q.longName ?? null,
          price: q.price,
          changePercent: q.changePercent ?? null,
          volume: q.volume ?? null,
          sector: q.sector ?? null,
          industry: q.industry ?? null,
          inPortfolio: portfolioSymbols.includes(q.symbol.toUpperCase()),
          inWatchlist: watchlist.includes(q.symbol.toUpperCase()),
          indicators: q.indicators
            ? {
                pl: q.indicators.pl,
                pvp: q.indicators.pvp,
                dy: q.indicators.dy,
                roe: q.indicators.roe,
              }
            : null,
        })),
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // symbolsKey resume carteira+watchlist; refetch só quando muda o conjunto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey]);

  // Cotações exibidas: fonte ao vivo quando veio; senão o salvo na
  // carteira (preço/setor/variação da última sincronização).
  const quotes: MarketQuote[] = useMemo(() => {
    const bySymbol = new Map(fetched.map((q) => [q.symbol, q]));
    return allSymbols.map((symbol) => {
      const live = bySymbol.get(symbol);
      const asset = assets.find((a) => a.symbol.toUpperCase() === symbol);
      return {
        symbol,
        name: live?.name ?? asset?.name ?? null,
        price: live?.price ?? (asset ? asset.currentPrice : null),
        changePercent: live?.changePercent ?? asset?.dayChangePercent ?? null,
        volume: live?.volume ?? asset?.dayVolume ?? null,
        sector: sectorFor(symbol, live?.sector ?? asset?.sector),
        industry: live?.industry ?? asset?.industry ?? null,
        inPortfolio: portfolioSymbols.includes(symbol),
        inWatchlist: watchlist.includes(symbol),
        positionValue: asset ? asset.quantity * asset.currentPrice : null,
        // Mesma fonte da Carteira: campo a campo, ao vivo vence e o
        // salvo preenche o que a fonte não entregou nesta sync.
        indicators: mergeIndicators(live?.indicators, asset?.indicators),
      };
    });
  }, [allSymbols, assets, fetched, portfolioSymbols, watchlist]);

  const rankings = useMemo(() => rankQuotes(quotes), [quotes]);
  const distribution = useMemo(() => portfolioDistribution(assets), [assets]);
  const alerts = useMemo(
    () => buildMarketAlerts(quotes, dividends, today),
    [quotes, dividends, today],
  );
  const compareColumns = useMemo(
    () => buildCompareColumns(compare, quotes, dividends, today),
    [compare, quotes, dividends, today],
  );

  async function persistWatchlist(next: string[]) {
    setWatchlist(next);
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      await portfolioService.updateProfileSettings(uid, { watchlist: next });
    } catch {
      setNotice('Não consegui salvar a watchlist agora — tente de novo.');
    }
  }

  function addTicker() {
    const t = normalizeTicker(newTicker);
    if (!t) {
      setNotice('Ticker inválido — confira o código (ex.: PETR4, MXRF11).');
      return;
    }
    setNotice(null);
    setNewTicker('');
    if (!watchlist.includes(t)) void persistWatchlist(toggleWatchlist(watchlist, t));
  }

  const rankingBlock = (
    label: string,
    items: MarketQuote[],
    metric: (q: MarketQuote) => string,
    empty: string,
  ) => (
    <div>
      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">
        {label}
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-zinc-500">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((q) => (
            <li key={q.symbol} className="flex items-center justify-between text-sm">
              <span className="font-bold text-white">
                {q.symbol}
                <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-zinc-500">
                  {q.inPortfolio ? 'carteira' : 'watchlist'}
                </span>
              </span>
              <span
                className={
                  q.changePercent != null && q.changePercent < 0
                    ? 'text-red-400 font-bold'
                    : 'text-emerald-400 font-bold'
                }
              >
                {metric(q)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const compareRows: { label: string; value: (c: (typeof compareColumns)[number]) => string }[] = [
    { label: 'Preço', value: (c) => (c.price != null ? formatBRL(c.price) : 'sem dado') },
    { label: 'Variação do dia', value: (c) => pct(c.changePercent) },
    { label: 'P/L', value: (c) => num(c.pl) },
    { label: 'P/VP', value: (c) => num(c.pvp) },
    { label: 'DY (fonte)', value: (c) => pctRate(c.dy) },
    { label: 'ROE', value: (c) => pctRate(c.roe) },
    { label: 'Setor', value: (c) => c.sector ?? 'sem dado' },
    {
      label: 'Proventos 12m por cota (registrados)',
      value: (c) =>
        c.dividends12mPerShare != null ? formatBRL(c.dividends12mPerShare) : 'sem dado',
    },
    {
      label: 'Próximo provento',
      value: (c) => (c.nextDividendDate ? formatDateOnly(c.nextDividendDate) : 'sem dado'),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
          <LineChart className="text-emerald-500" /> Mercado
        </h2>
        <p className="text-xs text-zinc-500 mt-1">
          Índices, rankings da sua carteira + watchlist, comparador e alertas.
          Dados factuais da fonte — sem recomendação de compra ou venda.
          {loading ? ' Atualizando…' : ''}
        </p>
      </div>

      <SubTabs
        tabs={[
          { id: 'geral', label: 'Visão geral' },
          { id: 'rankings', label: 'Rankings e favoritos' },
          { id: 'comparador', label: 'Comparador' },
          { id: 'distribuicao', label: 'Distribuição' },
        ]}
        active={section}
        onChange={setSection}
      />

      {/* Índices */}
      {section === 'geral' && (<>
      <section className={card}>
        <p className={title}>
          <TrendingUp size={14} className="text-emerald-500" /> Índices e câmbio
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          {(indices.length
            ? indices
            : [
                { id: 'ibovespa', label: 'Ibovespa', value: null, changePercent: null, updatedAt: null, unavailableReason: loading ? 'Carregando…' : 'Indisponível na fonte no momento.' },
                { id: 'ifix', label: 'IFIX', value: null, changePercent: null, updatedAt: null, unavailableReason: loading ? 'Carregando…' : 'Indisponível na fonte no momento.' },
                { id: 'dolar', label: 'Dólar (USD/BRL)', value: null, changePercent: null, updatedAt: null, unavailableReason: loading ? 'Carregando…' : 'Indisponível na fonte no momento.' },
              ] as MarketIndex[]
          ).map((idx) => (
            <div key={idx.id} className="bg-white/5 rounded-2xl p-4 border border-white/5">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
                {idx.label}
              </p>
              {idx.value != null ? (
                <>
                  <p className="text-xl font-black text-white mt-1">
                    {idx.id === 'dolar' ? formatBRL4(idx.value) : formatNumber2(idx.value)}
                  </p>
                  <p
                    className={
                      idx.changePercent != null && idx.changePercent < 0
                        ? 'text-red-400 text-sm font-bold'
                        : 'text-emerald-400 text-sm font-bold'
                    }
                  >
                    {pct(idx.changePercent)}
                  </p>
                  {idx.updatedAt && (
                    <p className="text-[10px] text-zinc-500 mt-1">
                      {idx.id === 'dolar' ? 'PTAX venda · último fechamento ' : 'Último fechamento '}
                      {formatDateOnly(idx.updatedAt)}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-zinc-500 mt-2">
                  {idx.unavailableReason ?? 'Indisponível na fonte no momento.'}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Alertas */}
      <section className={card}>
        <p className={title}>
          <Bell size={14} className="text-emerald-500" /> Alertas
        </p>
        {alerts.length === 0 ? (
          <p className="text-xs text-zinc-500 mt-3">
            Nenhum provento nos próximos 15 dias nem variação acima de 3% hoje
            nos ativos acompanhados.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {alerts.map((a) => (
              <li key={a.id} className="bg-white/5 rounded-2xl p-3 border border-white/5">
                <p className="text-sm font-bold text-white">{a.title}</p>
                <p className="text-xs text-zinc-400">{a.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      </>)}

      {/* Rankings + Watchlist */}
      {section === 'rankings' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className={card}>
          <p className={title}>
            <TrendingUp size={14} className="text-emerald-500" /> Rankings (carteira + watchlist)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mt-4">
            {rankingBlock('Maiores altas', rankings.gainers, (q) => pct(q.changePercent), 'Sem altas com dado hoje.')}
            {rankingBlock('Maiores baixas', rankings.losers, (q) => pct(q.changePercent), 'Sem baixas com dado hoje.')}
            {rankingBlock(
              'Mais negociados',
              rankings.mostTraded,
              (q) => (q.volume != null ? q.volume.toLocaleString('pt-BR') : 'sem dado'),
              'Sem volume na fonte hoje.',
            )}
          </div>
          {(rankings.withoutChange > 0 || rankings.withoutVolume > 0) && (
            <p className="text-[11px] text-zinc-500 mt-4">
              Fora do ranking por falta de dado na fonte: {rankings.withoutChange} sem
              variação, {rankings.withoutVolume} sem volume.
            </p>
          )}
        </section>

        <section className={card}>
          <p className={title}>
            <Star size={14} className="text-emerald-500" /> Watchlist (favoritos)
          </p>
          <div className="flex gap-2 mt-4">
            <input
              value={newTicker}
              onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && addTicker()}
              placeholder="Ticker (ex.: VALE3)"
              className="flex-1 bg-black/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
            />
            <button
              onClick={addTicker}
              className="bg-emerald-500 text-black font-black px-5 rounded-xl hover:bg-emerald-400 text-[10px] uppercase tracking-widest"
            >
              Adicionar
            </button>
          </div>
          {notice && <p className="text-xs text-amber-400 mt-2">{notice}</p>}
          {watchlist.length === 0 ? (
            <p className="text-xs text-zinc-500 mt-3">
              Nenhum favorito ainda. Adicione tickers para acompanhar preço,
              variação e entrar nos rankings/comparador.
            </p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {watchlist.map((symbol) => {
                const q = quotes.find((x) => x.symbol === symbol);
                return (
                  <li key={symbol} className="flex items-center justify-between text-sm">
                    <span className="font-bold text-white">
                      {symbol}
                      {q?.price != null && (
                        <span className="ml-2 text-zinc-400 font-medium">
                          {formatBRL(q.price)} · {pct(q.changePercent)}
                        </span>
                      )}
                    </span>
                    <button
                      onClick={() => void persistWatchlist(toggleWatchlist(watchlist, symbol))}
                      className="text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:text-red-400"
                    >
                      Remover
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-[11px] text-zinc-500 mt-3">
            Favoritos ficam salvos no seu perfil e aparecem em qualquer aparelho.
          </p>
        </section>
      </div>

      )}

      {/* Comparador */}
      {section === 'comparador' && (
      <section className={card}>
        <p className={title}>
          <GitCompareArrows size={14} className="text-emerald-500" /> Comparador (até {MAX_COMPARE} ativos)
        </p>
        <div className="flex flex-wrap gap-2 mt-4">
          {allSymbols.map((symbol) => (
            <button
              key={symbol}
              onClick={() => setCompare((cur) => toggleCompare(cur, symbol))}
              className={`px-3 py-1.5 rounded-full text-xs font-black tracking-wider border transition-all ${
                compare.includes(symbol)
                  ? 'bg-emerald-500 text-black border-emerald-500'
                  : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
              }`}
            >
              {symbol}
            </button>
          ))}
        </div>
        {compareColumns.length === 0 ? (
          <p className="text-xs text-zinc-500 mt-3">
            Selecione até {MAX_COMPARE} ativos da carteira/watchlist para ver
            indicadores e proventos lado a lado.
          </p>
        ) : (
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-sm min-w-[480px]">
              <thead>
                <tr className="text-left text-zinc-500 text-[10px] uppercase tracking-widest">
                  <th className="py-2 pr-4">Indicador</th>
                  {compareColumns.map((c) => (
                    <th key={c.symbol} className="py-2 pr-4 text-white">
                      {c.symbol}
                      {c.inPortfolio ? ' · carteira' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {compareRows.map((row) => (
                  <tr key={row.label} className="border-t border-white/5">
                    <td className="py-2 pr-4 text-zinc-400">{row.label}</td>
                    {compareColumns.map((c) => (
                      <td key={c.symbol} className="py-2 pr-4 font-bold text-white">
                        {row.value(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-zinc-500 mt-3">
          Comparação factual de indicadores — não é recomendação. “Sem dado”
          significa que a fonte não entregou o campo.
        </p>
      </section>

      )}

      {/* Distribuição */}
      {section === 'distribuicao' && (<>
      <section className={card}>
        <p className={title}>
          <PieChart size={14} className="text-emerald-500" /> Distribuição da carteira
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-4">
          {[
            { label: 'Por categoria', slices: distribution.byCategory },
            { label: 'Por setor', slices: distribution.bySector },
          ].map((group) => (
            <div key={group.label}>
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">
                {group.label}
              </p>
              {group.slices.length === 0 ? (
                <p className="text-xs text-zinc-500">Sem posições com valor para distribuir.</p>
              ) : (
                <ul className="space-y-2">
                  {group.slices.map((s) => (
                    <li key={s.label}>
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-300">
                          {s.label} <span className="text-zinc-500">({s.count})</span>
                        </span>
                        <span className="font-bold text-white">
                          {formatPct2(s.pct)} · {formatBRL(s.value)}
                        </span>
                      </div>
                      <div className="h-1.5 bg-white/5 rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.min(100, s.pct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        {distribution.sectorCoveragePct < 100 && (
          <p className="text-[11px] text-zinc-500 mt-4">
            Setor conhecido para {formatPct2(distribution.sectorCoveragePct)} do
            patrimônio — o restante aparece como “Sem dado de setor” (fora do
            mapa local e sem setor na fonte).
          </p>
        )}
      </section>

      {/* Calendário / educação B3 */}
      <section className={card}>
        <p className={title}>
          <CalendarDays size={14} className="text-emerald-500" /> Calendário e educação (B3 oficial)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          {B3_OFFICIAL_LINKS.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white/5 rounded-2xl p-4 border border-white/5 hover:border-emerald-500/40 transition-all group"
            >
              <p className="text-sm font-bold text-white flex items-center gap-2">
                {link.label}
                <ExternalLink size={14} className="text-emerald-500 group-hover:translate-x-0.5 transition-transform" />
              </p>
              <p className="text-xs text-zinc-400 mt-1">{link.description}</p>
            </a>
          ))}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3 flex items-center gap-1.5">
          <TrendingDown size={12} /> Confira feriados e horários sempre na fonte
          oficial da B3 antes de operar.
        </p>
      </section>
      </>)}
    </div>
  );
};
