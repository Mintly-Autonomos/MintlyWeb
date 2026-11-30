import { TestBed } from '@angular/core/testing';
import { ScatterChartComponent, ScatterPoint } from './scatter-chart.component';

// Reteste 24/11: com 11 pratos, todos com nome (o Uramaki ficava sem rótulo), sem cortar na borda direita.
describe('ScatterChartComponent: rótulos dos pratos', () => {
  it('todo prato tem nome, mesmo com pontos colados; o da borda direita vira para a esquerda', () => {
    const nomes = [
      'Combo 20 peças',
      'Hot roll (10 un)',
      'Uramaki filadélfia',
      'Yakisoba de frango',
      'Sashimi de salmão',
      'Temaki salmão',
      'Missoshiro',
      'Refrigerante',
      'Cerveja',
      'Gyoza',
      'Harumaki',
    ];
    const pontos: ScatterPoint[] = nomes.map((nome, i) => ({
      id: `p${i}`,
      nome,
      categoria: null,
      // Vários pratos quase no mesmo lugar (como Uramaki × Hot roll e Yakisoba × Sashimi no reteste).
      x: i < 4 ? 150 + i : 60 + i * 12,
      y: i < 4 ? 30 + i * 0.3 : 20 + i,
      margemPct: 50,
      grupo: 'estrela',
      grupoLabel: 'Melhores',
      cor: 'var(--success)',
      forma: 'circle',
      rotulo: true,
    }));
    pontos[0] = { ...pontos[0], x: 300 };
    const f = TestBed.createComponent(ScatterChartComponent);
    f.componentInstance.points = pontos;
    f.componentInstance.xMax = 310;
    f.componentInstance.yMin = 0;
    f.componentInstance.yMax = 50;
    f.componentInstance.mediaX = 100;
    f.componentInstance.mediaY = 25;
    f.detectChanges();
    const rotulos = Array.from(
      (f.nativeElement as HTMLElement).querySelectorAll('[data-testid="rotulo-prato"]'),
    );
    expect(rotulos.length).toBe(11);
    expect(rotulos.map((r) => r.textContent?.trim())).toContain('Uramaki filadélfia');
    // Reteste 30/11: cada nome fica mais perto do próprio ponto do que de qualquer outro, e não cobre ponto alheio.
    const c = f.componentInstance as unknown as {
      px(v: number): number;
      py(v: number): number;
    };
    for (const p of pontos) {
      const el = rotulos.find((r) => r.getAttribute('data-prato') === p.id)!;
      const larg = (el.textContent?.trim().length ?? 0) * 5.9;
      const x = Number(el.getAttribute('x'));
      const y = Number(el.getAttribute('y'));
      const anchor = el.getAttribute('text-anchor');
      const x1 = anchor === 'start' ? x : anchor === 'end' ? x - larg : x - larg / 2;
      const dist = (q: ScatterPoint) =>
        Math.hypot(
          Math.max(x1 - c.px(q.x), 0, c.px(q.x) - x1 - larg),
          Math.max(y - 10 - c.py(q.y), 0, c.py(q.y) - y - 2),
        );
      const alheios = pontos.filter((q) => q.id !== p.id && Math.abs(q.x - p.x) > 5);
      for (const q of alheios) expect(dist(q)).toBeGreaterThanOrEqual(dist(p));
    }
    const combo = rotulos.find((r) => r.textContent?.includes('Combo 20'))!;
    expect(combo.getAttribute('text-anchor')).toBe('end');
  });

  // Reteste 30/11 (Hanami): "Sashimi" caía em cima do ponto do Uramaki. Vizinhos próximos: cada nome no seu ponto.
  it('nomes de pratos vizinhos não trocam de lugar', () => {
    const base = (id: string, nome: string, x: number, y: number): ScatterPoint => ({
      id,
      nome,
      categoria: null,
      x,
      y,
      margemPct: 50,
      grupo: 'estrela',
      grupoLabel: 'Melhores',
      cor: 'var(--success)',
      forma: 'circle',
      rotulo: true,
    });
    const pontos = [
      base('combo', 'Combo 20 peças', 300, 45),
      base('hot', 'Hot roll (10 un)', 172, 24),
      base('uramaki', 'Uramaki filadélfia', 160, 26),
      base('yakisoba', 'Yakisoba de frango', 120, 28),
      base('sashimi', 'Sashimi de salmão', 128, 30),
      base('temaki', 'Temaki salmão', 190, 20),
      base('missoshiro', 'Missoshiro', 80, 8),
    ];
    const f = TestBed.createComponent(ScatterChartComponent);
    f.componentInstance.points = pontos;
    f.componentInstance.xMax = 310;
    f.componentInstance.yMin = 0;
    f.componentInstance.yMax = 50;
    f.componentInstance.mediaX = 150;
    f.componentInstance.mediaY = 25;
    f.detectChanges();
    const c = f.componentInstance as unknown as { px(v: number): number; py(v: number): number };
    for (const p of pontos) {
      const el = (f.nativeElement as HTMLElement).querySelector(`[data-prato="${p.id}"]`)!;
      const larg = (el.textContent?.trim().length ?? 0) * 5.9;
      const x = Number(el.getAttribute('x'));
      const y = Number(el.getAttribute('y'));
      const anchor = el.getAttribute('text-anchor');
      const x1 = anchor === 'start' ? x : anchor === 'end' ? x - larg : x - larg / 2;
      const dist = (q: ScatterPoint) =>
        Math.hypot(
          Math.max(x1 - c.px(q.x), 0, c.px(q.x) - x1 - larg),
          Math.max(y - 10 - c.py(q.y), 0, c.py(q.y) - y - 2),
        );
      for (const q of pontos) {
        if (q.id === p.id) continue;
        expect(dist(q), `${p.nome} × ${q.nome}`).toBeGreaterThan(dist(p));
      }
    }
  });
});
