import { TestBed } from '@angular/core/testing';
import { StackedBarsComponent } from './stacked-bars.component';

describe('StackedBarsComponent: tooltip do app (reunião 07/12)', () => {
  it('passar o mouse na coluna mostra o mês, cada parte com a cor e o total', () => {
    const fixture = TestBed.createComponent(StackedBarsComponent);
    fixture.componentRef.setInput('data', [{ mes: 'Nov', salao: 300, delivery: 100 }]);
    fixture.componentRef.setInput('series', [
      { key: 'salao', name: 'Salão', color: 'blue' },
      { key: 'delivery', name: 'Delivery', color: 'green' },
    ]);
    fixture.componentRef.setInput('valueFormatter', (v: number) => `R$ ${v}`);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="stacked-tooltip"]')).toBeNull();

    root.querySelector('[data-testid="coluna-0"]')!.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const tip = root
      .querySelector('[data-testid="stacked-tooltip"]')!
      .textContent!.replace(/\s+/g, ' ');
    expect(tip).toContain('Nov');
    expect(tip).toContain('SalãoR$ 300');
    expect(tip).toContain('DeliveryR$ 100');
    expect(tip).toContain('TotalR$ 400');

    root.querySelector('[data-testid="coluna-0"]')!.dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="stacked-tooltip"]')).toBeNull();
  });

  it('com tooltipFormatter, o tooltip mostra o valor inteiro (R$) e o eixo segue abreviado', () => {
    const fixture = TestBed.createComponent(StackedBarsComponent);
    fixture.componentRef.setInput('data', [{ mes: 'Nov', salao: 1000, delivery: 600 }]);
    fixture.componentRef.setInput('series', [
      { key: 'salao', name: 'Salão', color: 'blue' },
      { key: 'delivery', name: 'Delivery', color: 'green' },
    ]);
    fixture.componentRef.setInput('valueFormatter', (v: number) => `${v / 1000}k`);
    fixture.componentRef.setInput('tooltipFormatter', (v: number) => `R$ ${v},00`);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector('[data-testid="coluna-0"]')!.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    const tip = root.querySelector('[data-testid="stacked-tooltip"]')!.textContent!;
    expect(tip).toContain('R$ 1000,00');
    expect(tip).toContain('R$ 1600,00');
    expect(tip).not.toContain('1.6k');
    expect(root.querySelector('[data-testid="total-0"]')!.textContent).toContain('1.6k');
  });

  it('o tooltip abre para dentro do card: nas primeiras colunas pela esquerda, nas últimas pela direita', () => {
    const fixture = TestBed.createComponent(StackedBarsComponent);
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun'];
    fixture.componentRef.setInput(
      'data',
      meses.map((mes) => ({ mes, salao: 100 })),
    );
    fixture.componentRef.setInput('series', [{ key: 'salao', name: 'Salão', color: 'blue' }]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const classeDoTooltip = (i: number) => {
      root.querySelector(`[data-testid="coluna-${i}"]`)!.dispatchEvent(new Event('mouseenter'));
      fixture.detectChanges();
      return root.querySelector('[data-testid="stacked-tooltip"]')!.className;
    };
    expect(classeDoTooltip(0)).toContain('left-0');
    expect(classeDoTooltip(5)).toContain('right-0');
    expect(classeDoTooltip(3)).toContain('-translate-x-1/2');
  });
});
