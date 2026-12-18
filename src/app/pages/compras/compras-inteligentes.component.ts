import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BRAZIL_UFS, formatStockQty, formatUnitCost, simulateSavings } from 'mintly-lib';
import type {
  BrazilUf,
  RegionSuppliersReport,
  SavingsSim,
  SmartPurchaseItem,
  SmartPurchasesReport,
  StockItemPrices,
} from 'mintly-lib';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { ModalComponent } from '../../shared/modal.component';
import { ToastService } from '../../shared/toast.service';
import { formatBRL } from '../../shared/format';
import { EstoqueService } from '../../services/estoque.service';
import { CardapioService } from '../../services/cardapio.service';
import { ContaService } from '../../services/conta.service';
import { AuthService } from '../../services/auth.service';

type Aba = 'insumos' | 'simulador' | 'fornecedores';

/** "10%" a partir da fração (0,1). */
export function pct(f: number, casas = 0): string {
  return `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}

/** Quanto o preço médio está acima do melhor da cidade ("12% acima"), "" se não estiver. */
export function acimaDoMelhor(item: Pick<SmartPurchaseItem, 'avgUnitCost' | 'regionBest'>): string {
  const best = item.regionBest?.avgUnitCost ?? 0;
  if (!(best > 0) || !(item.avgUnitCost > best)) return '';
  return `${Math.round(((item.avgUnitCost - best) / best) * 100)}% acima`;
}

/**
 * Compras inteligentes (fase 2, parte 5), no menu Estoque: quanto se paga por insumo (com e sem frete), o
 * simulador "e se eu pagasse X% a menos" e a comparação anônima com os fornecedores da mesma cidade.
 */
@Component({
  selector: 'app-compras-inteligentes',
  standalone: true,
  imports: [IconComponent, EmptyStateComponent, ModalComponent, RouterLink],
  templateUrl: './compras-inteligentes.component.html',
})
export class ComprasInteligentesComponent implements OnInit {
  private svc = inject(EstoqueService);
  private cardapio = inject(CardapioService);
  private conta = inject(ContaService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);

  protected readonly fmtBRL = formatBRL;
  protected readonly fmtCusto = formatUnitCost;
  protected readonly fmtQtd = formatStockQty;
  protected readonly pct = pct;
  protected readonly acimaDoMelhor = acimaDoMelhor;
  protected readonly UFS = BRAZIL_UFS;
  protected readonly ehDono = this.auth.ehDono;

  protected aba = signal<Aba>('insumos');
  protected dados = signal<SmartPurchasesReport | null>(null);
  protected fornecedores = signal<RegionSuppliersReport | null>(null);
  protected carregando = signal(true);

  // Detalhe de um insumo
  protected detalhe = signal<StockItemPrices | null>(null);
  protected carregandoDetalhe = signal<string | null>(null);

  // Cidade (só o dono informa)
  protected uf = signal('');
  protected cidade = signal('');
  protected salvandoCidade = signal(false);

  // Simulador
  protected desconto = signal(10);
  protected escolhidos = signal<Set<string>>(new Set());
  protected pratoEscolhido = signal('');

  protected comCompra = computed(() =>
    (this.dados()?.items ?? []).filter((i) => i.spent30 > 0 || i.avgUnitCost > 0),
  );
  protected semCompra = computed(() =>
    (this.dados()?.items ?? []).filter((i) => !(i.spent30 > 0 || i.avgUnitCost > 0)),
  );
  protected vazio = computed(() => !!this.dados() && this.comCompra().length === 0);

  protected pratosComFicha = computed(() =>
    this.cardapio
      .pratos()
      .filter((p) => p.active && (p.recipe?.length ?? 0) > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  );

  protected simulacao = computed<SavingsSim | null>(() => {
    const d = this.dados();
    const ids = [...this.escolhidos()];
    if (!d || ids.length === 0) return null;
    const estoque = new Map(this.svc.insumos().map((i) => [i.id, i]));
    return simulateSavings({
      items: d.items.map((i) => {
        const e = estoque.get(i.stockItemId);
        return {
          stockItemId: i.stockItemId,
          spent30: i.spent30,
          qtyOnHand: e?.qtyOnHand ?? 0,
          avgUnitCost: e?.avgUnitCost ?? i.avgUnitCost,
          lastUnitCost: e?.lastUnitCost ?? i.lastUnitCost,
        };
      }),
      dishes: this.pratosComFicha().map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        recipe: p.recipe,
        soldPerMonth: p.soldPerMonth,
      })),
      stockItemIds: ids,
      discount: this.desconto() / 100,
    });
  });

  protected ganhoTotalPratos = computed(
    () =>
      Math.round((this.simulacao()?.dishes ?? []).reduce((s, d) => s + d.monthlyGain, 0) * 100) /
      100,
  );

  ngOnInit(): void {
    void this.carregar();
    if (!this.svc.carregado()) this.svc.refresh().catch(() => undefined);
    if (this.cardapio.pratos().length === 0) this.cardapio.refreshPratos().catch(() => undefined);
  }

  private async carregar(): Promise<void> {
    this.carregando.set(true);
    try {
      const [d, f] = await Promise.all([
        this.svc.comprasInteligentes(),
        this.svc.fornecedoresDaRegiao(),
      ]);
      this.dados.set(d);
      this.fornecedores.set(f);
      this.uf.set(d.region?.uf ?? '');
      this.cidade.set(d.region?.city ?? '');
    } catch (err) {
      this.toast.error(
        this.svc.errorMessage(err, 'Não foi possível carregar as compras inteligentes.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }

  protected async abrirDetalhe(item: SmartPurchaseItem): Promise<void> {
    this.carregandoDetalhe.set(item.stockItemId);
    try {
      this.detalhe.set(await this.svc.precosDoInsumo(item.stockItemId));
    } catch (err) {
      this.toast.error(
        this.svc.errorMessage(err, 'Não foi possível carregar os preços do insumo.'),
      );
    } finally {
      this.carregandoDetalhe.set(null);
    }
  }

  protected simularInsumo(item: SmartPurchaseItem): void {
    this.detalhe.set(null);
    this.pratoEscolhido.set('');
    this.escolhidos.set(new Set([item.stockItemId]));
    this.aba.set('simulador');
  }

  protected alternar(id: string): void {
    const s = new Set(this.escolhidos());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.escolhidos.set(s);
    this.pratoEscolhido.set('');
  }

  /** Escolhe todos os insumos da ficha técnica do prato de uma vez. */
  protected escolherPrato(id: string): void {
    this.pratoEscolhido.set(id);
    const prato = this.pratosComFicha().find((p) => p.id === id);
    this.escolhidos.set(new Set((prato?.recipe ?? []).map((l) => l.stockItemId)));
  }

  protected limparEscolha(): void {
    this.escolhidos.set(new Set());
    this.pratoEscolhido.set('');
  }

  protected trocarDesconto(v: string): void {
    const n = Math.round(Number(v));
    this.desconto.set(Number.isFinite(n) ? Math.min(90, Math.max(1, n)) : 10);
  }

  protected cidadeValida = computed(() => !!this.uf() && this.cidade().trim().length >= 2);

  protected async salvarCidade(): Promise<void> {
    if (!this.cidadeValida()) return;
    this.salvandoCidade.set(true);
    try {
      await this.conta.salvarRegiao({
        uf: this.uf() as BrazilUf,
        city: this.cidade().trim().replace(/\s+/g, ' '),
      });
      this.toast.success('Cidade salva. Comparando com os restaurantes de lá.');
      await this.carregar();
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível salvar a cidade.'));
    } finally {
      this.salvandoCidade.set(false);
    }
  }

  protected valor(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected data(d: string | Date): string {
    return new Date(d).toLocaleDateString('pt-BR');
  }
}
