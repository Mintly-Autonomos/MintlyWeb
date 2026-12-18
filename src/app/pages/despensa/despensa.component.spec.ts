import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StockUnit } from 'mintly-lib';
import type { PantryReport } from 'mintly-lib';
import { DespensaComponent, mesLocal, variacao } from './despensa.component';
import { EstoqueService } from '../../services/estoque.service';
import { AiService } from '../../services/ai.service';
import { ToastService } from '../../shared/toast.service';

const relatorio = (): PantryReport => ({
  month: mesLocal(0),
  alertDays: 3,
  empty: false,
  indicators: {
    stockValue: 63.5,
    expiringCount: 1,
    expiringValue: 13.5,
    expiredCount: 0,
    expiredValue: 0,
    lowStockCount: 1,
    purchasesMonth: 95,
    purchasesPrevMonth: 50,
    cmvTheoretical: 27,
    cmvReal: 31.5,
    coverageDays: 60,
  },
  cards: [
    {
      kind: 'buyThisWeek',
      items: [
        {
          stockItemId: 'mus',
          name: 'Mussarela',
          unit: StockUnit.Gram,
          qtyOnHand: 1300,
          minQty: 1500,
          dailyUse: 23.333,
          daysLeft: 55,
          suggestQty: 364,
          estimatedCost: 18.17,
        },
      ],
    },
    {
      kind: 'useBeforeExpiry',
      items: [
        {
          lotId: 'l1',
          stockItemId: 'mus',
          name: 'Mussarela',
          unit: StockUnit.Gram,
          qtyRemaining: 300,
          expiresAt: '2026-12-19',
          daysLeft: 2,
          value: 13.5,
          dishes: ['Pizza'],
        },
      ],
    },
    { kind: 'priceUp', items: [] },
    {
      kind: 'wasteMonth',
      value: 4.5,
      prevValue: 0,
      items: [{ stockItemId: 'mus', name: 'Mussarela', value: 4.5 }],
    },
  ],
});

describe('Despensa', () => {
  function montar(dados: PantryReport = relatorio(), textosIa: unknown[] = []) {
    const svc = {
      despensa: vi.fn(() => Promise.resolve(dados)),
      errorMessage: (_e: unknown, f: string) => f,
    };
    const ai = { textosDespensa: vi.fn(() => Promise.resolve(textosIa)) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EstoqueService, useValue: svc },
        { provide: AiService, useValue: ai },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(DespensaComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, svc, ai };
  }

  const pronto = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
    for (let i = 0; i < 3; i++) {
      await f.whenStable();
      await new Promise((r) => setTimeout(r));
      f.detectChanges();
    }
  };

  it('mostra os indicadores com 2 casas e o que saiu fora das vendas', async () => {
    const { fixture, el } = montar();
    await pronto(fixture);
    const txt = (id: string) =>
      el.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s/g, ' ').trim();
    expect(txt('ind-estoque')).toBe('R$ 63,50');
    expect(txt('ind-vencendo')).toBe('R$ 13,50');
    expect(txt('ind-compras')).toBe('R$ 95,00');
    expect(el.textContent).toContain('Dura cerca de 60 dias');
    expect(el.textContent?.replace(/\s/g, ' ')).toContain('R$ 4,50 fora das vendas');
  });

  it('cards com o texto padrão, os itens e "tudo certo" no card sem itens', async () => {
    const { fixture, el } = montar();
    await pronto(fixture);
    const compra = el.querySelector('[data-testid="card-buyThisWeek"]')!.textContent!;
    expect(compra).toContain('1 insumo para comprar esta semana');
    expect(compra).toContain('364 g');
    const vencer = el.querySelector('[data-testid="card-useBeforeExpiry"]')!.textContent!;
    expect(vencer).toContain('Vai em: Pizza');
    expect(el.querySelector('[data-testid="card-priceUp"]')!.textContent).toContain(
      'Preços estáveis',
    );
    expect(el.querySelector('[data-testid="despensa-ia"]')).toBeNull();
  });

  it('texto da IA substitui o padrão (mesma posição e tipo) e ganha o selo', async () => {
    const { fixture, el, ai } = montar(relatorio(), [
      {
        index: 0,
        kind: 'buyThisWeek',
        title: 'Reponha a mussarela',
        description: 'Ela está abaixo do mínimo.',
      },
      { index: 1, kind: 'priceUp', title: 'tipo errado', description: 'ignorado' },
    ]);
    await pronto(fixture);
    expect(ai.textosDespensa).toHaveBeenCalledWith(undefined, expect.any(Array));
    expect(el.querySelector('[data-testid="card-buyThisWeek"]')!.textContent).toContain(
      'Reponha a mussarela',
    );
    expect(el.querySelectorAll('[data-testid="despensa-ia"]')).toHaveLength(1);
    expect(el.textContent).not.toContain('tipo errado');
  });

  it('sem insumo: estado vazio com o atalho, e a IA nem é chamada', async () => {
    const { fixture, el, ai } = montar({ ...relatorio(), empty: true });
    await pronto(fixture);
    expect(el.querySelector('[data-testid="despensa-comecar"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="despensa-indicadores"]')).toBeNull();
    expect(ai.textosDespensa).not.toHaveBeenCalled();
  });

  it('trocar o mês pede os números daquele mês', async () => {
    const { fixture, el, svc } = montar();
    await pronto(fixture);
    const select = el.querySelector('[data-testid="despensa-mes"]') as HTMLSelectElement;
    select.value = mesLocal(-1);
    select.dispatchEvent(new Event('change'));
    await pronto(fixture);
    expect(svc.despensa).toHaveBeenLastCalledWith(mesLocal(-1));
  });

  it('variação das compras sobre o mês anterior', () => {
    expect(variacao(95, 50, '2026-11')).toBe('+90% sobre novembro');
    expect(variacao(50, 50, '2026-11')).toBe('igual a novembro');
    expect(variacao(10, 0, '2026-11')).toBe('sem compras em novembro');
    expect(variacao(0, 0, '2026-11')).toBe('');
  });
});
