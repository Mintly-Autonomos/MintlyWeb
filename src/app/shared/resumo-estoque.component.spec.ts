import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ResumoEstoqueComponent } from './resumo-estoque.component';
import { EstoqueService } from '../services/estoque.service';

describe('Resumo do estoque (Visão Geral)', () => {
  async function montar(despensa: () => Promise<unknown>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EstoqueService, useValue: { despensa: vi.fn(despensa) } },
      ],
    });
    const fixture = TestBed.createComponent(ResumoEstoqueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('mostra valor parado, vencendo e abaixo do mínimo, com o atalho', async () => {
    const el = await montar(() =>
      Promise.resolve({
        empty: false,
        indicators: { stockValue: 63.5, expiringValue: 13.5, expiredValue: 0, lowStockCount: 2 },
      }),
    );
    const txt = el.textContent!.replace(/\s+/g, ' ');
    expect(txt).toContain('R$ 63,50 parados');
    expect(txt).toContain('R$ 13,50 vencendo');
    expect(txt).toContain('2 insumos abaixo do mínimo');
    expect(el.querySelector('a[href="/despensa"]')).not.toBeNull();
  });

  it('sem estoque ou com erro, não aparece', async () => {
    expect(
      (await montar(() => Promise.resolve({ empty: true }))).querySelector(
        '[data-testid="resumo-estoque-visao"]',
      ),
    ).toBeNull();
    TestBed.resetTestingModule();
    expect(
      (await montar(() => Promise.reject(new Error('x')))).querySelector(
        '[data-testid="resumo-estoque-visao"]',
      ),
    ).toBeNull();
  });
});
