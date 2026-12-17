import { Location } from '@angular/common';
import {
  PURCHASE_UNIT_LABEL,
  PurchaseUnit,
  RECIPE_LINES_MAX,
  SALES_PROFILE_ELASTICITY,
  SALES_PROFILE_LABEL,
  SalesProfile,
  StockUnit,
  formatUnitCost,
  purchaseUnitsFor,
  recipeCost,
  suggestSalesProfile,
  toBaseQty,
} from 'mintly-lib';
import type { RecipeCost, RecipeLine, RecipeStockInfo } from 'mintly-lib';
import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';
import { ToggleComponent } from '../../shared/toggle.component';
import { ChipComponent } from '../../shared/chip.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { ToastService } from '../../shared/toast.service';
import { MoneyInputDirective } from '../../shared/money-input.directive';
import { moneyToInput } from '../../shared/money-input';
import { normalizeDishName } from '../../shared/dish-match';
import { formatBRL } from '../../shared/format';
import { CardapioService, Prato } from '../../services/cardapio.service';
import { parseNumberBR } from '../../services/movimentacoes.service';
import {
  diasSemRevisao,
  incompleto,
  precisaRevisar,
  tempoLabel,
} from '../../services/cardapio.builder';
import { AuthService } from '../../services/auth.service';
import { EstoqueService, Insumo } from '../../services/estoque.service';
import { ModalComponent } from '../../shared/modal.component';
import { FOTO_PRATO_ACCEPT, comprimirFotoPrato } from '../../shared/foto-prato';

/** Uma linha da ficha técnica sendo editada (a quantidade ainda como texto, na unidade escolhida). */
export interface LinhaFicha {
  chave: number;
  stockItemId: string;
  qtd: string;
  unidade: PurchaseUnit;
}

/** Unidade em que a ficha mostra cada medida: porção se pesa em gramas e ml. */
const UNIDADE_FICHA: Record<StockUnit, PurchaseUnit> = {
  [StockUnit.Gram]: PurchaseUnit.G,
  [StockUnit.Milliliter]: PurchaseUnit.Ml,
  [StockUnit.Unit]: PurchaseUnit.Un,
};

const INPUT =
  'h-10 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-mint/40 focus:border-mint';

const FORM_VAZIO = { nome: '', categoria: '', preco: '', custo: '' };

/** Por quanto tempo o prato vindo do sino/simulador fica marcado antes de o destaque sumir. */
export const DESTAQUE_MS = 4000;

/**
 * Cardápio: onde o dono vê e edita os pratos (cadastrar, mudar preço, custo e categoria, inativar).
 * A análise e a simulação de preço ficam em Previsões, que só sugere; aqui é onde se muda.
 */
@Component({
  selector: 'app-cardapio',
  standalone: true,
  imports: [
    IconComponent,
    ChipComponent,
    EmptyStateComponent,
    MoneyInputDirective,
    ModalComponent,
    RouterLink,
    ToggleComponent,
  ],
  templateUrl: './cardapio.component.html',
})
export class CardapioComponent implements OnInit, OnDestroy {
  /** Perfil Operação (E.3) só consulta: a API recusa criar e editar. */
  protected podeEditar = inject(AuthService).podeMudarCadastros;
  private svc = inject(CardapioService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private estoque = inject(EstoqueService);

  protected readonly fmtBRL = formatBRL;
  protected readonly inputClass = INPUT;

  protected loading = this.svc.loading;
  protected categorias = this.svc.categorias;

  // ── Perfil de venda das categorias (elasticidade padrão do simulador de preço) ──
  protected readonly PERFIS = [
    SalesProfile.Counter,
    SalesProfile.Everyday,
    SalesProfile.Drink,
    SalesProfile.Order,
  ];
  protected readonly PERFIL_LABEL = SALES_PROFILE_LABEL;
  protected readonly PERFIL_E = SALES_PROFILE_ELASTICITY;
  /** Escolhas ainda não salvas (categoria → perfil). */
  protected perfisEdit = signal<Record<string, SalesProfile>>({});
  protected salvandoPerfis = signal(false);
  /** Uma linha por categoria do cardápio: o perfil salvo, o editado ou o sugerido pelo nome. */
  protected linhasPerfil = computed(() => {
    const salvos = new Map(
      this.svc.perfis().map((p) => [p.category.toLocaleLowerCase('pt-BR'), p.profile]),
    );
    const edit = this.perfisEdit();
    return this.categorias().map((cat) => {
      const salvo = salvos.get(cat.toLocaleLowerCase('pt-BR'));
      const perfil = edit[cat] ?? salvo ?? suggestSalesProfile(cat);
      return {
        categoria: cat,
        perfil,
        sugerido: !salvo && !edit[cat],
        mudou: edit[cat] !== undefined && edit[cat] !== salvo,
      };
    });
  });
  protected perfisMudaram = computed(() => this.linhasPerfil().some((l) => l.mudou));

  setPerfil(categoria: string, perfil: string): void {
    this.perfisEdit.update((m) => ({ ...m, [categoria]: perfil as SalesProfile }));
  }

  /** Salva o perfil de TODAS as categorias (as sugeridas também, para ficarem confirmadas). */
  async salvarPerfis(): Promise<void> {
    this.salvandoPerfis.set(true);
    try {
      await this.svc.salvarPerfis(
        this.linhasPerfil().map((l) => ({ category: l.categoria, profile: l.perfil })),
      );
      this.perfisEdit.set({});
      this.toast.success('Perfis de venda salvos.');
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível salvar os perfis de venda.'));
    } finally {
      this.salvandoPerfis.set(false);
    }
  }
  /** Ativos primeiro, depois por nome. */
  protected pratos = computed(() =>
    [...this.svc.pratos()].sort(
      (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'pt-BR'),
    ),
  );

  protected busca = signal('');
  /** Pratos inativos ficam escondidos da lista; "Mostrar inativos" traz eles de volta (para reativar). */
  protected mostrarInativos = signal(false);
  /** A lista antes da busca: todos os pratos, ou só os ativos. */
  protected base = computed(() =>
    this.mostrarInativos() ? this.pratos() : this.pratos().filter((p) => p.active),
  );
  protected visiveis = computed(() => {
    const q = normalizeDishName(this.busca());
    if (!q) return this.base();
    return this.base().filter(
      (p) =>
        normalizeDishName(p.name).includes(q) || normalizeDishName(p.category ?? '').includes(q),
    );
  });
  protected inativos = computed(() => this.pratos().filter((p) => !p.active).length);
  protected incompletos = computed(() => this.pratos().filter(incompleto).length);

  protected adding = signal(false);
  protected busyId = signal<string | null>(null);
  protected editandoId = signal<string | null>(null);
  protected precoEditandoId = signal<string | null>(null);
  protected destaque = signal<string | null>(null);
  /** Preço vindo do simulador (Previsões): abre o editor de preço já preenchido para a pessoa só confirmar. */
  protected sugerido = signal<{ id: string; price: number } | null>(null);
  protected f = signal({ ...FORM_VAZIO });
  protected precoEditado = signal('');

  /** Prato a destacar (vem do sino: "Rever preço"). */
  private pendingFocus: string | null = null;
  private pendingPrice: number | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    // Quando os pratos chegam, destaca o pedido pelo sino.
    effect(() => {
      this.svc.pratos();
      this.tryFocus();
    });
    // Fase 2: as fotos vêm à parte (a lista só diz quando cada uma mudou).
    effect(() => {
      const pratos = this.svc.pratos();
      untracked(() => void this.svc.carregarFotos(pratos));
    });
  }

  // ── Fase 2: ficha técnica e foto do prato ──
  protected readonly fotos = this.svc.fotos;
  protected readonly FOTO_ACCEPT = FOTO_PRATO_ACCEPT;
  protected readonly UNIDADE_LABEL = PURCHASE_UNIT_LABEL;
  protected readonly LINHAS_MAX = RECIPE_LINES_MAX;
  protected readonly fmtCustoUnidade = formatUnitCost;
  /** Prato com o modal "Ficha e foto" aberto. */
  protected fichaId = signal<string | null>(null);
  protected fichaPrato = computed(
    () => this.svc.pratos().find((p) => p.id === this.fichaId()) ?? null,
  );
  protected linhas = signal<LinhaFicha[]>([]);
  protected salvandoFicha = signal(false);
  protected enviandoFoto = signal(false);
  private proximaChave = 1;

  protected insumosEstoque = this.estoque.insumos;
  protected estoqueCarregado = this.estoque.carregado;
  protected insumoPorId = computed(() => new Map(this.estoque.insumos().map((i) => [i.id, i])));
  /** Insumos que podem entrar numa linha: os ativos, mais o que a linha já usa (mesmo inativo). */
  protected opcoesInsumo(linha: LinhaFicha): Insumo[] {
    return this.estoque
      .insumos()
      .filter((i) => i.ativo || i.id === linha.stockItemId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }
  protected unidadesDe(linha: LinhaFicha): PurchaseUnit[] {
    const i = this.insumoPorId().get(linha.stockItemId);
    return i ? purchaseUnitsFor(i.unit as StockUnit) : [];
  }

  /** A ficha em edição, convertida para a unidade-base. Linhas incompletas ficam de fora. */
  protected fichaEditada = computed<RecipeLine[]>(() => {
    const out: RecipeLine[] = [];
    for (const l of this.linhas()) {
      const i = this.insumoPorId().get(l.stockItemId);
      const n = this.num(l.qtd);
      if (!i || !(n > 0)) continue;
      const base = toBaseQty(n, l.unidade, i.unit as StockUnit);
      if (base !== null && base > 0) out.push({ stockItemId: l.stockItemId, qty: base });
    }
    return out;
  });

  /** Custo da porção calculado na hora, com o custo atual de cada insumo (o mesmo cálculo da API). */
  protected fichaCusto = computed<RecipeCost>(() => {
    const info = new Map<string, RecipeStockInfo>();
    for (const i of this.estoque.insumos()) {
      info.set(i.id, {
        qtyOnHand: i.qtyOnHand,
        avgUnitCost: i.avgUnitCost,
        lastUnitCost: i.lastUnitCost,
      });
    }
    return recipeCost(this.fichaEditada(), info);
  });

  /** Custo de uma linha da ficha (para mostrar ao lado dela). */
  protected custoLinha(linha: LinhaFicha): number | null {
    const c = this.fichaCusto().lines.find((l) => l.stockItemId === linha.stockItemId);
    return c ? c.cost : null;
  }

  protected semCompra(linha: LinhaFicha): boolean {
    return !!this.fichaCusto().lines.find((l) => l.stockItemId === linha.stockItemId)?.noCost;
  }

  /** Motivo para não salvar a ficha, ou `null`. */
  protected problemaFicha = computed<string | null>(() => {
    const ls = this.linhas();
    if (ls.some((l) => !l.stockItemId)) return 'Escolha o insumo de cada linha (ou tire a linha).';
    if (ls.some((l) => !(this.num(l.qtd) > 0)))
      return 'Informe quanto de cada insumo vai numa porção.';
    const ids = ls.map((l) => l.stockItemId);
    if (new Set(ids).size !== ids.length)
      return 'Cada insumo entra uma vez só: some as quantidades na mesma linha.';
    return null;
  });

  abrirFicha(p: Prato): void {
    this.fichaId.set(p.id);
    this.linhas.set(
      (p.recipe ?? []).map((l) => {
        const i = this.insumoPorId().get(l.stockItemId);
        return {
          chave: this.proximaChave++,
          stockItemId: l.stockItemId,
          qtd: String(l.qty).replace('.', ','),
          unidade: i ? UNIDADE_FICHA[i.unit as StockUnit] : PurchaseUnit.G,
        };
      }),
    );
    // Insumos com o custo de agora: a conta da ficha usa o custo médio dos lotes.
    this.estoque.refresh().catch(() => this.toast.error('Não foi possível carregar os insumos.'));
  }

  fecharFicha(): void {
    this.fichaId.set(null);
    this.linhas.set([]);
  }

  addLinha(): void {
    if (this.linhas().length >= RECIPE_LINES_MAX) return;
    this.linhas.update((ls) => [
      ...ls,
      { chave: this.proximaChave++, stockItemId: '', qtd: '', unidade: PurchaseUnit.G },
    ]);
  }

  removerLinha(chave: number): void {
    this.linhas.update((ls) => ls.filter((l) => l.chave !== chave));
  }

  setLinha(chave: number, campo: 'stockItemId' | 'qtd' | 'unidade', valor: string): void {
    this.linhas.update((ls) =>
      ls.map((l) => {
        if (l.chave !== chave) return l;
        if (campo !== 'stockItemId') return { ...l, [campo]: valor };
        const i = this.insumoPorId().get(valor);
        // Trocou o insumo: a unidade passa a ser a dele (gramas, ml ou unidade).
        return {
          ...l,
          stockItemId: valor,
          unidade: i ? UNIDADE_FICHA[i.unit as StockUnit] : l.unidade,
        };
      }),
    );
  }

  async salvarFicha(): Promise<void> {
    const p = this.fichaPrato();
    const problema = this.problemaFicha();
    if (!p) return;
    if (problema) {
      this.toast.error(problema);
      return;
    }
    const recipe = this.fichaEditada();
    this.salvandoFicha.set(true);
    try {
      await this.svc.salvarFicha(p.id, recipe);
      const custo = this.svc.pratos().find((x) => x.id === p.id)?.cost ?? 0;
      this.toast.success(
        recipe.length
          ? `Ficha técnica salva. O custo de ${p.name} agora é ${formatBRL(custo)} e acompanha o custo dos insumos.`
          : `Ficha técnica removida. O custo de ${p.name} volta a ser digitado.`,
      );
      this.fecharFicha();
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível salvar a ficha técnica.'));
    } finally {
      this.salvandoFicha.set(false);
    }
  }

  async removerFicha(): Promise<void> {
    this.linhas.set([]);
    await this.salvarFicha();
  }

  async escolherFoto(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const p = this.fichaPrato();
    if (!file || !p) return;
    this.enviandoFoto.set(true);
    try {
      const url = await comprimirFotoPrato(file);
      await this.svc.salvarFoto(p.id, url);
      this.toast.success(`Foto de ${p.name} salva.`);
    } catch (err) {
      this.toast.error(
        err instanceof Error && !('status' in err)
          ? err.message
          : this.svc.errorMessage(err, 'Não foi possível salvar a foto.'),
      );
    } finally {
      this.enviandoFoto.set(false);
    }
  }

  async removerFoto(): Promise<void> {
    const p = this.fichaPrato();
    if (!p) return;
    this.enviandoFoto.set(true);
    try {
      await this.svc.removerFoto(p.id);
      this.toast.success(`Foto de ${p.name} removida.`);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível remover a foto.'));
    } finally {
      this.enviandoFoto.set(false);
    }
  }

  ngOnDestroy(): void {
    this.timers.forEach(clearTimeout);
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.pendingFocus = params.get('item');
    const preco = params.get('preco');
    const valor = preco === null || preco.trim() === '' ? NaN : Number(preco);
    this.pendingPrice = Number.isFinite(valor) && valor >= 0 ? valor : null;
    this.tryFocus();
    this.svc.refresh().catch(() => this.toast.error('Não foi possível carregar o cardápio.'));
  }

  private tryFocus(): void {
    const id = this.pendingFocus;
    const prato = id ? this.svc.pratos().find((x) => x.id === id) : undefined;
    if (!id || !prato) return;
    this.pendingFocus = null;
    this.destaque.set(id);
    // Veio do simulador com um preço: abre "Mudar preço" já com o valor, é só confirmar em Salvar.
    const preco = this.pendingPrice;
    this.pendingPrice = null;
    if (preco !== null && prato.active && Math.abs(preco - prato.price) >= 0.005) {
      this.iniciarPreco(prato);
      this.precoEditado.set(moneyToInput(preco));
      this.sugerido.set({ id, price: preco });
    }
    // O pedido já foi atendido: tira os parâmetros do endereço (recarregar não reabre o editor).
    this.location.replaceState('/cardapio');
    this.timers.push(
      setTimeout(
        () =>
          document
            .getElementById('cardapio-item-' + id)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        250,
      ),
      // O destaque chama a atenção para o prato e some; não fica marcado para sempre.
      setTimeout(() => this.destaque.set(null), DESTAQUE_MS),
    );
  }

  protected revisar(p: Prato): boolean {
    return precisaRevisar(p, new Date());
  }

  protected revisadoLabel(p: Prato): string {
    return tempoLabel(diasSemRevisao(p, new Date()));
  }

  /** Quanto do preço sobra depois do custo, em %; "—" enquanto o custo não foi informado. */
  /** Reunião 07/12: quanto sobra de cada unidade, em R$ (preço − custo). */
  protected margemReaisLabel(p: Prato): string {
    if (!(p.cost > 0) || !(p.price > 0)) return '—';
    return formatBRL(p.price - p.cost);
  }

  protected margemLabel(p: Prato): string {
    if (!(p.cost > 0) || !(p.price > 0)) return '—';
    const pct = ((p.price - p.cost) / p.price) * 100;
    return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
  }

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected setF(campo: 'nome' | 'categoria' | 'preco' | 'custo', valor: string): void {
    this.f.update((v) => ({ ...v, [campo]: valor }));
  }

  private num(v: string): number {
    return parseNumberBR(v);
  }

  toggleAdd(): void {
    this.adding.update((v) => !v);
    this.f.set({ ...FORM_VAZIO });
  }

  /** Nome e preço maior que zero: sem isso o botão "Adicionar" fica desabilitado. */
  protected podeAdicionar(): boolean {
    const v = this.f();
    return !!v.nome.trim() && v.preco.trim() !== '' && this.num(v.preco) > 0;
  }

  /** Custo maior que o preço: cada venda dá prejuízo. Avisa, mas deixa cadastrar (pode ser promoção). */
  protected margemNegativa(): boolean {
    const v = this.f();
    if (v.preco.trim() === '' || v.custo.trim() === '') return false;
    return this.num(v.custo) > this.num(v.preco);
  }

  async adicionar(): Promise<void> {
    const v = this.f();
    const preco = this.num(v.preco);
    const custo = v.custo.trim() === '' ? 0 : this.num(v.custo);
    if (!this.podeAdicionar()) {
      this.toast.error('Informe o nome e um preço maior que zero.');
      return;
    }
    if (!(custo >= 0)) {
      this.toast.error('O custo não pode ser negativo.');
      return;
    }
    this.busyId.set('novo');
    try {
      await this.svc.create({
        name: v.nome.trim(),
        price: preco,
        category: v.categoria.trim() || undefined,
        cost: custo,
      });
      this.adding.set(false);
      this.toast.success('Prato adicionado ao cardápio.');
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }

  iniciarEdicao(p: Prato): void {
    this.precoEditandoId.set(null);
    this.editandoId.set(p.id);
    this.f.set({
      nome: p.name,
      categoria: p.category ?? '',
      preco: moneyToInput(p.price),
      custo: p.cost ? moneyToInput(p.cost) : '',
    });
  }

  cancelarEdicao(): void {
    this.editandoId.set(null);
  }

  async salvarEdicao(p: Prato): Promise<void> {
    const v = this.f();
    const custo = v.custo.trim() === '' ? 0 : this.num(v.custo);
    const preco = this.num(v.preco);
    if (!v.nome.trim()) {
      this.toast.error('O prato precisa de um nome.');
      return;
    }
    if (v.preco.trim() === '' || !(preco >= 0)) {
      this.toast.error('Informe um preço válido.');
      return;
    }
    if (!(custo >= 0)) {
      this.toast.error('O custo não pode ser negativo.');
      return;
    }
    this.busyId.set(p.id);
    try {
      await this.svc.update(p.id, {
        name: v.nome.trim(),
        category: v.categoria.trim(),
        // Com ficha técnica o custo é calculado pela API: não se manda.
        ...(p.recipe?.length ? {} : { cost: custo }),
      });
      // Preço só vai pelo endpoint próprio quando mudou: é ele que conta como revisão de preço.
      if (preco !== p.price) await this.svc.changePrice(p.id, preco);
      this.editandoId.set(null);
      this.toast.success('Dados do prato atualizados.');
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }

  iniciarPreco(p: Prato): void {
    this.editandoId.set(null);
    this.precoEditandoId.set(p.id);
    this.precoEditado.set(moneyToInput(p.price));
  }

  async salvarPreco(p: Prato): Promise<void> {
    const preco = this.num(this.precoEditado());
    if (this.precoEditado().trim() === '' || !(preco >= 0)) {
      this.toast.error('Informe um preço válido.');
      return;
    }
    this.busyId.set(p.id);
    try {
      await this.svc.changePrice(p.id, preco);
      this.precoEditandoId.set(null);
      this.sugerido.set(null);
      this.toast.success(
        preco === p.price
          ? `Preço de ${p.name} mantido.`
          : `Preço de ${p.name} atualizado. As vendas já lançadas continuam com o preço antigo.`,
      );
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }

  async manterPreco(p: Prato): Promise<void> {
    this.busyId.set(p.id);
    try {
      await this.svc.keepPrice(p.id);
      this.toast.success(`Certo! Só voltamos a avisar sobre ${p.name} daqui a uns 5 meses e meio.`);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }

  /** "Desfazer" do aviso de inativação: o prato volta como estava. */
  private async reativar(p: Prato): Promise<void> {
    try {
      await this.svc.setActive(p.id, true);
      this.toast.success(`${p.name} voltou ao cardápio.`);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    }
  }

  async alternarAtivo(p: Prato): Promise<void> {
    this.busyId.set(p.id);
    try {
      await this.svc.setActive(p.id, !p.active);
      if (p.active) {
        this.toast.successWithAction(
          `${p.name} foi inativado e saiu da lista. Para reativar, use "Mostrar inativos".`,
          { label: 'Desfazer', run: () => this.reativar(p) },
        );
      }
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }
}
