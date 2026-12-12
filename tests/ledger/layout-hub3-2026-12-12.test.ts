import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
const layout = readFileSync('src/components/Layout.tsx','utf8');
const css = readFileSync('src/index.css','utf8');
const dash = readFileSync('src/components/Dashboard.tsx','utf8');
describe('layout estilo HUB3', () => {
  it('bottom nav mobile com Mais', () => { expect(layout).toContain('Bottom nav mobile'); expect(layout).toContain('>Mais</span>'); });
  it('labels amigáveis', () => { for (const l of ['Início','Proventos','Imposto de renda','Relatórios']) expect(layout).toContain(l); });
  it('sem jargão terminal', () => { expect(layout).not.toContain('Acessar Terminal'); expect(dash).not.toContain('COMMAND'); });
  it('tema cards sólidos', () => { expect(css).toContain('#121b2c'); expect(css).toContain('border-radius:1rem'); });
});
