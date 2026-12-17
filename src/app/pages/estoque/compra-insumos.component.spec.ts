import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MovementStatus, PaymentMethod, PurchaseUnit, RecordStatus, StockUnit } from 'mintly-lib';
import { EstoqueService, Insumo } from '../../services/estoque.service';
import { ContasService } from '../../services/contas.service';
import { CategoriasService } from '../../services/categorias.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../shared/toast.service';
import { CompraInsumosComponent } from './compra-insumos.component';

const insumo = (id: string, name: string, unit: StockUnit): Insumo =>
  ({
    id,
    name,
    unit,
    ativo: true,
    status: RecordStatus.Active,
    minQty: 0,
    qtyOnHand: 0,
    avgUnitCost: 0,
  }) as unknown as Insumo;

/** O que os testes usam do componente (membros protegidos). */
interface CompraInterna {
  linhas(): { chave: number; unidade: string }[];
  setLinha(chave: number, campo: string, valor: string): void;
  unidadesDa(l: unknown): string[];
  addLinha(): void;
  custos(): ({ comFrete: string; semFrete: string; temExtra: boolean } | null)[];
  salvar(): Promise<void>;
  contaId(): string;
  categoriaId(): string;
  fornecedor: { set(v: string): void };
  teveFrete: { set(v: boolean): void };
  frete: { set(v: string): void };
  teveTransporte: { set(v: boolean): void };
  transporte: { set(v: string): void };
  lancar: { set(v: boolean): void };
}

describe('Compra de insumos', () => {
  function montar() {
    const registrarCompra = vi.fn(() => Promise.resolve({ purchase: {}, movementId: 'm1' }));
    const toast = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { podeMudarCadastros: signal(true) } },
        {
          provide: EstoqueService,
          useValue: {
            insumos: signal([
              insumo('tom', 'Tomate', StockUnit.Gram),
              insumo('lei', 'Leite', StockUnit.Milliliter),
            ]),
            carregado: signal(true),
            refresh: vi.fn(() => Promise.resolve()),
            criarInsumo: vi.fn(),
            registrarCompra,
            errorMessage: (_e: unknown, f: string) => f,
          },
        },
        {
          provide: ContasService,
          useValue: {
            accounts: signal([{ id: 'caixa', name: 'Caixa', active: true, isDefault: true }]),
            refresh: vi.fn(),
          },
        },
        {
          provide: CategoriasService,
          useValue: {
            categories: signal([
              { id: 'opex', name: 'Aluguel', type: 'expense', active: true, dreGroup: 'opex' },
              { id: 'cmv', name: 'CMV/Insumos', type: 'expense', active: true, dreGroup: 'cmv' },
            ]),
            refresh: vi.fn(),
          },
        },
        { provide: ToastService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(CompraInsumosComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance as unknown as CompraInterna;
    const el = fixture.nativeElement as HTMLElement;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    return { fixture, c, el, registrarCompra, toast, navigate };
  }

  /** O ngOnInit é assíncrono (carrega contas e categorias e pré-escolhe as padrão). */
  const iniciado = () => new Promise((r) => setTimeout(r, 0));

  const preencher = (c: CompraInterna) => {
    const chave = c.linhas()[0].chave;
    c.setLinha(chave, 'insumoId', 'tom');
    c.setLinha(chave, 'qtd', '10');
    c.setLinha(chave, 'valor', '1.000,00');
    c.setLinha(chave, 'vence', '2026-12-24');
    return chave;
  };

  it('pré-escolhe a conta padrão e a categoria de insumos (CMV)', async () => {
    const { c } = montar();
    await iniciado();
    expect(c.contaId()).toBe('caixa');
    expect(c.categoriaId()).toBe('cmv');
  });

  it('escolher o insumo põe a unidade de compra que combina (kg para peso)', () => {
    const { c } = montar();
    const chave = c.linhas()[0].chave;
    c.setLinha(chave, 'insumoId', 'lei');
    expect(c.linhas()[0].unidade).toBe(PurchaseUnit.L);
    expect(c.unidadesDa(c.linhas()[0])).toEqual([PurchaseUnit.L, PurchaseUnit.Ml]);
  });

  it('custo automático: R$ 1.000 em 10 kg = R$ 100,00/kg; com frete, o custo sobe', () => {
    const { c, fixture, el } = montar();
    preencher(c);
    fixture.detectChanges();
    expect(c.custos()[0]!.comFrete.replace(/\s/g, ' ')).toBe('R$ 100,00/kg');
    c.teveFrete.set(true);
    c.frete.set('50,00');
    fixture.detectChanges();
    expect(c.custos()[0]!.comFrete.replace(/\s/g, ' ')).toBe('R$ 105,00/kg');
    expect(el.querySelector('[data-testid="linha-custo"]')!.textContent).toContain('só o produto');
  });

  it('sempre pergunta o frete e o transporte antes de salvar', async () => {
    const { c, registrarCompra, toast } = montar();
    preencher(c);
    await c.salvar();
    expect(toast.error).toHaveBeenCalledWith('Responda se teve frete.');
    c.teveFrete.set(false);
    await c.salvar();
    expect(toast.error).toHaveBeenCalledWith('Responda se teve custo de transporte.');
    expect(registrarCompra).not.toHaveBeenCalled();
  });

  it('salva com frete e transporte, lança em Movimentações e volta para Insumos', async () => {
    const { c, registrarCompra, navigate } = montar();
    await iniciado();
    preencher(c);
    c.fornecedor.set('Ceasa');
    c.teveFrete.set(true);
    c.frete.set('30,00');
    c.teveTransporte.set(true);
    c.transporte.set('12,50');
    await c.salvar();
    expect(registrarCompra).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierName: 'Ceasa',
        items: [
          {
            stockItemId: 'tom',
            qty: 10,
            purchaseUnit: PurchaseUnit.Kg,
            total: 1000,
            expiresAt: '2026-12-24',
          },
        ],
        freight: 30,
        transportCost: 12.5,
        registerMovement: true,
        accountId: 'caixa',
        categoryId: 'cmv',
        paymentMethod: PaymentMethod.Pix,
        status: MovementStatus.Settled,
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/estoque']);
  });

  it('estoque inicial: sem lançamento em Movimentações', async () => {
    const { c, registrarCompra } = montar();
    preencher(c);
    c.teveFrete.set(false);
    c.teveTransporte.set(false);
    c.lancar.set(false);
    await c.salvar();
    const body = (registrarCompra.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(body['registerMovement']).toBe(false);
    expect(body['accountId']).toBeUndefined();
  });

  it('o mesmo insumo em duas linhas é recusado antes de enviar', async () => {
    const { c, toast, registrarCompra } = montar();
    preencher(c);
    c.addLinha();
    const segunda = c.linhas()[1].chave;
    c.setLinha(segunda, 'insumoId', 'tom');
    c.setLinha(segunda, 'qtd', '2');
    c.setLinha(segunda, 'valor', '20,00');
    await c.salvar();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('aparece duas vezes'));
    expect(registrarCompra).not.toHaveBeenCalled();
  });
});
