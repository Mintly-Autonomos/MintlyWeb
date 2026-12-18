import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { StockUnit } from 'mintly-lib';
import type { RegionSuppliersReport, SmartPurchasesReport, StockItemPrices } from 'mintly-lib';
import { acimaDoMelhor, ComprasInteligentesComponent, pct } from './compras-inteligentes.component';
import { EstoqueService } from '../../services/estoque.service';
import { CardapioService } from '../../services/cardapio.service';
import { ContaService } from '../../services/conta.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../shared/toast.service';

const campinas = { uf: 'SP' as const, city: 'Campinas' };

const relatorio = (comCidade = true): SmartPurchasesReport => ({
  region: comCidade ? campinas : null,
  minRestaurants: 3,
  totalSpent30: 70,
  totalPotentialSavings30: comCidade ? 7.5 : 0,
  items: [
    {
      stockItemId: 'mus',
      name: 'Mussarela',
      unit: StockUnit.Gram,
      spent30: 50,
      qty30: 1000,
      purchases30: 1,
      avgUnitCost: 0.05,
      lastUnitCost: 0.05,
      lastSupplier: 'Laticínios Boa Vista',
      ...(comCidade
        ? {
            regionBest: {
              supplierName: 'Laticínios Boa Vista',
              restaurants: 4,
              purchases: 4,
              avgUnitCost: 0.0425,
              avgUnitCostNoFreight: 0.0425,
              avgFreightPerUnit: 0,
              recommended: true,
            },
          }
        : {}),
      potentialSavings30: comCidade ? 7.5 : 0,
    },
    {
      stockItemId: 'mas',
      name: 'Massa',
      unit: StockUnit.Unit,
      spent30: 20,
      qty30: 10,
      purchases30: 1,
      avgUnitCost: 2,
      potentialSavings30: 0,
    },
  ],
});

const fornecedores = (): RegionSuppliersReport => ({
  region: campinas,
  minRestaurants: 3,
  suppliers: [
    {
      supplierName: 'Laticínios Boa Vista',
      restaurants: 4,
      purchases: 4,
      avgFreight: 12.5,
      recommended: true,
      items: [
        {
          name: 'Mussarela',
          unit: StockUnit.Gram,
          avgUnitCost: 0.0425,
          avgUnitCostNoFreight: 0.04,
          purchases: 4,
        },
      ],
    },
  ],
});

const precos = (): StockItemPrices => ({
  stockItemId: 'mus',
  name: 'Mussarela',
  unit: StockUnit.Gram,
  lines: [
    {
      purchaseId: 'p1',
      date: '2026-12-10T12:00:00.000Z',
      supplierName: 'Laticínios Boa Vista',
      qtyBase: 1000,
      total: 45,
      extraCost: 5,
      unitCost: 0.05,
      unitCostNoFreight: 0.045,
    },
  ],
  avgUnitCost: 0.05,
  avgUnitCostNoFreight: 0.045,
  minUnitCost: 0.05,
  maxUnitCost: 0.05,
  bySupplier: [
    {
      supplierName: 'Laticínios Boa Vista',
      purchases: 1,
      qtyBase: 1000,
      avgUnitCost: 0.05,
      avgUnitCostNoFreight: 0.045,
      lastDate: '2026-12-10T12:00:00.000Z',
      recommended: true,
    },
  ],
  region: campinas,
  regionPrices: [],
});

describe('Compras inteligentes', () => {
  function montar(dados = relatorio(), dono = true) {
    const svc = {
      comprasInteligentes: vi.fn(() => Promise.resolve(dados)),
      fornecedoresDaRegiao: vi.fn(() =>
        Promise.resolve(
          dados.region ? fornecedores() : { region: null, minRestaurants: 3, suppliers: [] },
        ),
      ),
      precosDoInsumo: vi.fn(() => Promise.resolve(precos())),
      insumos: signal([
        { id: 'mus', qtyOnHand: 1000, avgUnitCost: 0.05 },
        { id: 'mas', qtyOnHand: 10, avgUnitCost: 2 },
      ]),
      carregado: signal(true),
      refresh: vi.fn(() => Promise.resolve()),
      errorMessage: (_e: unknown, f: string) => f,
    };
    const cardapio = {
      pratos: signal([
        {
          id: 'pz',
          name: 'Pizza',
          price: 40,
          active: true,
          soldPerMonth: 100,
          recipe: [
            { stockItemId: 'mus', qty: 200 },
            { stockItemId: 'mas', qty: 1 },
          ],
        },
        { id: 'rf', name: 'Refri', price: 8, active: true, soldPerMonth: 50 },
      ]),
      refreshPratos: vi.fn(() => Promise.resolve()),
    };
    const conta = { salvarRegiao: vi.fn(() => Promise.resolve()) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EstoqueService, useValue: svc },
        { provide: CardapioService, useValue: cardapio },
        { provide: ContaService, useValue: conta },
        { provide: AuthService, useValue: { ehDono: signal(dono) } },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ComprasInteligentesComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, svc, conta };
  }

  const pronto = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
    for (let i = 0; i < 3; i++) {
      await f.whenStable();
      await new Promise((r) => setTimeout(r));
      f.detectChanges();
    }
  };
  const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const clicar = (el: HTMLElement, id: string) =>
    (el.querySelector(`[data-testid="${id}"]`) as HTMLElement).click();

  it('helpers', () => {
    expect(pct(0.725, 1)).toBe('72,5%');
    expect(acimaDoMelhor({ avgUnitCost: 0.05, regionBest: { avgUnitCost: 0.0425 } as never })).toBe(
      '18% acima',
    );
    expect(acimaDoMelhor({ avgUnitCost: 0.04 })).toBe('');
  });

  it('tabela por insumo: preço por kg com 2 casas, melhor da cidade e selo de recomendado', async () => {
    const { fixture, el } = montar();
    await pronto(fixture);
    expect(norm(el.querySelector('[data-testid="compras-economia"]')?.textContent)).toBe('R$ 7,50');
    const linha = norm(el.querySelector('[data-testid="compras-linha-mus"]')?.textContent);
    expect(linha).toContain('R$ 50,00/kg');
    expect(linha).toContain('R$ 42,50/kg');
    expect(linha).toContain('você paga 18% acima');
    expect(linha).toContain('recomendado pelo Mintly');
    expect(el.querySelector('[data-testid="compras-sem-cidade"]')).toBeNull();
  });

  it('detalhe do insumo: médias com e sem frete e aviso sem comparação na cidade', async () => {
    const { fixture, el, svc } = montar();
    await pronto(fixture);
    clicar(el, 'compras-ver-mus');
    await pronto(fixture);
    expect(svc.precosDoInsumo).toHaveBeenCalledWith('mus');
    const det = norm(document.querySelector('[data-testid="compras-detalhe"]')?.textContent);
    expect(det).toContain('R$ 45,00/kg');
    expect(det).toContain('Ainda não há fornecedores deste insumo com 3 ou mais restaurantes');
  });

  it('simulador: escolher um prato marca todos os insumos e mostra a margem antes e depois', async () => {
    const { fixture, el } = montar();
    await pronto(fixture);
    clicar(el, 'aba-simulador');
    fixture.detectChanges();
    const select = el.querySelector('[data-testid="sim-prato"]') as HTMLSelectElement;
    select.value = 'pz';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    // 10% a menos em mussarela (R$ 50) e massa (R$ 20) = R$ 7,00 no mês.
    expect(norm(el.querySelector('[data-testid="sim-economia"]')?.textContent)).toBe('R$ 7,00');
    const pratos = norm(el.querySelector('[data-testid="sim-pratos"]')?.textContent);
    // Custo 12,00 → 10,80; margem 70,0% → 73,0%; 100 vendas × 1,20.
    expect(pratos).toContain('R$ 12,00 → R$ 10,80');
    expect(pratos).toContain('70,0% → 73,0%');
    expect(pratos).toContain('R$ 120,00');
    expect(pratos).not.toContain('Refri');
  });

  it('fornecedores da cidade: card com o selo e os preços do insumo', async () => {
    const { fixture, el } = montar();
    await pronto(fixture);
    clicar(el, 'aba-fornecedores');
    fixture.detectChanges();
    const f = norm(el.querySelector('[data-testid="compras-fornecedores"]')?.textContent);
    expect(f).toContain('4 restaurantes · 4 compras · frete médio R$ 12,50');
    expect(f).toContain('Recomendado pelo Mintly');
    expect(f).toContain('R$ 42,50/kg');
  });

  it('sem cidade: o dono informa ali mesmo; quem não é dono vê o recado', async () => {
    const { fixture, el, conta, svc } = montar(relatorio(false));
    await pronto(fixture);
    expect(el.querySelector('[data-testid="compras-sem-cidade"]')).not.toBeNull();
    const uf = el.querySelector('[data-testid="compras-uf"]') as HTMLSelectElement;
    uf.value = 'SP';
    uf.dispatchEvent(new Event('change'));
    const cidade = el.querySelector('[data-testid="compras-cidade"]') as HTMLInputElement;
    cidade.value = '  Campinas ';
    cidade.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    clicar(el, 'compras-salvar-cidade');
    await pronto(fixture);
    expect(conta.salvarRegiao).toHaveBeenCalledWith({ uf: 'SP', city: 'Campinas' });
    expect(svc.comprasInteligentes).toHaveBeenCalledTimes(2);

    TestBed.resetTestingModule();
    const outro = montar(relatorio(false), false);
    await pronto(outro.fixture);
    expect(outro.el.querySelector('[data-testid="compras-uf"]')).toBeNull();
    expect(outro.el.textContent).toContain('Peça ao dono do restaurante para informar a cidade.');
  });
});
