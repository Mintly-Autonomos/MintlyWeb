import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  MovementStatus,
  PURCHASE_UNIT_LABEL,
  PurchaseUnit,
  STOCK_UNIT_LABEL,
  StockUnit,
  allocateExtraCosts,
  formatUnitCost,
  itemUnitCosts,
  purchaseUnitsFor,
  toBaseQty,
} from 'mintly-lib';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { MoneyInputDirective } from '../../shared/money-input.directive';
import { ToastService } from '../../shared/toast.service';
import { formatBRL, localISODate } from '../../shared/format';
import {
  PAYMENT_METHODS,
  PAYMENT_TO_LIB,
  PaymentMethod,
  parseNumberBR,
} from '../../services/movimentacoes.service';
import { ContasService } from '../../services/contas.service';
import { CategoriasService } from '../../services/categorias.service';
import { AuthService } from '../../services/auth.service';
import { EstoqueService, Insumo } from '../../services/estoque.service';

const INPUT =
  'h-10 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-mint/40 focus:border-mint';

export interface LinhaCompra {
  chave: number;
  insumoId: string;
  qtd: string;
  unidade: PurchaseUnit | '';
  valor: string;
  vence: string;
  obs: string;
}

let seq = 0;
const linhaVazia = (): LinhaCompra => ({
  chave: ++seq,
  insumoId: '',
  qtd: '',
  unidade: '',
  valor: '',
  vence: '',
  obs: '',
});

/**
 * Compra de insumos (fase 2, fatia 1). Aberta pelo botão "Compra de insumo" de Movimentações e por Insumos.
 *
 * Entrada simples: insumo, quantidade, valor gasto, vencimento e observação por linha. O custo sai sozinho
 * (R$ 1.000 em 10 kg = R$ 100,00/kg, sempre com 2 casas) e já inclui o frete e o transporte, que a tela SEMPRE
 * pergunta (o dado entra na comparação de fornecedores). Ao salvar, cada linha vira um lote com o próprio
 * vencimento e, por padrão, a saída de dinheiro é lançada em Movimentações.
 */
@Component({
  selector: 'app-compra-insumos',
  standalone: true,
  imports: [IconComponent, ModalComponent, MoneyInputDirective, RouterLink],
  templateUrl: './compra-insumos.component.html',
})
export class CompraInsumosComponent implements OnInit {
  private svc = inject(EstoqueService);
  private contasSvc = inject(ContasService);
  private categoriasSvc = inject(CategoriasService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected podeCadastrar = inject(AuthService).podeMudarCadastros;

  protected readonly inputClass = INPUT;
  protected readonly fmtBRL = formatBRL;
  protected readonly UNIDADE_COMPRA = PURCHASE_UNIT_LABEL;
  protected readonly UNIDADE_LABEL = STOCK_UNIT_LABEL;
  protected readonly FORMAS = PAYMENT_METHODS;
  protected readonly UNIDADES = [StockUnit.Gram, StockUnit.Milliliter, StockUnit.Unit];

  protected data = signal(localISODate());
  protected fornecedor = signal('');
  protected linhas = signal<LinhaCompra[]>([linhaVazia()]);
  /** `null` = ainda não respondeu (a tela exige a resposta). */
  protected teveFrete = signal<boolean | null>(null);
  protected frete = signal('');
  protected teveTransporte = signal<boolean | null>(null);
  protected transporte = signal('');
  protected lancar = signal(true);
  protected contaId = signal('');
  protected categoriaId = signal('');
  protected forma = signal<PaymentMethod>('PIX');
  protected pago = signal(true);
  protected vencimentoPagamento = signal('');
  protected obs = signal('');
  protected salvando = signal(false);

  protected insumos = computed(() =>
    this.svc
      .insumos()
      .filter((i) => i.ativo)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  );
  protected contas = computed(() => this.contasSvc.accounts().filter((c) => c.active));
  protected categorias = computed(() =>
    this.categoriasSvc.categories().filter((c) => c.type === 'expense' && c.active && !c.system),
  );

  private insumoDe(id: string): Insumo | undefined {
    return this.svc.insumos().find((i) => i.id === id);
  }

  /** Unidades de compra que combinam com o insumo da linha (kg/g, L/ml ou un). */
  unidadesDa(l: LinhaCompra): PurchaseUnit[] {
    const i = this.insumoDe(l.insumoId);
    return i ? purchaseUnitsFor(i.unit) : [];
  }

  private valorFrete = computed(() => (this.teveFrete() ? parseNumberBR(this.frete()) : 0));
  private valorTransporte = computed(() =>
    this.teveTransporte() ? parseNumberBR(this.transporte()) : 0,
  );
  protected totalItens = computed(() =>
    this.linhas().reduce((s, l) => s + (l.valor.trim() ? parseNumberBR(l.valor) : 0), 0),
  );
  protected total = computed(() => this.totalItens() + this.valorFrete() + this.valorTransporte());

  /** Custo por kg/L/un de cada linha, já com a parte do frete e do transporte (prévia do que a API grava). */
  protected custos = computed(() => {
    const linhas = this.linhas();
    const totais = linhas.map((l) => (l.valor.trim() ? parseNumberBR(l.valor) : 0));
    const extras = allocateExtraCosts(totais, this.valorFrete() + this.valorTransporte());
    return linhas.map((l, idx) => {
      const i = this.insumoDe(l.insumoId);
      const qtd = l.qtd.trim() ? parseNumberBR(l.qtd) : 0;
      if (!i || !l.unidade || !(qtd > 0) || !l.valor.trim()) return null;
      const base = toBaseQty(qtd, l.unidade, i.unit);
      if (base == null || base <= 0) return null;
      const { unitCost, unitCostNoFreight } = itemUnitCosts(
        totais[idx] ?? 0,
        extras[idx] ?? 0,
        base,
      );
      return {
        comFrete: formatUnitCost(unitCost, i.unit),
        semFrete: formatUnitCost(unitCostNoFreight, i.unit),
        temExtra: (extras[idx] ?? 0) > 0,
      };
    });
  });

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.svc.carregado() ? Promise.resolve() : this.svc.refresh(),
        this.contasSvc.accounts().length ? Promise.resolve() : this.contasSvc.refresh(),
        this.categoriasSvc.categories().length ? Promise.resolve() : this.categoriasSvc.refresh(),
      ]);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível carregar os dados da compra.'));
    }
    const padrao = this.contas().find((c) => c.isDefault) ?? this.contas()[0];
    if (padrao && !this.contaId()) this.contaId.set(padrao.id);
    // A categoria de insumos criada no cadastro (CMV); senão, a primeira despesa de CMV.
    const cmv =
      this.categorias().find((c) => c.name === 'CMV/Insumos') ??
      this.categorias().find((c) => c.dreGroup === 'cmv');
    if (cmv && !this.categoriaId()) this.categoriaId.set(cmv.id);
  }

  setLinha(chave: number, campo: keyof Omit<LinhaCompra, 'chave'>, valor: string): void {
    this.linhas.update((ls) =>
      ls.map((l) => {
        if (l.chave !== chave) return l;
        const nova = { ...l, [campo]: valor };
        // Trocou o insumo: a unidade de compra passa a ser a primeira que combina (kg, L ou un).
        if (campo === 'insumoId') {
          const i = this.insumoDe(valor);
          nova.unidade = i ? (purchaseUnitsFor(i.unit)[0] ?? '') : '';
        }
        return nova;
      }),
    );
  }

  addLinha(): void {
    this.linhas.update((ls) => [...ls, linhaVazia()]);
  }

  removerLinha(chave: number): void {
    this.linhas.update((ls) => (ls.length > 1 ? ls.filter((l) => l.chave !== chave) : ls));
  }

  // ── Cadastro rápido de insumo (sem sair da compra) ──
  protected novoPara = signal<number | null>(null);
  protected novoNome = signal('');
  protected novaUnidade = signal<StockUnit>(StockUnit.Gram);

  abrirNovoInsumo(chave: number): void {
    this.novoNome.set('');
    this.novaUnidade.set(StockUnit.Gram);
    this.novoPara.set(chave);
  }

  async salvarNovoInsumo(): Promise<void> {
    const chave = this.novoPara();
    const nome = this.novoNome().trim();
    if (chave == null) return;
    if (!nome) {
      this.toast.error('Informe o nome do insumo.');
      return;
    }
    try {
      const novo = await this.svc.criarInsumo({ name: nome, unit: this.novaUnidade() });
      this.novoPara.set(null);
      this.setLinha(chave, 'insumoId', novo.id);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível cadastrar o insumo.'));
    }
  }

  /** Mensagem do primeiro problema do formulário, ou null quando dá para salvar. */
  problema(): string | null {
    const linhas = this.linhas();
    for (const [n, l] of linhas.entries()) {
      const pos = linhas.length > 1 ? ` (linha ${n + 1})` : '';
      if (!l.insumoId) return `Escolha o insumo${pos}.`;
      if (!(parseNumberBR(l.qtd) > 0)) return `Informe a quantidade comprada${pos}.`;
      if (!l.unidade) return `Escolha a unidade${pos}.`;
      if (!l.valor.trim()) return `Informe o valor gasto${pos}.`;
    }
    const ids = linhas.map((l) => l.insumoId);
    if (new Set(ids).size !== ids.length) {
      return 'O mesmo insumo aparece duas vezes. Junte numa linha só (ou registre lotes com vencimentos diferentes em compras separadas).';
    }
    if (this.teveFrete() === null) return 'Responda se teve frete.';
    if (this.teveFrete() && !(parseNumberBR(this.frete()) > 0)) return 'Informe o valor do frete.';
    if (this.teveTransporte() === null) return 'Responda se teve custo de transporte.';
    if (this.teveTransporte() && !(parseNumberBR(this.transporte()) > 0))
      return 'Informe o custo do transporte.';
    if (this.lancar()) {
      if (!this.contaId()) return 'Escolha de qual conta saiu o dinheiro.';
      if (!this.categoriaId()) return 'Escolha a categoria da despesa.';
      if (!this.pago() && !this.vencimentoPagamento()) return 'Informe quando vence o pagamento.';
      if (!(this.total() > 0))
        return 'A compra está sem valor. Desmarque o lançamento em Movimentações para registrar só o estoque.';
    }
    return null;
  }

  async salvar(): Promise<void> {
    const erro = this.problema();
    if (erro) {
      this.toast.error(erro);
      return;
    }
    this.salvando.set(true);
    try {
      const r = await this.svc.registrarCompra({
        date: this.data() as unknown as Date,
        ...(this.fornecedor().trim() ? { supplierName: this.fornecedor().trim() } : {}),
        items: this.linhas().map((l) => ({
          stockItemId: l.insumoId,
          qty: parseNumberBR(l.qtd),
          purchaseUnit: l.unidade as PurchaseUnit,
          total: parseNumberBR(l.valor),
          ...(l.vence ? { expiresAt: l.vence as unknown as Date } : {}),
          ...(l.obs.trim() ? { note: l.obs.trim() } : {}),
        })),
        freight: this.valorFrete(),
        transportCost: this.valorTransporte(),
        registerMovement: this.lancar(),
        ...(this.lancar()
          ? {
              accountId: this.contaId(),
              categoryId: this.categoriaId(),
              paymentMethod: PAYMENT_TO_LIB[this.forma()],
              status: this.pago() ? MovementStatus.Settled : MovementStatus.Pending,
              ...(!this.pago() ? { dueDate: this.vencimentoPagamento() as unknown as Date } : {}),
            }
          : {}),
        ...(this.obs().trim() ? { note: this.obs().trim() } : {}),
      });
      this.toast.success(
        r.movementId
          ? `Compra registrada: ${this.linhas().length === 1 ? 'o lote entrou' : 'os lotes entraram'} no estoque e a saída de ${formatBRL(this.total())} foi lançada em Movimentações.`
          : 'Compra registrada no estoque (sem lançamento em Movimentações).',
      );
      this.router.navigate(['/estoque']);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível registrar a compra.'));
    } finally {
      this.salvando.set(false);
    }
  }
}
