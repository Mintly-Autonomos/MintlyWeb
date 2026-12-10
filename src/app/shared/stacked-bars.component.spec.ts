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
});
