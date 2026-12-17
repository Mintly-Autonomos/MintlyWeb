import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecordStatus, StockMoveKind, StockUnit } from 'mintly-lib';
import type { StockAlerts } from 'mintly-lib';
import { EstoqueService, Insumo } from '../../services/estoque.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../shared/toast.service';
import { EstoqueComponent, textoVencimento } from './estoque.component';

const tomate = {
  id: 'tom',
  name: 'Tomate',
  unit: StockUnit.Gram,
  group: 'Hortifrúti',
  ativo: true,
  status: RecordStatus.Active,
  minQty: 5000,
  qtyOnHand: 1500,
  avgUnitCost: 0.011111,
} as unknown as Insumo;

const avisos: StockAlerts = {
  alertDays: 3,
  expired: [
    {
      lotId: 'l0',
      stockItemId: 'tom',
      name: 'Tomate',
      unit: StockUnit.Gram,
      qtyRemaining: 500,
      expiresAt: '2026-12-15',
      daysLeft: -2,
      value: 5,
    },
  ],
  expiring: [
    {
      lotId: 'l1',
      stockItemId: 'tom',
      name: 'Tomate',
      unit: StockUnit.Gram,
      qtyRemaining: 1000,
      expiresAt: '2026-12-19',
      daysLeft: 2,
      value: 12,
    },
  ],
  lowStock: [
    { stockItemId: 'tom', name: 'Tomate', unit: StockUnit.Gram, qtyOnHand: 1500, minQty: 5000 },
  ],
};

interface EstoqueInterno {
  abrirNovo(): void;
  setNovo(campo: string, valor: string): void;
  salvarNovo(): Promise<void>;
  abrir(i: Insumo): Promise<void>;
  setAjuste(campo: string, valor: string): void;
  salvarAjuste(): Promise<void>;
}

describe('Insumos (estoque)', () => {
  function montar(podeCadastrar = true) {
    const svc = {
      insumos: signal([tomate]),
      avisos: signal(avisos),
      loading: signal(false),
      carregado: signal(true),
      refresh: vi.fn(() => Promise.resolve()),
      criarInsumo: vi.fn(() => Promise.resolve(tomate)),
      editarInsumo: vi.fn(() => Promise.resolve()),
      lotes: vi.fn(() => Promise.resolve([])),
      historico: vi.fn(() => Promise.resolve([])),
      ajustar: vi.fn(() => Promise.resolve()),
      mudarSituacao: vi.fn(() => Promise.resolve()),
      errorMessage: (_e: unknown, f: string) => f,
    };
    const toast = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { podeMudarCadastros: signal(podeCadastrar) } },
        { provide: EstoqueService, useValue: svc },
        { provide: ToastService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(EstoqueComponent);
    fixture.detectChanges();
    return {
      fixture,
      el: fixture.nativeElement as HTMLElement,
      c: fixture.componentInstance as unknown as EstoqueInterno,
      svc,
      toast,
    };
  }

  it('mostra saldo legível e custo por kg com 2 casas', () => {
    const { el } = montar();
    const linha = el.querySelector('[data-testid="insumo-tom"]')!.textContent!.replace(/\s+/g, ' ');
    expect(linha).toContain('1,5 kg');
    expect(linha).toContain('5 kg');
    expect(linha).toContain('R$ 11,11/kg');
  });

  it('avisa vencidos, vencendo e abaixo do mínimo', () => {
    const { el } = montar();
    expect(el.querySelector('[data-testid="aviso-vencidos"]')!.textContent).toContain('1 lote');
    expect(el.querySelector('[data-testid="aviso-vencendo"]')!.textContent).toContain('1 lote');
    expect(el.querySelector('[data-testid="aviso-minimo"]')!.textContent).toContain('1 insumo');
    const lista = el
      .querySelector('[data-testid="lista-avisos"]')!
      .textContent!.replace(/\s+/g, ' ');
    expect(lista).toContain('venceu há 2 dias');
    expect(lista).toContain('vence em 2 dias: use este lote primeiro');
    expect(lista).toContain('tem 1,5 kg, o mínimo é 5 kg');
  });

  it('novo insumo: mínimo digitado em kg vira gramas', async () => {
    const { c, svc } = montar();
    c.abrirNovo();
    c.setNovo('nome', 'Cebola');
    c.setNovo('minimo', '2,5');
    await c.salvarNovo();
    expect(svc.criarInsumo).toHaveBeenCalledWith({
      name: 'Cebola',
      unit: StockUnit.Gram,
      minQty: 2500,
    });
  });

  it('ajuste de perda em kg vai em gramas para a API', async () => {
    const { c, svc } = montar();
    await c.abrir(tomate);
    c.setAjuste('tipo', StockMoveKind.Loss);
    c.setAjuste('qtd', '0,3');
    await c.salvarAjuste();
    expect(svc.ajustar).toHaveBeenCalledWith({
      stockItemId: 'tom',
      kind: StockMoveKind.Loss,
      qty: 300,
    });
  });

  it('histórico mostra a baixa pela venda e avisa quanto faltou', async () => {
    const { c, svc, fixture, el } = montar();
    svc.historico.mockResolvedValueOnce([
      {
        _id: 'm1',
        stockItemId: 'tom',
        kind: StockMoveKind.Sale,
        qty: -1000,
        value: -11.11,
        missingQty: 500,
        lots: [],
        date: '2026-12-17T15:00:00.000Z',
      },
    ] as never);
    await c.abrir(tomate);
    fixture.detectChanges();
    const historico = el.querySelector('[data-testid="historico-insumo"]')?.textContent ?? '';
    expect(historico).toContain('Venda');
    expect(el.querySelector('[data-testid="faltou"]')?.textContent).toContain('Faltaram 500 g');
  });

  it('perfil Operação não vê "Novo insumo", mas registra compra', () => {
    const { el } = montar(false);
    expect(el.querySelector('[data-testid="novo-insumo"]')).toBeNull();
    expect(el.querySelector('[data-testid="registrar-compra"]')).not.toBeNull();
  });

  it('texto do vencimento', () => {
    expect(textoVencimento(0)).toBe('vence hoje');
    expect(textoVencimento(1)).toBe('vence amanhã');
    expect(textoVencimento(-1)).toBe('venceu ontem');
  });
});
