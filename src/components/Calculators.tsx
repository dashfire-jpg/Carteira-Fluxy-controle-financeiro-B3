import React, { useMemo, useState } from 'react';
import { Calculator, Info } from 'lucide-react';
import { Asset } from '../types';
import { formatBRL, formatPct2 } from '../lib/utils';
import {
  simulateAveragePrice, qtyForAmount, quickSimulations,
} from '../lib/averagePrice';
import { SubTabs } from './SubTabs';

// Calculadora de preço médio: "comprei a R$ 9, hoje custa R$ 7 — quanto
// cai meu preço médio se eu comprar mais X?" Só matemática, sem
// recomendação de compra/venda (trava CVM).
const parse = (s: string) => {
  const v = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const fmtQty = (v: number) =>
  v.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const inputCls =
  'w-full bg-zinc-950/60 border border-white/10 rounded-xl px-4 py-3 text-white text-base font-semibold tabular-nums focus:outline-none focus:border-emerald-500/60';
const labelCls = 'block text-xs font-semibold text-zinc-400 mb-1.5';
const cardCls = 'bg-zinc-900/40 border border-white/10 rounded-2xl p-5';

export const Calculators: React.FC<{ assets: Asset[] }> = ({ assets }) => {
  const positions = useMemo(
    () => assets.filter((a) => a.quantity > 0).sort((a, b) => a.symbol.localeCompare(b.symbol)),
    [assets],
  );
  const [tab, setTab] = useState<'pm'>('pm');
  const [symbol, setSymbol] = useState<string>('');
  const [qtyStr, setQtyStr] = useState('');
  const [avgStr, setAvgStr] = useState('');
  const [marketStr, setMarketStr] = useState('');
  const [buyPriceStr, setBuyPriceStr] = useState('');
  const [mode, setMode] = useState<'qty' | 'amount'>('qty');
  const [buyQtyStr, setBuyQtyStr] = useState('');
  const [amountStr, setAmountStr] = useState('');

  const pick = (sym: string) => {
    setSymbol(sym);
    const a = positions.find((p) => p.symbol === sym);
    if (!a) return;
    setQtyStr(String(a.quantity));
    setAvgStr(a.averagePrice.toFixed(2).replace('.', ','));
    const price = a.currentPrice > 0 && !a.quoteMissing ? a.currentPrice : a.averagePrice;
    setMarketStr(price.toFixed(2).replace('.', ','));
    setBuyPriceStr(price.toFixed(2).replace('.', ','));
  };

  const currentQty = parse(qtyStr);
  const currentAvg = parse(avgStr);
  const marketPrice = parse(marketStr);
  const buyPrice = parse(buyPriceStr) || marketPrice;
  const buyQty = mode === 'qty' ? parse(buyQtyStr) : qtyForAmount(parse(amountStr), buyPrice);
  const r = simulateAveragePrice({ currentQty, currentAvg, buyQty, buyPrice, marketPrice });
  const quick = quickSimulations({ currentQty, currentAvg, buyPrice, marketPrice });
  const ready = currentQty > 0 && currentAvg > 0 && buyPrice > 0;

  const out = (label: string, value: string, sub?: string, accent = false) => (
    <div className={cardCls}>
      <p className="text-xs font-semibold text-zinc-500">{label}</p>
      <p className={`text-xl md:text-2xl font-bold tabular-nums mt-1 ${accent ? 'text-emerald-400' : 'text-white'}`}>{value}</p>
      {sub && <p className="text-xs text-zinc-500 mt-1">{sub}</p>}
    </div>
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
          <Calculator className="text-emerald-500" /> Calculadoras
        </h1>
        <p className="text-sm text-zinc-500 mt-1">
          Simule antes de decidir: quanto seu preço médio muda conforme a quantidade do aporte.
        </p>
      </header>

      <SubTabs tabs={[{ id: 'pm', label: 'Preço médio' }]} active={tab} onChange={setTab} />

      <section className={cardCls}>
        <h2 className="text-base font-bold text-white mb-4">Sua posição hoje</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className={labelCls} htmlFor="calc-ativo">Ativo da carteira</label>
            <select id="calc-ativo" className={inputCls} value={symbol} onChange={(e) => pick(e.target.value)}>
              <option value="">Manual (digitar abaixo)</option>
              {positions.map((a) => (
                <option key={a.id} value={a.symbol}>
                  {a.symbol} — {fmtQty(a.quantity)} un · PM {formatBRL(a.averagePrice)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="calc-qtd">Quantidade atual</label>
            <input id="calc-qtd" inputMode="decimal" className={inputCls} value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value)} placeholder="Ex.: 100" />
          </div>
          <div>
            <label className={labelCls} htmlFor="calc-pm">Preço médio atual (R$)</label>
            <input id="calc-pm" inputMode="decimal" className={inputCls} value={avgStr}
              onChange={(e) => setAvgStr(e.target.value)} placeholder="Ex.: 9,00" />
          </div>
          <div>
            <label className={labelCls} htmlFor="calc-mercado">Preço de hoje (R$)</label>
            <input id="calc-mercado" inputMode="decimal" className={inputCls} value={marketStr}
              onChange={(e) => { setMarketStr(e.target.value); if (!buyPriceStr) setBuyPriceStr(e.target.value); }}
              placeholder="Ex.: 7,00" />
          </div>
        </div>
        {symbol && positions.find((p) => p.symbol === symbol)?.quoteMissing && (
          <p className="text-xs text-amber-400 mt-3">
            Sem cotação recente deste ativo: o preço de hoje foi preenchido com seu preço médio — ajuste manualmente.
          </p>
        )}
      </section>

      <section className={cardCls}>
        <h2 className="text-base font-bold text-white mb-4">Aporte que você está pensando</h2>
        <div className="flex gap-2 mb-4">
          {([['qty', 'Por quantidade'], ['amount', 'Por valor em R$']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setMode(id)}
              className={`px-4 py-2 rounded-full text-sm font-semibold border ${mode === id ? 'bg-emerald-500 text-black border-emerald-500' : 'bg-white/5 text-zinc-400 border-white/10'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {mode === 'qty' ? (
            <div>
              <label className={labelCls} htmlFor="calc-comprar">Quantidade a comprar</label>
              <input id="calc-comprar" inputMode="decimal" className={inputCls} value={buyQtyStr}
                onChange={(e) => setBuyQtyStr(e.target.value)} placeholder="Ex.: 100" />
            </div>
          ) : (
            <div>
              <label className={labelCls} htmlFor="calc-valor">Valor a investir (R$)</label>
              <input id="calc-valor" inputMode="decimal" className={inputCls} value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)} placeholder="Ex.: 700,00" />
              {buyPrice > 0 && parse(amountStr) > 0 && (
                <p className="text-xs text-zinc-500 mt-1.5">
                  = {fmtQty(buyQty)} un inteiras a {formatBRL(buyPrice)} ({formatBRL(r.aporte)}; sobra {formatBRL(parse(amountStr) - r.aporte)})
                </p>
              )}
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="calc-preco">Preço de compra (R$)</label>
            <input id="calc-preco" inputMode="decimal" className={inputCls} value={buyPriceStr}
              onChange={(e) => setBuyPriceStr(e.target.value)} placeholder="Ex.: 7,00" />
          </div>
          <div className="flex items-end">
            <p className="text-sm text-zinc-400 pb-3">
              Custo do aporte: <strong className="text-white tabular-nums">{formatBRL(r.aporte)}</strong>
            </p>
          </div>
        </div>
      </section>

      {!ready ? (
        <p className="text-sm text-zinc-500">
          Preencha quantidade, preço médio e preço de hoje — ou escolha um ativo da carteira.
          Exemplo: 100 un com PM de R$ 9,00 e preço de hoje R$ 7,00.
        </p>
      ) : (
        <>
          <section aria-label="Resultado">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {out('Novo preço médio', formatBRL(r.newAvg),
                r.reduction > 0
                  ? `Cai ${formatBRL(r.reduction)} (${formatPct2(r.reductionPct)}) vs. ${formatBRL(currentAvg)}`
                  : r.reduction < 0
                    ? `Sobe ${formatBRL(-r.reduction)} (${formatPct2(-r.reductionPct)}) vs. ${formatBRL(currentAvg)}`
                    : 'Sem mudança', true)}
              {out('Quantidade total', `${fmtQty(r.totalQty)} un`, `Eram ${fmtQty(currentQty)} un`)}
              {out('Custo total da posição', formatBRL(r.totalCost), `Era ${formatBRL(r.currentCost)}`)}
              {out('Distância até zerar',
                r.distanceToBreakEvenPct <= 0 ? 'Já no lucro' : `+${formatPct2(r.distanceToBreakEvenPct)}`,
                r.distanceToBreakEvenPct <= 0
                  ? `Preço de hoje ${formatBRL(marketPrice)} ≥ novo PM`
                  : `Preço precisa ir de ${formatBRL(marketPrice)} a ${formatBRL(r.newAvg)}`)}
            </div>
            <p className="text-sm text-zinc-400 mt-4">
              Se vender tudo hoje a {formatBRL(marketPrice)}: resultado de{' '}
              <strong className={`tabular-nums ${r.resultAtMarket >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatBRL(r.resultAtMarket)}
              </strong>{' '}
              (antes de taxas e imposto de renda).
            </p>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-bold text-white mb-1">Simulação rápida</h2>
            <p className="text-xs text-zinc-500 mb-4">
              Comprando a {formatBRL(buyPrice)} — toque numa linha para usar essa quantidade.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-zinc-500 border-b border-white/10">
                    <th className="py-2 pr-3 font-semibold">Aporte</th>
                    <th className="py-2 pr-3 font-semibold">Comprar</th>
                    <th className="py-2 pr-3 font-semibold">Custo</th>
                    <th className="py-2 pr-3 font-semibold">Novo PM</th>
                    <th className="py-2 font-semibold">Redução do PM</th>
                  </tr>
                </thead>
                <tbody>
                  {quick.map((row) => (
                    <tr key={row.label}
                      onClick={() => { setMode('qty'); setBuyQtyStr(String(row.buyQty)); }}
                      className={`border-b border-white/5 cursor-pointer hover:bg-white/5 ${buyQty === row.buyQty ? 'text-emerald-300' : 'text-zinc-300'}`}>
                      <td className="py-2.5 pr-3">{row.label}</td>
                      <td className="py-2.5 pr-3">{fmtQty(row.buyQty)} un</td>
                      <td className="py-2.5 pr-3">{formatBRL(row.aporte)}</td>
                      <td className="py-2.5 pr-3 font-bold">{formatBRL(row.newAvg)}</td>
                      <td className="py-2.5">
                        {row.reduction > 0 ? `−${formatBRL(row.reduction)} (${formatPct2(row.reductionPct)})` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <p className="flex gap-2 text-xs text-zinc-500 leading-relaxed">
        <Info size={14} className="shrink-0 mt-0.5" />
        <span>
          Só matemática: baixar o preço médio aumenta o dinheiro investido no mesmo ativo e não
          garante lucro. Não é recomendação de compra ou venda. Taxas de corretagem/emolumentos
          não entram na conta.
        </span>
      </p>
    </div>
  );
};
