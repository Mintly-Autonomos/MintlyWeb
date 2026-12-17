import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { RecordStatus, StockUnit } from 'mintly-lib';
import { CardapioComponent } from './cardapio.component';
import { CardapioService, Prato } from '../../services/cardapio.service';
import { EstoqueService, Insumo } from '../../services/estoque.service';
import { ToastService } from '../../shared/toast.service';
import { AuthService } from '../../services/auth.service';
import { bytesDoDataUrl, medidaReduzida } from '../../shared/foto-prato';

const agora = new Date().toISOString();
const prato = (over: Partial<Prato> = {}): Prato => ({
  id: 'p1',
  name: 'Pizza de mussarela',
  category: 'Pizzas',
  price: 40,
  cost: 0,
  soldPerMonth: 0,
  active: true,
  priceUpdatedAt: agora,
  priceReviewedAt: agora,
  ...over,
});
const insumo = (over: Partial<Insumo>): Insumo =>
  ({
    id: 'mus',
    name: 'Mussarela',
    unit: StockUnit.Gram,
    minQty: 0,
    status: RecordStatus.Active,
    ativo: true,
    qtyOnHand: 2000,
    avgUnitCost: 0.045,
    restaurantId: 'r',
    audit: { createdAt: new Date(), updatedAt: new Date() },
    ...over,
  }) as Insumo;

interface Interno {
  abrirFicha(p: Prato): void;
  addLinha(): void;
  linhas(): { chave: number; stockItemId: string; qtd: string; unidade: string }[];
  setLinha(chave: number, campo: 'stockItemId' | 'qtd' | 'unidade', valor: string): void;
  fichaCusto(): { total: number };
  problemaFicha(): string | null;
  salvarFicha(): Promise<void>;
  removerFicha(): Promise<void>;
  iniciarEdicao(p: Prato): void;
  salvarEdicao(p: Prato): Promise<void>;
}

describe('Cardápio: ficha técnica e foto (fase 2)', () => {
  function render(pratos: Prato[], insumos: Insumo[], podeEditar = true) {
    const svc = {
      pratos: signal(pratos),
      categorias: signal(['Pizzas']),
      perfis: signal([]),
      loading: signal(false),
      refresh: vi.fn(() => Promise.resolve()),
      update: vi.fn(() => Promise.resolve()),
      changePrice: vi.fn(() => Promise.resolve()),
      fotos: signal<Record<string, { em: string; url: string }>>({}),
      carregarFotos: vi.fn(() => Promise.resolve()),
      salvarFicha: vi.fn(() => Promise.resolve()),
      salvarFoto: vi.fn(() => Promise.resolve()),
      removerFoto: vi.fn(() => Promise.resolve()),
      errorMessage: (e: unknown) => String(e),
    };
    const estoque = {
      insumos: signal(insumos),
      carregado: signal(true),
      refresh: vi.fn(() => Promise.resolve()),
    };
    const toast = { success: vi.fn(), error: vi.fn(), successWithAction: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { podeMudarCadastros: signal(podeEditar) } },
        provideRouter([]),
        { provide: CardapioService, useValue: svc },
        { provide: EstoqueService, useValue: estoque },
        { provide: ToastService, useValue: toast },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(CardapioComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const c = fixture.componentInstance as unknown as Interno;
    return { fixture, root, svc, estoque, toast, c };
  }

  const massa = insumo({
    id: 'mas',
    name: 'Massa',
    unit: StockUnit.Unit,
    qtyOnHand: 10,
    avgUnitCost: 2.5,
  });

  it('monta a ficha: custo da porção na hora, em g/kg/un, e salva na unidade-base', async () => {
    const { c, svc, estoque, fixture, root, toast } = render([prato()], [insumo({}), massa]);
    c.abrirFicha(prato());
    expect(estoque.refresh).toHaveBeenCalled();
    c.addLinha();
    c.addLinha();
    const [a, b] = c.linhas();
    c.setLinha(a.chave, 'stockItemId', 'mus');
    c.setLinha(a.chave, 'qtd', '0,15');
    c.setLinha(a.chave, 'unidade', 'kg');
    c.setLinha(b.chave, 'stockItemId', 'mas');
    c.setLinha(b.chave, 'qtd', '1');
    expect(c.linhas()[1].unidade).toBe('un');
    expect(c.fichaCusto().total).toBe(9.25); // 150 g × R$ 0,045 + 1 × R$ 2,50
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="ficha-total"]')!.textContent).toContain('9,25');
    await c.salvarFicha();
    expect(svc.salvarFicha).toHaveBeenCalledWith('p1', [
      { stockItemId: 'mus', qty: 150 },
      { stockItemId: 'mas', qty: 1 },
    ]);
    expect(toast.success).toHaveBeenCalled();
  });

  it('sem estoque, a linha usa o custo da última compra; insumo sem compra avisa', () => {
    const { c, fixture, root } = render(
      [prato()],
      [
        insumo({ qtyOnHand: 0, avgUnitCost: 0, lastUnitCost: 0.05 }),
        insumo({ id: 'sal', name: 'Sal', qtyOnHand: 0, avgUnitCost: 0 }),
      ],
    );
    c.abrirFicha(prato());
    c.addLinha();
    c.addLinha();
    const [a, b] = c.linhas();
    c.setLinha(a.chave, 'stockItemId', 'mus');
    c.setLinha(a.chave, 'qtd', '100');
    c.setLinha(b.chave, 'stockItemId', 'sal');
    c.setLinha(b.chave, 'qtd', '2');
    expect(c.fichaCusto().total).toBe(5);
    fixture.detectChanges();
    expect(root.textContent).toContain('Sem compra registrada');
  });

  it('não salva linha sem insumo, sem quantidade ou com insumo repetido', async () => {
    const { c, svc, toast } = render([prato()], [insumo({})]);
    c.abrirFicha(prato());
    c.addLinha();
    expect(c.problemaFicha()).toMatch(/Escolha o insumo/);
    const [a] = c.linhas();
    c.setLinha(a.chave, 'stockItemId', 'mus');
    expect(c.problemaFicha()).toMatch(/quanto de cada insumo/);
    c.setLinha(a.chave, 'qtd', '100');
    c.addLinha();
    c.setLinha(c.linhas()[1].chave, 'stockItemId', 'mus');
    c.setLinha(c.linhas()[1].chave, 'qtd', '50');
    expect(c.problemaFicha()).toMatch(/uma vez só/);
    await c.salvarFicha();
    expect(svc.salvarFicha).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it('abre a ficha salva (em gramas) e remover manda a lista vazia', async () => {
    const p = prato({ recipe: [{ stockItemId: 'mus', qty: 150 }], cost: 6.75 });
    const { c, svc } = render([p], [insumo({})]);
    c.abrirFicha(p);
    expect(c.linhas()).toEqual([
      expect.objectContaining({ stockItemId: 'mus', qtd: '150', unidade: 'g' }),
    ]);
    await c.removerFicha();
    expect(svc.salvarFicha).toHaveBeenCalledWith('p1', []);
  });

  it('prato com ficha: marca na lista, mostra o custo sem campo e não manda custo ao editar', async () => {
    const p = prato({ recipe: [{ stockItemId: 'mus', qty: 150 }], cost: 6.75 });
    const { c, svc, fixture, root } = render([p], [insumo({})]);
    expect(root.querySelector('[data-testid="tem-ficha-p1"]')).not.toBeNull();
    c.iniciarEdicao(p);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="custo-ficha-p1"]')!.textContent).toContain('6,75');
    await c.salvarEdicao(p);
    expect(svc.update).toHaveBeenCalledWith('p1', {
      name: 'Pizza de mussarela',
      category: 'Pizzas',
    });
  });

  it('mostra a foto na lista e no modal', () => {
    const p = prato({ photoUpdatedAt: agora });
    const { c, svc, fixture, root } = render([p], []);
    expect(svc.carregarFotos).toHaveBeenCalled();
    svc.fotos.set({ p1: { em: agora, url: 'data:image/jpeg;base64,AA==' } });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="foto-p1"]')).not.toBeNull();
    c.abrirFicha(p);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="ficha-foto"]')).not.toBeNull();
  });

  it('perfil Operação vê a ficha, mas sem salvar nem trocar foto', () => {
    const p = prato({ recipe: [{ stockItemId: 'mus', qty: 150 }], cost: 6.75 });
    const { c, fixture, root } = render([p], [insumo({})], false);
    expect(root.querySelector('[data-testid="abrir-ficha-p1"]')!.textContent).toContain(
      'Ver ficha',
    );
    c.abrirFicha(p);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="ficha-salvar"]')).toBeNull();
    expect(document.querySelector('[data-testid="ficha-foto-input"]')).toBeNull();
  });

  it('sem insumos cadastrados, o modal manda para o Estoque', () => {
    const { c, fixture } = render([prato()], []);
    c.abrirFicha(prato());
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="ficha-sem-insumos"]')).not.toBeNull();
  });
});

describe('foto do prato: medidas', () => {
  it('reduz o lado maior para 800 px mantendo a proporção', () => {
    expect(medidaReduzida(4000, 3000)).toEqual({ w: 800, h: 600 });
    expect(medidaReduzida(600, 900)).toEqual({ w: 533, h: 800 });
    expect(medidaReduzida(500, 400)).toEqual({ w: 500, h: 400 });
  });

  it('conta os bytes do data URL', () => {
    expect(bytesDoDataUrl('data:image/jpeg;base64,AAAA')).toBe(3);
    expect(bytesDoDataUrl('data:image/jpeg;base64,AA==')).toBe(1);
  });
});
