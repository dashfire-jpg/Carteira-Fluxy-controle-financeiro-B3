/**
 * Relatórios PDF das funções principais (pedido do Pedro, 2026-12-12):
 * Carteira/patrimônio, Proventos, Imposto de Renda (principal) e
 * Mercado/indicadores. Builders puros sobre os mesmos números das
 * telas (livro-razão + cotações salvas) — o desenho fica em pdf.ts e
 * a geração é 100% no cliente, sem custo de servidor.
 *
 * Regras de honestidade (valem p/ todos):
 * - Totais em centavos, somando valores já arredondados (roundMoney),
 *   iguais aos cards da tela — sem divergir 1 centavo.
 * - Sem cotação = posição pelo custo/última cotação rotulada, lucro
 *   "desconhecido", nunca zero inventado.
 * - IR é ESTIMATIVA de apoio: não é apuração oficial, não gera DARF
 *   e não substitui contador/informe da corretora (camada 1 do tax.ts:
 *   sem compensação de prejuízo acumulado, day trade fora, etc.).
 * - Nenhuma recomendação de compra/venda (trava CVM).
 */

import type { Asset, Dividend, Transaction } from '../types';
import type { ReportDoc, ReportSection } from './pdf';
import { formatBRL, formatDateOnly, formatNumber2, formatPct2, roundMoney } from './utils';
import {
  annualReport,
  dedupeDividends,
  dividendTotal,
  isAnnouncedStatus,
  isReceivedStatus,
  monthlyTaxHistory,
  realizedSales,
  type AssetTypeMap,
} from './ledger';
import { sectorFor } from './market';

const seal = (dataBase: string) =>
  `Fonte: livro-razão do Fluxy + cotações salvas · Data-base: ${dataBase} · Conferência: não verificada nesta geração — confira com a posição oficial da B3/corretora.`;

const FOOTER =
  'Fluxy - relatório gerado dos seus dados no app (livro-razão e cotações salvas). Confira com a posição oficial da B3/corretora. Não é recomendação de investimento.';

function generatedAtLabel(now: Date): string {
  return now.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const qty = (n: number) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const signedBRL = (n: number) => `${n < 0 ? '-' : ''}${formatBRL(Math.abs(n))}`;
const monthLabel = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('pt-BR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });

function assetTypesOf(assets: Asset[]): AssetTypeMap {
  const map: AssetTypeMap = {};
  for (const a of assets) map[a.symbol.toUpperCase()] = a.type;
  return map;
}

// ---------------------------------------------------------------------------
// Carteira / patrimônio
// ---------------------------------------------------------------------------

export function portfolioReport(assets: Asset[], now = new Date()): ReportDoc {
  const held = assets
    .filter((a) => a.quantity > 0)
    .map((a) => {
      const cost = roundMoney(a.quantity * a.averagePrice);
      const value = roundMoney(a.quantity * a.currentPrice);
      return { asset: a, cost, value, result: roundMoney(value - cost) };
    })
    .sort((x, y) => y.value - x.value);
  const totalCost = roundMoney(held.reduce((s, r) => s + r.cost, 0));
  const totalValue = roundMoney(held.reduce((s, r) => s + r.value, 0));
  const totalResult = roundMoney(totalValue - totalCost);
  const totalDividends = roundMoney(
    held.reduce((s, r) => s + (r.asset.totalDividends ?? 0), 0),
  );
  const missingQuote = held.filter((r) => r.asset.quoteMissing);

  const byType = new Map<string, { count: number; value: number }>();
  const bySector = new Map<string, { count: number; value: number }>();
  for (const r of held) {
    const type = r.asset.type === 'FII' ? 'FIIs/FIAGRO' : 'Ações';
    const t = byType.get(type) ?? { count: 0, value: 0 };
    t.count += 1;
    t.value = roundMoney(t.value + r.value);
    byType.set(type, t);
    const sector = sectorFor(r.asset.symbol, r.asset.sector) ?? 'Sem dado de setor';
    const s = bySector.get(sector) ?? { count: 0, value: 0 };
    s.count += 1;
    s.value = roundMoney(s.value + r.value);
    bySector.set(sector, s);
  }
  const pct = (v: number) => (totalValue > 0 ? formatPct2((v / totalValue) * 100) : '—');

  const sections: ReportSection[] = [
    {
      heading: 'Resumo',
      paragraphs: [
        `Patrimônio atual: ${formatBRL(totalValue)} · Total investido (custo): ${formatBRL(totalCost)} · ` +
          `Resultado: ${signedBRL(totalResult)}${totalCost > 0 ? ` (${formatPct2((totalResult / totalCost) * 100)})` : ''} · ` +
          `Proventos recebidos registrados: ${formatBRL(totalDividends)} · ${held.length} ativo(s) em carteira.`,
        ...(missingQuote.length > 0
          ? [
              `Atenção: ${missingQuote.length} ativo(s) sem cotação nova na última sincronização ` +
                `(${missingQuote.map((r) => r.asset.symbol).join(', ')}) - posição pela última cotação salva/custo, ` +
                'resultado dessas linhas é referência, não preço de mercado.',
            ]
          : []),
      ],
    },
    {
      heading: 'Posições',
      table: {
        columns: [
          { header: 'Ativo', width: 0.13 },
          { header: 'Qtd.', width: 0.1, align: 'right' },
          { header: 'Preço médio', width: 0.14, align: 'right' },
          { header: 'Preço atual', width: 0.14, align: 'right' },
          { header: 'Posição', width: 0.16, align: 'right' },
          { header: 'Resultado', width: 0.16, align: 'right' },
          { header: '% carteira', width: 0.1, align: 'right' },
          { header: 'Proventos', width: 0.12, align: 'right' },
        ],
        rows: held.map((r) => [
          r.asset.symbol + (r.asset.quoteMissing ? ' *' : ''),
          qty(r.asset.quantity),
          formatBRL(r.asset.averagePrice),
          formatBRL(r.asset.currentPrice),
          formatBRL(r.value),
          signedBRL(r.result),
          pct(r.value),
          formatBRL(r.asset.totalDividends ?? 0),
        ]),
        totalRow: [
          'TOTAL',
          '',
          '',
          '',
          formatBRL(totalValue),
          signedBRL(totalResult),
          totalValue > 0 ? '100,00%' : '—',
          formatBRL(totalDividends),
        ],
        emptyText: 'Nenhuma posição registrada. Importe da B3 ou lance uma compra.',
      },
      notes: missingQuote.length
        ? ['* Sem cotação nova na última sincronização: preço de referência (última cotação salva/custo).']
        : [],
    },
    {
      heading: 'Distribuição',
      table: {
        columns: [
          { header: 'Grupo', width: 0.55 },
          { header: 'Ativos', width: 0.15, align: 'right' },
          { header: 'Valor', width: 0.18, align: 'right' },
          { header: '%', width: 0.12, align: 'right' },
        ],
        rows: [
          ...[...byType.entries()].map(([label, v]) => [
            label,
            String(v.count),
            formatBRL(v.value),
            pct(v.value),
          ]),
          ...[...bySector.entries()]
            .sort((a, b) => b[1].value - a[1].value)
            .map(([label, v]) => [`Setor: ${label}`, String(v.count), formatBRL(v.value), pct(v.value)]),
        ],
        emptyText: 'Sem posições para distribuir.',
      },
    },
  ];

  return {
    title: 'Relatório da carteira',
    subtitle: 'Patrimônio, posições e distribuição pelas cotações salvas na última sincronização.',
    generatedAt: generatedAtLabel(now),
    seal: seal('última sincronização de preços'),
    sections,
    footerNote: FOOTER,
  };
}

// ---------------------------------------------------------------------------
// Proventos / dividendos
// ---------------------------------------------------------------------------

export function incomeReport(dividends: Dividend[], year: number, now = new Date()): ReportDoc {
  const received = dedupeDividends(dividends.filter((d) => isReceivedStatus(d.status)))
    .filter((d) => d.date.slice(0, 4) === String(year))
    .sort((a, b) => a.date.localeCompare(b.date));
  const announced = dedupeDividends(dividends.filter((d) => isAnnouncedStatus(d.status)))
    .filter((d) => d.date >= now.toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalReceived = roundMoney(received.reduce((s, d) => s + dividendTotal(d), 0));
  const byMonth = new Map<string, number>();
  const byAsset = new Map<string, { dividendos: number; jcp: number; rendimentos: number; total: number }>();
  for (const d of received) {
    const amount = roundMoney(dividendTotal(d));
    byMonth.set(d.date.slice(0, 7), roundMoney((byMonth.get(d.date.slice(0, 7)) ?? 0) + amount));
    const line = byAsset.get(d.symbol) ?? { dividendos: 0, jcp: 0, rendimentos: 0, total: 0 };
    if (d.type === 'JCP') line.jcp = roundMoney(line.jcp + amount);
    else if (d.type === 'RENDIMENTO') line.rendimentos = roundMoney(line.rendimentos + amount);
    else line.dividendos = roundMoney(line.dividendos + amount);
    line.total = roundMoney(line.total + amount);
    byAsset.set(d.symbol, line);
  }
  const monthsWithIncome = byMonth.size;
  const typeLabel = (t: string) =>
    t === 'JCP' ? 'JCP' : t === 'RENDIMENTO' ? 'Rendimento FII' : 'Dividendo';

  return {
    title: `Relatório de proventos ${year}`,
    subtitle: 'Dividendos, JCP e rendimentos de FII recebidos (data de pagamento), sem duplicar B3 x fonte de cotações.',
    generatedAt: generatedAtLabel(now),
    seal: seal(`pagamentos de ${year}`),
    sections: [
      {
        heading: 'Resumo',
        paragraphs: [
          `Recebido em ${year}: ${formatBRL(totalReceived)} em ${received.length} pagamento(s)` +
            (monthsWithIncome > 0
              ? ` · média de ${formatBRL(roundMoney(totalReceived / monthsWithIncome))} nos ${monthsWithIncome} mês(es) com provento.`
              : '.'),
          announced.length > 0
            ? `Anunciados a receber: ${formatBRL(roundMoney(announced.reduce((s, d) => s + dividendTotal(d), 0)))} em ${announced.length} pagamento(s) futuro(s) já declarados.`
            : 'Nenhum provento anunciado a receber registrado.',
        ],
      },
      {
        heading: 'Por mês',
        table: {
          columns: [
            { header: 'Mês', width: 0.6 },
            { header: 'Recebido', width: 0.4, align: 'right' },
          ],
          rows: [...byMonth.entries()]
            .sort()
            .map(([month, v]) => [monthLabel(month), formatBRL(v)]),
          totalRow: ['TOTAL', formatBRL(totalReceived)],
          emptyText: `Nenhum provento recebido registrado em ${year}.`,
        },
      },
      {
        heading: 'Por ativo e tipo',
        table: {
          columns: [
            { header: 'Ativo', width: 0.2 },
            { header: 'Dividendos', width: 0.22, align: 'right' },
            { header: 'JCP', width: 0.18, align: 'right' },
            { header: 'Rend. FII', width: 0.2, align: 'right' },
            { header: 'Total', width: 0.2, align: 'right' },
          ],
          rows: [...byAsset.entries()]
            .sort((a, b) => b[1].total - a[1].total)
            .map(([symbol, v]) => [
              symbol,
              formatBRL(v.dividendos),
              formatBRL(v.jcp),
              formatBRL(v.rendimentos),
              formatBRL(v.total),
            ]),
          totalRow: [
            'TOTAL',
            formatBRL(roundMoney([...byAsset.values()].reduce((s, v) => s + v.dividendos, 0))),
            formatBRL(roundMoney([...byAsset.values()].reduce((s, v) => s + v.jcp, 0))),
            formatBRL(roundMoney([...byAsset.values()].reduce((s, v) => s + v.rendimentos, 0))),
            formatBRL(totalReceived),
          ],
          emptyText: 'Sem proventos no ano.',
        },
        notes: [
          'Dividendos de ações: em regra isentos na declaração. JCP: tributado na fonte. Rendimentos de FII: em regra isentos para pessoa física (condições da lei). Confira no informe da corretora.',
        ],
      },
      {
        heading: 'Anunciados a receber',
        table: {
          columns: [
            { header: 'Pagamento', width: 0.2 },
            { header: 'Ativo', width: 0.18 },
            { header: 'Tipo', width: 0.24 },
            { header: 'Valor/cota', width: 0.18, align: 'right' },
            { header: 'Total previsto', width: 0.2, align: 'right' },
          ],
          rows: announced.map((d) => [
            formatDateOnly(d.date),
            d.symbol,
            typeLabel(d.type),
            formatBRL(d.amountPerShare),
            formatBRL(dividendTotal(d)),
          ]),
          emptyText: 'Nenhum provento anunciado com pagamento futuro.',
        },
        notes: ['Valor declarado pela empresa/fundo; pagamento futuro ainda não caiu na conta.'],
      },
    ],
    footerNote: FOOTER,
  };
}

// ---------------------------------------------------------------------------
// Imposto de Renda (principal) — apoio à declaração + vendas/DARF informativo
// ---------------------------------------------------------------------------

export function taxReport(
  assets: Asset[],
  transactions: Transaction[],
  dividends: Dividend[],
  year: number,
  now = new Date(),
): ReportDoc {
  const assetTypes = assetTypesOf(assets);
  const annual = annualReport(transactions, dividends, year);
  const months = monthlyTaxHistory(transactions, assetTypes)
    .filter((m) => m.month.startsWith(String(year)))
    .sort((a, b) => a.month.localeCompare(b.month));
  const sales = realizedSales(transactions, assetTypes)
    .filter((s) => s.month.startsWith(String(year)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalTax = roundMoney(
    months.reduce((s, m) => s + m.stocks.estimatedTax + m.fiis.estimatedTax, 0),
  );
  const totalPositionsCost = roundMoney(annual.positions.reduce((s, p) => s + p.totalCost, 0));
  const classLabel = (c: string) =>
    c === 'FII' ? 'FII' : c === 'ACAO' ? 'Ação' : 'Não suportado';

  // Memória do custo médio: compras até 31/12 por ativo (com taxas).
  const buysBySymbol = new Map<string, { count: number; quantity: number; cost: number }>();
  for (const t of transactions) {
    if (t.type !== 'BUY' || t.date.slice(0, 10) > `${year}-12-31`) continue;
    const symbol = t.symbol.toUpperCase();
    const line = buysBySymbol.get(symbol) ?? { count: 0, quantity: 0, cost: 0 };
    line.count += 1;
    line.quantity += t.quantity;
    line.cost = roundMoney(line.cost + t.quantity * t.price + (t.fees ?? 0));
    buysBySymbol.set(symbol, line);
  }

  const sections: ReportSection[] = [
    {
      heading: 'Capa e escopo',
      paragraphs: [
        `Titular: CPF ***.***.***-** (mascarado por padrão — o Fluxy não guarda seu CPF) · Ano-base: ${year} · Declaração: ${year + 1}.`,
        'Escopo: posição em 31/12 pelo custo de aquisição, proventos pagos no ano, vendas mês a mês por classe ' +
          '(ações swing, FIIs, day trade detectado fora do cálculo) e imposto estimado da camada 1. ' +
          'Fora do escopo: outras corretoras/contas não importadas, opções, BDRs, ETFs, aluguel, ' +
          'compensação de prejuízo acumulado e IRRF — apuração completa é com contador/informe oficial.',
      ],
    },
    {
      heading: 'Leia antes — natureza deste relatório',
      paragraphs: [
        'ESTIMATIVA de apoio à declaração, calculada do seu livro-razão no Fluxy. Não é apuração oficial, ' +
          'não gera DARF e não substitui contador nem o informe de rendimentos da corretora/B3. ' +
          'A responsabilidade de declarar e pagar é sua.',
        'Regras aplicadas (camada 1): ações swing com vendas do mês até R$ 20.000,00 são isentas; acima, ' +
          '15% sobre o lucro líquido do mês. FIIs sem isenção, 20% sobre o lucro do mês, cesta separada. ' +
          'Day trade é detectado e fica FORA do cálculo. Opções, BDRs e ETFs ficam fora. ' +
          'Prejuízo acumulado de meses anteriores NÃO é compensado nesta estimativa, e IRRF da nota não é abatido.',
      ],
    },
    {
      heading: `Posição em 31/12/${year} (Bens e Direitos)`,
      paragraphs: [
        'Declare pelo custo de aquisição (quantidade x preço médio), não pelo preço de mercado. ' +
          'Confira CNPJ e descrição no informe da corretora.',
      ],
      table: {
        columns: [
          { header: 'Ativo', width: 0.18 },
          { header: 'Quantidade', width: 0.2, align: 'right' },
          { header: 'Custo médio', width: 0.24, align: 'right' },
          { header: 'Custo total', width: 0.24, align: 'right' },
          { header: 'Custo real?', width: 0.14, align: 'center' },
        ],
        rows: annual.positions.map((p) => [
          p.symbol,
          qty(p.quantity),
          formatBRL(p.averagePrice),
          formatBRL(p.totalCost),
          annual.costUnknownSymbols.includes(p.symbol) ? 'Referência *' : 'Sim',
        ]),
        totalRow: ['TOTAL', '', '', formatBRL(totalPositionsCost), ''],
        emptyText: `Nenhuma posição registrada em 31/12/${year}.`,
      },
      notes: annual.costUnknownSymbols.length
        ? [
            `* ${annual.costUnknownSymbols.join(', ')}: custo veio de abertura pelo fechamento do consolidado (referência, não custo real). Informe o preço médio da corretora antes de declarar.`,
          ]
        : [],
    },
    {
      heading: `Proventos pagos em ${year} (rendimentos)`,
      table: {
        columns: [
          { header: 'Ativo', width: 0.2 },
          { header: 'Dividendos (isentos)', width: 0.24, align: 'right' },
          { header: 'JCP (fonte)', width: 0.18, align: 'right' },
          { header: 'Rend. FII', width: 0.18, align: 'right' },
          { header: 'Total', width: 0.2, align: 'right' },
        ],
        rows: annual.income.map((l) => [
          l.symbol,
          formatBRL(l.dividends),
          formatBRL(l.jcp),
          formatBRL(l.fiiIncome),
          formatBRL(l.total),
        ]),
        totalRow: [
          'TOTAL',
          formatBRL(annual.incomeTotals.dividends),
          formatBRL(annual.incomeTotals.jcp),
          formatBRL(annual.incomeTotals.fiiIncome),
          formatBRL(annual.incomeTotals.total),
        ],
        emptyText: `Nenhum provento pago registrado em ${year}.`,
      },
    },
    {
      heading: `Vendas e imposto estimado por mês (${year})`,
      table: {
        columns: [
          { header: 'Mês', width: 0.17 },
          { header: 'Ações vendidas', width: 0.17, align: 'right' },
          { header: 'Situação', width: 0.14, align: 'center' },
          { header: 'FIIs vendidos', width: 0.16, align: 'right' },
          { header: 'Resultado ações', width: 0.16, align: 'right' },
          { header: 'Resultado FIIs', width: 0.16, align: 'right' },
          { header: 'Imposto est.', width: 0.14, align: 'right' },
        ],
        rows: months.map((m) => [
          monthLabel(m.month),
          formatBRL(m.stocks.salesTotal),
          m.stocks.salesTotal === 0 ? 'sem venda' : m.stocks.exempt ? 'isento' : 'tributável',
          formatBRL(m.fiis.salesTotal),
          signedBRL(m.stocks.result),
          signedBRL(m.fiis.result),
          formatBRL(m.stocks.estimatedTax + m.fiis.estimatedTax) + (m.incomplete ? ' *' : ''),
        ]),
        totalRow: ['TOTAL DO ANO', '', '', '', '', '', formatBRL(totalTax)],
        emptyText: `Nenhuma venda registrada em ${year}.`,
      },
      notes: [
        ...(months.some((m) => m.incomplete)
          ? ['* Mês com venda sem custo conhecido: resultado/imposto incompletos, nunca inventados.']
          : []),
        ...(months.some((m) => m.dayTrade.detected)
          ? ['Day trade detectado no ano: fora desta estimativa (20%, sem isenção, cesta própria) - apure separadamente.']
          : []),
        ...(months.some((m) => m.unsupported.salesCount > 0)
          ? [
              `Não suportado (fora do cálculo): ${[...new Set(months.flatMap((m) => m.unsupported.symbols))].join(', ')} - opções/BDRs/ETFs têm regra própria.`,
            ]
          : []),
      ],
    },
    {
      heading: 'DARF — apenas informativo',
      paragraphs: [
        totalTax > 0
          ? `Imposto estimado total de ${year}: ${formatBRL(totalTax)} (soma dos meses tributáveis acima). ` +
            'O DARF de renda variável é mensal, em regra com vencimento no último dia útil do mês seguinte ao da venda ' +
            '(código usual 6015 - confira no Sicalc/Receita antes de pagar). Este relatório NÃO gera a guia: ' +
            'apure com contador ou no programa da Receita, abatendo IRRF e prejuízos acumulados quando cabível.'
          : `Nenhum imposto estimado em ${year} por esta camada (vendas isentas, sem lucro tributável ou sem vendas). ` +
            'Isso não dispensa conferir day trade, ativos não suportados e outras corretoras/contas.',
      ],
    },
    {
      heading: `Vendas realizadas em ${year} (detalhe)`,
      table: {
        columns: [
          { header: 'Data', width: 0.13 },
          { header: 'Ativo', width: 0.12 },
          { header: 'Classe', width: 0.13 },
          { header: 'Qtd.', width: 0.1, align: 'right' },
          { header: 'Preço', width: 0.13, align: 'right' },
          { header: 'Bruto', width: 0.15, align: 'right' },
          { header: 'Custo médio', width: 0.14, align: 'right' },
          { header: 'Resultado', width: 0.15, align: 'right' },
        ],
        rows: sales.map((s) => [
          formatDateOnly(s.date),
          s.symbol + (s.dayTradeQuantity > 0 ? ' (DT)' : ''),
          classLabel(s.assetClass),
          qty(s.quantity),
          formatBRL(s.price),
          formatBRL(s.gross),
          s.averageCost == null ? 'sem custo' : formatBRL(s.averageCost),
          s.result == null ? 'incompleto' : signedBRL(s.result),
        ]),
        emptyText: `Nenhuma venda registrada em ${year}.`,
      },
      notes: ['(DT) = parcela day trade detectada, fora do cálculo simplificado.'],
    },
    {
      heading: 'Memória do custo médio (compras até 31/12)',
      table: {
        columns: [
          { header: 'Ativo', width: 0.18 },
          { header: 'Compras', width: 0.14, align: 'right' },
          { header: 'Qtd. comprada', width: 0.2, align: 'right' },
          { header: 'Custo das compras (c/ taxas)', width: 0.28, align: 'right' },
          { header: 'Posição 31/12', width: 0.2, align: 'right' },
        ],
        rows: [...buysBySymbol.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([symbol, v]) => [
            symbol,
            String(v.count),
            qty(v.quantity),
            formatBRL(v.cost),
            qty(annual.positions.find((pos) => pos.symbol === symbol)?.quantity ?? 0),
          ]),
        emptyText: 'Nenhuma compra registrada até 31/12.',
      },
      notes: [
        'Custo médio da posição = custo total das compras (com taxas e custo atribuído de bonificação) dividido pela quantidade, ' +
          'recalculado a cada compra; venda não altera o custo médio. Abertura pelo fechamento do consolidado entra como referência (ver asterisco na posição).',
      ],
    },
    {
      heading: 'Proventos: bruto, líquido e fonte',
      table: {
        columns: [
          { header: 'Tipo', width: 0.3 },
          { header: 'Valor registrado (recebido)', width: 0.3, align: 'right' },
          { header: 'IR retido na fonte', width: 0.2, align: 'right' },
          { header: 'Tratamento usual', width: 0.2 },
        ],
        rows: [
          ['Dividendos', formatBRL(annual.incomeTotals.dividends), 'não consta', 'isento (regra geral)'],
          ['JCP', formatBRL(annual.incomeTotals.jcp), 'não consta *', 'tributado na fonte'],
          ['Rendimentos FII', formatBRL(annual.incomeTotals.fiiIncome), 'não consta', 'isento p/ PF (condições da lei)'],
        ],
        totalRow: ['TOTAL', formatBRL(annual.incomeTotals.total), '', ''],
      },
      notes: [
        '* O livro-razão guarda o valor recebido/registrado; a retenção de IR do JCP não consta aqui — ' +
          'bruto e retido oficiais estão no informe da corretora. Não estime a retenção a partir deste relatório.',
      ],
    },
    {
      heading: 'Anexo — pendências e metodologia',
      paragraphs: [
        'Pendências antes de declarar: (1) conferir posição e custo médio com o informe da corretora/B3; ' +
          '(2) informar preço médio real dos ativos com abertura por referência; (3) apurar day trade e ativos não suportados separadamente; ' +
          '(4) compensar prejuízos acumulados e abater IRRF quando cabível; (5) reunir outras corretoras/contas.',
        'Metodologia: custo médio ponderado com taxas; isenção de ações swing até R$ 20.000,00 vendidos no mês, depois 15% do lucro do mês; ' +
          'FIIs 20% sem isenção, cesta separada; proventos deduplicados B3 x fonte de cotações; venda sem custo conhecido é sinalizada, nunca inventada.',
      ],
    },
    {
      heading: 'Avisos',
      paragraphs: annual.warnings,
    },
  ];

  return {
    title: `Imposto de Renda — ano-base ${year}`,
    subtitle: `Apoio à declaração ${year + 1}: posição em 31/12, proventos, vendas mês a mês e imposto estimado.`,
    generatedAt: generatedAtLabel(now),
    seal: seal(`31/12/${year} (posição) e vendas/proventos de ${year}`),
    sections,
    footerNote:
      'Fluxy - estimativa de apoio ao IR, não é apuração oficial nem gera DARF. Confira com informe da corretora/B3 e contador.',
  };
}

// ---------------------------------------------------------------------------
// Mercado / indicadores (snapshot da carteira)
// ---------------------------------------------------------------------------

export function marketReport(assets: Asset[], now = new Date()): ReportDoc {
  const held = assets.filter((a) => a.quantity > 0);
  const withChange = held
    .filter((a) => a.dayChangePercent != null && Number.isFinite(a.dayChangePercent))
    .sort((a, b) => (b.dayChangePercent ?? 0) - (a.dayChangePercent ?? 0));
  const num = (v: number | null | undefined, suffix = '') =>
    v == null || !Number.isFinite(v) ? 'sem dado' : `${formatNumber2(v)}${suffix}`;

  return {
    title: 'Relatório de mercado',
    subtitle: 'Variação do dia e indicadores dos ativos da carteira, pela última sincronização. Sem recomendação.',
    generatedAt: generatedAtLabel(now),
    seal: seal('última sincronização de preços'),
    sections: [
      {
        heading: 'Maiores altas e baixas do dia (carteira)',
        table: {
          columns: [
            { header: 'Ativo', width: 0.25 },
            { header: 'Preço', width: 0.25, align: 'right' },
            { header: 'Variação dia', width: 0.25, align: 'right' },
            { header: 'Volume', width: 0.25, align: 'right' },
          ],
          rows: [
            ...withChange.slice(0, 5),
            ...withChange.slice(-5).filter((a) => !withChange.slice(0, 5).includes(a)),
          ].map((a) => [
            a.symbol,
            formatBRL(a.currentPrice),
            `${(a.dayChangePercent ?? 0) >= 0 ? '+' : ''}${formatPct2(a.dayChangePercent ?? 0)}`,
            a.dayVolume != null ? qty(a.dayVolume) : 'sem dado',
          ]),
          emptyText: 'Sem variação do dia salva - sincronize os preços.',
        },
      },
      {
        heading: 'Indicadores por ativo',
        table: {
          columns: [
            { header: 'Ativo', width: 0.14 },
            { header: 'Setor', width: 0.26 },
            { header: 'P/L', width: 0.12, align: 'right' },
            { header: 'P/VP', width: 0.12, align: 'right' },
            { header: 'DY fonte', width: 0.14, align: 'right' },
            { header: 'ROE', width: 0.12, align: 'right' },
            { header: 'Preço', width: 0.14, align: 'right' },
          ],
          rows: [...held]
            .sort((a, b) => a.symbol.localeCompare(b.symbol))
            .map((a) => [
              a.symbol,
              sectorFor(a.symbol, a.sector) ?? 'sem dado',
              num(a.indicators?.pl),
              num(a.indicators?.pvp),
              num(a.indicators?.dy, '%'),
              num(a.indicators?.roe, '%'),
              formatBRL(a.currentPrice),
            ]),
          emptyText: 'Nenhum ativo em carteira.',
        },
        notes: [
          '"Sem dado" = a fonte gratuita não entregou o indicador na última sincronização; o Fluxy não inventa número. Indicador não é recomendação de compra ou venda.',
        ],
      },
    ],
    footerNote: FOOTER,
  };
}

// ---------------------------------------------------------------------------
// Resumo mensal (mês corrente ou fechado)
// ---------------------------------------------------------------------------

export function monthlyReport(
  assets: Asset[],
  transactions: Transaction[],
  dividends: Dividend[],
  month: string, // YYYY-MM
  now = new Date(),
): ReportDoc {
  const assetTypes = assetTypesOf(assets);
  const inMonth = (date: string) => date.slice(0, 7) === month;
  const buys = transactions.filter((t) => t.type === 'BUY' && inMonth(t.date));
  const sales = realizedSales(transactions, assetTypes).filter((s) => s.month === month);
  const received = dedupeDividends(
    dividends.filter((d) => isReceivedStatus(d.status) && inMonth(d.date)),
  );
  const aportes = roundMoney(
    buys.reduce((s, t) => s + t.quantity * t.price + (t.fees ?? 0), 0),
  );
  const salesGross = roundMoney(sales.reduce((s, x) => s + x.gross, 0));
  const salesResult = sales.some((x) => x.result == null)
    ? null
    : roundMoney(sales.reduce((s, x) => s + (x.result ?? 0), 0));
  const income = roundMoney(received.reduce((s, d) => s + dividendTotal(d), 0));
  const portfolio = portfolioReport(assets, now);

  return {
    title: `Resumo mensal — ${monthLabel(month)}`,
    subtitle: 'Aportes, vendas, proventos do mês e patrimônio atual.',
    generatedAt: generatedAtLabel(now),
    seal: seal(monthLabel(month)),
    sections: [
      {
        heading: 'Resumo do mês',
        paragraphs: [
          `Aportes (compras com taxas): ${formatBRL(aportes)} em ${buys.length} compra(s) · ` +
            `Vendas: ${formatBRL(salesGross)} em ${sales.length} venda(s)` +
            (salesResult == null
              ? ' · resultado das vendas incompleto (venda sem custo conhecido).'
              : ` · resultado das vendas: ${signedBRL(salesResult)}.`) +
            ` Proventos recebidos: ${formatBRL(income)} em ${received.length} pagamento(s).`,
        ],
      },
      {
        heading: 'Compras do mês',
        table: {
          columns: [
            { header: 'Data', width: 0.18 },
            { header: 'Ativo', width: 0.18 },
            { header: 'Qtd.', width: 0.16, align: 'right' },
            { header: 'Preço', width: 0.2, align: 'right' },
            { header: 'Total c/ taxas', width: 0.28, align: 'right' },
          ],
          rows: buys
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((t) => [
              formatDateOnly(t.date),
              t.symbol,
              qty(t.quantity),
              formatBRL(t.price),
              formatBRL(roundMoney(t.quantity * t.price + (t.fees ?? 0))),
            ]),
          totalRow: ['TOTAL', '', '', '', formatBRL(aportes)],
          emptyText: 'Nenhuma compra no mês.',
        },
      },
      {
        heading: 'Vendas do mês',
        table: {
          columns: [
            { header: 'Data', width: 0.18 },
            { header: 'Ativo', width: 0.18 },
            { header: 'Qtd.', width: 0.14, align: 'right' },
            { header: 'Bruto', width: 0.24, align: 'right' },
            { header: 'Resultado', width: 0.26, align: 'right' },
          ],
          rows: sales.map((s) => [
            formatDateOnly(s.date),
            s.symbol,
            qty(s.quantity),
            formatBRL(s.gross),
            s.result == null ? 'incompleto' : signedBRL(s.result),
          ]),
          totalRow: ['TOTAL', '', '', formatBRL(salesGross), salesResult == null ? 'incompleto' : signedBRL(salesResult)],
          emptyText: 'Nenhuma venda no mês.',
        },
      },
      {
        heading: 'Proventos recebidos no mês',
        table: {
          columns: [
            { header: 'Pagamento', width: 0.2 },
            { header: 'Ativo', width: 0.2 },
            { header: 'Tipo', width: 0.3 },
            { header: 'Total', width: 0.3, align: 'right' },
          ],
          rows: received
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((d) => [
              formatDateOnly(d.date),
              d.symbol,
              d.type === 'JCP' ? 'JCP' : d.type === 'RENDIMENTO' ? 'Rendimento FII' : 'Dividendo',
              formatBRL(dividendTotal(d)),
            ]),
          totalRow: ['TOTAL', '', '', formatBRL(income)],
          emptyText: 'Nenhum provento recebido no mês.',
        },
      },
      ...portfolio.sections.slice(0, 1),
    ],
    footerNote: FOOTER,
  };
}
