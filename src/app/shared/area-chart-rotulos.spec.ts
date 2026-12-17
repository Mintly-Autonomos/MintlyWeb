import { TestBed } from '@angular/core/testing';
import { AreaChartComponent } from './area-chart.component';

/** Reunião 07/12: rótulos do eixo e legendas dos pontos se sobrepunham na Projeção de caixa. */
describe('Gráfico de área: rótulos sem sobreposição', () => {
  function montar(n: number, dots: { atLabel: string; caption: string }[] = []) {
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof ResizeObserver;
    const fixture = TestBed.createComponent(AreaChartComponent);
    const c = fixture.componentInstance;
    c.data = Array.from({ length: n }, (_, i) => ({
      d: `${String(i + 1).padStart(2, '0')} de jan`,
      v: 1000 - i * 10,
    }));
    c.categoryKey = 'd';
    c.series = [{ key: 'v', name: 'Saldo', color: 'blue' }];
    c.dots = dots.map((x) => ({ ...x, key: 'v', color: 'red' }));
    fixture.detectChanges();
    const textos = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('svg text')).map((t) => ({
        txt: (t.textContent ?? '').trim(),
        x: Number(t.getAttribute('x')),
        y: Number(t.getAttribute('y')),
      }));
    return { textos };
  }

  it('o eixo mostra o último dia e nenhum rótulo encosta no vizinho', () => {
    const { textos } = montar(31);
    const eixo = textos()
      .filter((t) => / de jan$/.test(t.txt))
      .sort((a, b) => a.x - b.x);
    expect(eixo.at(-1)!.txt).toBe('31 de jan');
    const largura = '31 de jan'.length * 11 * 0.56;
    for (let i = 1; i < eixo.length; i++)
      expect(eixo[i].x - eixo[i - 1].x).toBeGreaterThan(largura);
  });

  it('duas legendas de pontos vizinhos ficam em alturas diferentes', () => {
    const { textos } = montar(31, [
      { atLabel: '10 de jan', caption: 'Aluguel R$ 8.000,00' },
      { atLabel: '11 de jan', caption: 'menor saldo ~R$ 1.000,00 em 11/01' },
    ]);
    const a = textos().find((t) => t.txt.startsWith('Aluguel'))!;
    const b = textos().find((t) => t.txt.startsWith('menor saldo'))!;
    expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(12);
  });
});
