// Calculadora de preço médio — só matemática, sem recomendação.
// Novo PM = (qtd atual × PM atual + qtd nova × preço compra) / qtd total.
export interface AveragePriceInput {
  currentQty: number;
  currentAvg: number;
  buyQty: number;
  buyPrice: number;
  /** Preço atual de mercado (p/ distância até zerar); default = buyPrice. */
  marketPrice?: number;
}
export interface AveragePriceResult {
  totalQty: number;
  aporte: number;
  currentCost: number;
  totalCost: number;
  newAvg: number;
  /** PM atual − novo PM (positivo = reduziu). */
  reduction: number;
  reductionPct: number;
  /** Quanto o preço de mercado precisa subir p/ igualar o novo PM (%). */
  distanceToBreakEvenPct: number;
  /** Resultado se vender tudo ao preço de mercado (antes de custos/IR). */
  resultAtMarket: number;
}
const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
export function simulateAveragePrice(input: AveragePriceInput): AveragePriceResult {
  const currentQty = n(input.currentQty);
  const currentAvg = n(input.currentAvg);
  const buyQty = n(input.buyQty);
  const buyPrice = n(input.buyPrice);
  const marketPrice = n(input.marketPrice ?? buyPrice);
  const currentCost = currentQty * currentAvg;
  const aporte = buyQty * buyPrice;
  const totalQty = currentQty + buyQty;
  const totalCost = currentCost + aporte;
  const newAvg = totalQty > 0 ? totalCost / totalQty : 0;
  const reduction = currentAvg - newAvg;
  return {
    totalQty,
    aporte,
    currentCost,
    totalCost,
    newAvg,
    reduction,
    reductionPct: currentAvg > 0 ? (reduction / currentAvg) * 100 : 0,
    distanceToBreakEvenPct:
      marketPrice > 0 ? ((newAvg - marketPrice) / marketPrice) * 100 : 0,
    resultAtMarket: totalQty * marketPrice - totalCost,
  };
}
/** Quantidade inteira que cabe num valor em R$ ao preço dado. */
export function qtyForAmount(amount: number, price: number): number {
  if (!(amount > 0) || !(price > 0)) return 0;
  return Math.floor(amount / price);
}
export interface QuickRow extends AveragePriceResult { label: string; buyQty: number }
export function quickSimulations(
  base: Omit<AveragePriceInput, 'buyQty'>,
): QuickRow[] {
  const pcts = [10, 25, 50, 100, 200];
  const rows: QuickRow[] = [];
  for (const p of pcts) {
    const buyQty = Math.max(1, Math.round((n(base.currentQty) * p) / 100));
    if (rows.some((r) => r.buyQty === buyQty)) continue;
    rows.push({
      label: `+${p}% da posição`,
      buyQty,
      ...simulateAveragePrice({ ...base, buyQty }),
    });
  }
  return rows;
}
