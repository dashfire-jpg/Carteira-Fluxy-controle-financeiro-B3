import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  simulateAveragePrice, qtyForAmount, quickSimulations,
} from '../../src/lib/averagePrice';

describe('calculadora de preço médio (exemplo Pedro: PM 9, hoje 7)', () => {
  it('100 un PM9 + 100 un a 7 = PM 8, redução R$ 1 (11,11%)', () => {
    const r = simulateAveragePrice({ currentQty: 100, currentAvg: 9, buyQty: 100, buyPrice: 7 });
    expect(r.newAvg).toBeCloseTo(8, 10);
    expect(r.reduction).toBeCloseTo(1, 10);
    expect(r.reductionPct).toBeCloseTo(11.1111, 3);
    expect(r.totalQty).toBe(200);
    expect(r.aporte).toBe(700);
    expect(r.totalCost).toBe(1600);
    // zerar: preço precisa subir de 7 para 8 = +14,2857%
    expect(r.distanceToBreakEvenPct).toBeCloseTo(14.2857, 3);
    expect(r.resultAtMarket).toBeCloseTo(-200, 10);
  });
  it('comprar pouco reduz pouco: +10 un a 7', () => {
    const r = simulateAveragePrice({ currentQty: 100, currentAvg: 9, buyQty: 10, buyPrice: 7 });
    expect(r.newAvg).toBeCloseTo(970 / 110, 10);
    expect(r.reductionPct).toBeLessThan(2.1);
  });
  it('valor em R$ vira quantidade inteira', () => {
    expect(qtyForAmount(700, 7)).toBe(100);
    expect(qtyForAmount(705, 7)).toBe(100);
    expect(qtyForAmount(0, 7)).toBe(0);
    expect(qtyForAmount(100, 0)).toBe(0);
  });
  it('simulação rápida +10/+25/+50/+100/+200% crescente', () => {
    const rows = quickSimulations({ currentQty: 100, currentAvg: 9, buyPrice: 7 });
    expect(rows.map((r) => r.buyQty)).toEqual([10, 25, 50, 100, 200]);
    expect(rows[3].newAvg).toBeCloseTo(8, 10);
    for (let i = 1; i < rows.length; i++) expect(rows[i].newAvg).toBeLessThan(rows[i - 1].newAvg);
  });
  it('entradas inválidas não quebram', () => {
    const r = simulateAveragePrice({ currentQty: 0, currentAvg: 0, buyQty: 0, buyPrice: 0 });
    expect(r.newAvg).toBe(0);
    expect(Number.isFinite(r.distanceToBreakEvenPct)).toBe(true);
  });
});

describe('abas por função (13/12)', () => {
  const layout = readFileSync('src/components/Layout.tsx', 'utf8');
  const dash = readFileSync('src/components/Dashboard.tsx', 'utf8');
  const calc = readFileSync('src/components/Calculators.tsx', 'utf8');
  it('Calculadoras na navegação (bottom nav)', () => {
    expect(layout).toContain("id: 'calculadoras', label: 'Calculadoras'");
  });
  it('Início dividido em sub-abas', () => {
    for (const l of ['Resumo', 'Evolução', 'Composição', 'Alertas e IA']) expect(dash).toContain(l);
    expect(dash).toContain("section === 'resumo'");
  });
  it('calculadora sem recomendação (CVM)', () => {
    expect(calc).toContain('Não é recomendação de compra ou venda');
    expect(calc).not.toMatch(/recomendamos comprar|vale a pena comprar/i);
  });
});
