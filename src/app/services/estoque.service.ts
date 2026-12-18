import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  Headers,
  PantryReport,
  RegionSuppliersReport,
  SmartPurchasesReport,
  StockItemPrices,
  StockAdjustmentRequest,
  StockAlerts,
  StockItem,
  StockItemInsertRequest,
  StockItemUpdateRequest,
  StockLot,
  StockMove,
  StockPurchase,
  StockPurchaseInsertRequest,
  StockPurchaseResult,
} from 'mintly-lib';
import { RecordStatus } from 'mintly-lib';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { MintlyClientService } from './mintly-client.service';
import { apiErrorInfo } from '../shared/api-error';
import { apiErrorMessage } from '../shared/api-error-message';

/** Insumo como a tela usa: `id` em vez de `_id`. */
export type Insumo = Omit<StockItem, '_id'> & { id: string; ativo: boolean };

const AVISOS_VAZIOS: StockAlerts = { alertDays: 3, expiring: [], expired: [], lowStock: [] };

export function toInsumo(i: StockItem): Insumo {
  const { _id, ...resto } = i as StockItem & { _id: unknown };
  return { ...resto, id: String(_id), ativo: i.status === RecordStatus.Active } as Insumo;
}

/**
 * Estoque (fase 2): insumos, compras, lotes, ajustes e avisos. Toda chamada vai com o JWT de quem está logado
 * (e uma renovação em caso de 401), como o resto do app.
 */
@Injectable({ providedIn: 'root' })
export class EstoqueService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private stock = inject(MintlyClientService).client.stockClient;

  readonly insumos = signal<Insumo[]>([]);
  readonly avisos = signal<StockAlerts>(AVISOS_VAZIOS);
  readonly loading = signal(false);
  readonly carregado = signal(false);

  /** Quantos avisos pedem atenção (vencidos + vencendo + abaixo do mínimo). */
  readonly totalAvisos = computed(() => {
    const a = this.avisos();
    return a.expired.length + a.expiring.length + a.lowStock.length;
  });

  private get headers(): Headers {
    return { env: environment.mintlyEnv, authorization: `Bearer ${this.auth.getAccessToken()}` };
  }

  /** Chamada autenticada; em 401 tenta 1x renovar o token e repetir antes de desistir. */
  private async call<T>(fn: (headers: Headers) => Promise<T>): Promise<T> {
    try {
      return await fn(this.headers);
    } catch (err) {
      this.auth.onApiError(err);
      if (apiErrorInfo(err).status === 401) {
        const refreshed = await this.auth.refresh();
        if (refreshed) return await fn(this.headers);
        this.router.navigate(['/auth/sessao-expirada']);
      }
      throw err;
    }
  }

  errorMessage(err: unknown, fallback = 'Não foi possível concluir a operação. Tente novamente.') {
    return apiErrorMessage(err, fallback);
  }

  /** Insumos (até 200, o que cobre a despensa de um restaurante) e avisos, juntos. */
  async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      const [itens, avisos] = await Promise.all([
        this.call((h) => this.stock.listItems({ size: 200 }, h)),
        this.call((h) => this.stock.alerts(h)),
      ]);
      this.insumos.set((itens.payload ?? []).map(toInsumo));
      this.avisos.set(avisos.payload ?? AVISOS_VAZIOS);
      this.carregado.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async criarInsumo(body: StockItemInsertRequest): Promise<Insumo> {
    const r = await this.call((h) => this.stock.insertItem(body, h));
    if (!r.payload) throw new Error('Resposta vazia ao cadastrar o insumo.');
    const novo = toInsumo(r.payload);
    this.insumos.update((l) => [...l, novo]);
    return novo;
  }

  async editarInsumo(id: string, body: StockItemUpdateRequest): Promise<void> {
    const r = await this.call((h) => this.stock.updateItem(id, body, h));
    if (!r.payload) throw new Error('Resposta vazia ao salvar o insumo.');
    const atual = toInsumo(r.payload);
    this.insumos.update((l) => l.map((i) => (i.id === id ? atual : i)));
    await this.recarregarAvisos();
  }

  async mudarSituacao(id: string, ativo: boolean): Promise<void> {
    await this.call((h) =>
      ativo ? this.stock.reactivateItem(id, h) : this.stock.inactivateItem(id, h),
    );
    await this.refresh();
  }

  async lotes(id: string, todos = false): Promise<StockLot[]> {
    return (await this.call((h) => this.stock.itemLots(id, h, todos))).payload ?? [];
  }

  async historico(id: string): Promise<StockMove[]> {
    return (await this.call((h) => this.stock.itemMoves(id, h, { size: 50 }))).payload ?? [];
  }

  async registrarCompra(body: StockPurchaseInsertRequest): Promise<StockPurchaseResult> {
    const r = await this.call((h) => this.stock.registerPurchase(body, h));
    if (!r.payload) throw new Error('Resposta vazia ao registrar a compra.');
    await this.refresh();
    return r.payload;
  }

  async compras(stockItemId?: string): Promise<StockPurchase[]> {
    const filtro = { size: 50, ...(stockItemId ? { stockItemId } : {}) };
    return (await this.call((h) => this.stock.listPurchases(filtro, h))).payload ?? [];
  }

  async cancelarCompra(id: string): Promise<string> {
    const r = await this.call((h) => this.stock.cancelPurchase(id, h));
    await this.refresh();
    return r.payload?.message ?? 'Compra cancelada.';
  }

  async ajustar(body: StockAdjustmentRequest): Promise<void> {
    await this.call((h) => this.stock.adjust(body, h));
    await this.refresh();
  }

  private async recarregarAvisos(): Promise<void> {
    const r = await this.call((h) => this.stock.alerts(h));
    this.avisos.set(r.payload ?? AVISOS_VAZIOS);
  }

  /** Despensa (fase 2, parte 4): indicadores e os 4 cards. `month` = AAAA-MM (padrão: o mês atual). */
  async despensa(month?: string): Promise<PantryReport> {
    const r = await this.call((h) => this.stock.pantry(h, month));
    if (!r.payload) throw new Error('Resposta vazia ao carregar a Despensa.');
    return r.payload;
  }

  /** Compras inteligentes (fase 2, parte 5): gasto de 30 dias por insumo e o melhor preço da cidade. */
  async comprasInteligentes(): Promise<SmartPurchasesReport> {
    const r = await this.call((h) => this.stock.smartPurchases(h));
    if (!r.payload) throw new Error('Resposta vazia ao carregar as compras inteligentes.');
    return r.payload;
  }

  /** Quanto foi pago por um insumo: histórico, por fornecedor e o mesmo insumo na cidade. */
  async precosDoInsumo(id: string): Promise<StockItemPrices> {
    const r = await this.call((h) => this.stock.itemPrices(id, h));
    if (!r.payload) throw new Error('Resposta vazia ao carregar os preços do insumo.');
    return r.payload;
  }

  /** Fornecedores da cidade, anônimos (3 restaurantes ou mais). */
  async fornecedoresDaRegiao(): Promise<RegionSuppliersReport> {
    const r = await this.call((h) => this.stock.regionSuppliers(h));
    if (!r.payload) throw new Error('Resposta vazia ao carregar os fornecedores da cidade.');
    return r.payload;
  }
}
