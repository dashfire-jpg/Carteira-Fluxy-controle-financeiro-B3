import React, { useMemo, useState } from 'react';
import { Briefcase, CircleDollarSign, FileDown, Gauge, TrendingUp } from 'lucide-react';
import { Asset, Dividend, Transaction } from '../types';
import { downloadCsv, downloadPdf } from '../lib/pdf';
import { incomeReport, marketReport, monthlyReport, portfolioReport, taxReport } from '../lib/reports';
import { todayInSaoPaulo } from '../lib/ledger';

/**
 * Relatórios PDF (2026-12-12): gerados 100% no navegador, sem servidor
 * e sem custo. IR é o principal — estimativa de apoio, não apuração
 * oficial, não gera DARF (ressalva também dentro do PDF).
 */

const card =
  'bg-zinc-900/50 border border-white/10 rounded-[2rem] p-6 md:p-8 backdrop-blur-2xl text-left w-full hover:border-emerald-500/40 transition-all group';
const label = 'text-[11px] font-black uppercase tracking-widest text-zinc-500';

interface ReportsPanelProps {
  assets: Asset[];
  transactions: Transaction[];
  dividends: Dividend[];
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({ assets, transactions, dividends }) => {
  const currentYear = Number(todayInSaoPaulo().slice(0, 4));
  const [year, setYear] = useState(currentYear - 1);
  const years = useMemo(
    () => [currentYear, currentYear - 1, currentYear - 2, currentYear - 3],
    [currentYear],
  );

  const currentMonth = todayInSaoPaulo().slice(0, 7);
  const reports = [
    {
      id: 'ir',
      icon: Gauge,
      title: `Imposto de Renda — ano-base ${year}`,
      description:
        'Principal: posição em 31/12, proventos por tipo, vendas e imposto estimado mês a mês, DARF informativo e detalhe das vendas. Estimativa de apoio — não é apuração oficial.',
      build: () => taxReport(assets, transactions, dividends, year),
      file: `fluxy-ir-${year}`,
    },
    {
      id: 'carteira',
      icon: Briefcase,
      title: 'Carteira e patrimônio',
      description:
        'Posições com preço médio, preço atual, resultado e % da carteira, totais em centavos e distribuição por tipo e setor.',
      build: () => portfolioReport(assets),
      file: 'fluxy-carteira',
    },
    {
      id: 'proventos',
      icon: CircleDollarSign,
      title: `Proventos ${year}`,
      description:
        'Dividendos, JCP e rendimentos recebidos por mês e por ativo, mais os anunciados a receber já declarados.',
      build: () => incomeReport(dividends, year),
      file: `fluxy-proventos-${year}`,
    },
    {
      id: 'mercado',
      icon: TrendingUp,
      title: 'Mercado e indicadores',
      description:
        'Altas/baixas do dia da carteira e indicadores por ativo (P/L, P/VP, DY, ROE) da última sincronização, sem inventar dado.',
      build: () => marketReport(assets),
      file: 'fluxy-mercado',
    },
    {
      id: 'mensal',
      icon: FileDown,
      title: 'Resumo mensal (mês atual)',
      description:
        'Aportes, vendas, proventos do mês e patrimônio atual, com selo de fonte/data-base/conferência.',
      build: () => monthlyReport(assets, transactions, dividends, currentMonth),
      file: `fluxy-mensal-${currentMonth}`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-5xl font-black text-white tracking-tighter leading-none">
            Relatórios PDF
          </h1>
          <p className="text-sm text-zinc-400 mt-3 max-w-2xl leading-relaxed">
            Gerados na hora, no seu navegador — nenhum dado sai do aparelho para montar o arquivo.
            Totais em centavos, iguais aos das telas.
          </p>
        </div>
        <div>
          <label className={label} htmlFor="report-year">
            Ano-base (IR e proventos)
          </label>
          <select
            id="report-year"
            className="mt-1 block bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500/50"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {reports.map((r) => (
          <div key={r.id} className={card}>
            <div className="flex items-start justify-between gap-3">
              <r.icon className="text-emerald-500 shrink-0" size={26} />
              <span className="flex gap-2">
                <button
                  onClick={() => downloadPdf(r.build(), `${r.file}.pdf`)}
                  className="flex items-center gap-2 bg-emerald-500 text-black font-black px-3 py-2 rounded-xl text-[10px] uppercase tracking-widest hover:bg-emerald-400 transition-all"
                >
                  <FileDown size={14} /> PDF
                </button>
                <button
                  onClick={() => downloadCsv(r.build(), `${r.file}.csv`)}
                  className="flex items-center gap-2 bg-white/10 text-white font-black px-3 py-2 rounded-xl text-[10px] uppercase tracking-widest hover:bg-white/20 transition-all"
                >
                  CSV
                </button>
              </span>
            </div>
            <h2 className="text-lg font-black text-white tracking-tight mt-4">{r.title}</h2>
            <p className="text-sm text-zinc-400 leading-relaxed mt-2">{r.description}</p>
          </div>
        ))}
      </div>

      <p className="text-xs text-zinc-500 leading-relaxed">
        O relatório de IR é uma estimativa de apoio à declaração a partir do seu livro-razão:
        não apura oficialmente, não gera DARF e não substitui contador nem o informe da
        corretora/B3. Confira sempre com a posição oficial.
      </p>
    </div>
  );
};
