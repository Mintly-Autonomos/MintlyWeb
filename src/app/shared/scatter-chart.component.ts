import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { formatBRL, formatCompact } from './format';

export type ScatterShape = 'circle' | 'square' | 'diamond' | 'triangle';

export interface ScatterPoint {
  id: string;
  nome: string;
  categoria: string | null;
  /** Quantidade vendida. */
  x: number;
  /** Margem por unidade, em R$. */
  y: number;
  /** Margem em % do preço (só para o tooltip). */
  margemPct: number;
  grupo: string;
  grupoLabel: string;
  cor: string;
  forma: ScatterShape;
  /** Tamanho do ponto (1 = padrão). P.9: proporcional ao lucro total do prato. */
  escala?: number;
  /** Escreve o nome ao lado do ponto (P.9: dá para ler sem passar o mouse). */
  rotulo?: boolean;
}

/** Nome de um prato no gráfico; `guia` liga ao ponto o nome que precisou se afastar. */
interface Rotulo {
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  texto: string;
  guia: { x1: number; y1: number; x2: number; y2: number } | null;
}

/** Retângulo ocupado por um rótulo no gráfico. */
interface Caixa {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

const M = { top: 18, right: 24, bottom: 44, left: 64 };

/**
 * Dispersão com quatro regiões (quadrantes pelas médias), usada na análise de cardápio.
 * Equivale ao ScatterChart do Recharts do protótipo: regiões coloridas, linhas das médias, formas
 * por grupo, ponto selecionado em destaque e um "fantasma" do preço atual enquanto se simula.
 */
@Component({
  selector: 'app-scatter-chart',
  standalone: true,
  host: { class: 'block relative w-full h-full' },
  template: `
    <div class="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
      <span class="absolute top-2 right-6 text-[11px] font-semibold text-muted-foreground"
        >Melhores</span
      >
      <span class="absolute bottom-14 right-6 text-[11px] font-semibold text-muted-foreground"
        >Populares</span
      >
      <span class="absolute top-2 left-[84px] text-[11px] font-semibold text-muted-foreground"
        >Promissores</span
      >
      <span class="absolute bottom-14 left-[84px] text-[11px] font-semibold text-muted-foreground"
        >Fracos</span
      >
    </div>
    <div class="h-full w-full overflow-x-auto">
      <div class="h-full min-w-[520px] relative">
        <svg
          [attr.viewBox]="'0 0 ' + w() + ' ' + h()"
          class="w-full h-full block"
          role="img"
          aria-label="Dispersão: quantidade vendida por margem em reais de cada prato"
        >
          <!-- grade -->
          @for (t of yTicks(); track t.v) {
            <line
              [attr.x1]="M.left"
              [attr.x2]="w() - M.right"
              [attr.y1]="t.pos"
              [attr.y2]="t.pos"
              stroke="var(--border)"
              stroke-dasharray="3 3"
            />
            <text
              [attr.x]="M.left - 8"
              [attr.y]="t.pos + 4"
              text-anchor="end"
              font-size="11"
              fill="var(--muted-foreground)"
            >
              {{ t.label }}
            </text>
          }
          @for (t of xTicks(); track t.v) {
            <line
              [attr.x1]="t.pos"
              [attr.x2]="t.pos"
              [attr.y1]="M.top"
              [attr.y2]="h() - M.bottom"
              stroke="var(--border)"
              stroke-dasharray="3 3"
            />
            <text
              [attr.x]="t.pos"
              [attr.y]="h() - M.bottom + 16"
              text-anchor="middle"
              font-size="11"
              fill="var(--muted-foreground)"
            >
              {{ t.label }}
            </text>
          }

          <!-- regiões -->
          <rect
            [attr.x]="mx()"
            [attr.y]="M.top"
            [attr.width]="w() - M.right - mx()"
            [attr.height]="my() - M.top"
            fill="var(--success)"
            fill-opacity="0.05"
          />
          <rect
            [attr.x]="mx()"
            [attr.y]="my()"
            [attr.width]="w() - M.right - mx()"
            [attr.height]="h() - M.bottom - my()"
            fill="var(--ocean)"
            fill-opacity="0.05"
          />
          <rect
            [attr.x]="M.left"
            [attr.y]="M.top"
            [attr.width]="mx() - M.left"
            [attr.height]="my() - M.top"
            fill="var(--warning)"
            fill-opacity="0.05"
          />
          <rect
            [attr.x]="M.left"
            [attr.y]="my()"
            [attr.width]="mx() - M.left"
            [attr.height]="h() - M.bottom - my()"
            fill="var(--muted-foreground)"
            fill-opacity="0.04"
          />

          <!-- médias -->
          <line
            [attr.x1]="mx()"
            [attr.x2]="mx()"
            [attr.y1]="M.top"
            [attr.y2]="h() - M.bottom"
            stroke="var(--muted-foreground)"
            stroke-dasharray="5 5"
            stroke-opacity="0.6"
          />
          <line
            [attr.x1]="M.left"
            [attr.x2]="w() - M.right"
            [attr.y1]="my()"
            [attr.y2]="my()"
            stroke="var(--muted-foreground)"
            stroke-dasharray="5 5"
            stroke-opacity="0.6"
          />

          <!-- rótulos dos eixos -->
          <text
            [attr.x]="(M.left + w() - M.right) / 2"
            [attr.y]="h() - 6"
            text-anchor="middle"
            font-size="11"
            fill="var(--muted-foreground)"
          >
            Vende pouco → vende muito
          </text>
          <text
            [attr.transform]="'translate(14 ' + (M.top + h() - M.bottom) / 2 + ') rotate(-90)'"
            text-anchor="middle"
            font-size="11"
            fill="var(--muted-foreground)"
          >
            Margem por unidade (R$) ↑
          </text>

          <!-- preço atual (fantasma) enquanto se simula -->
          @if (ghost; as g) {
            <circle
              [attr.cx]="px(g.x)"
              [attr.cy]="py(g.y)"
              r="9"
              fill="var(--muted-foreground)"
              fill-opacity="0.18"
              stroke="var(--muted-foreground)"
              stroke-dasharray="3 3"
            >
              <title>Preço atual</title>
            </circle>
          }

          <!-- pratos -->
          @for (p of points; track p.id) {
            <g
              class="cursor-pointer"
              tabindex="0"
              role="button"
              [attr.aria-label]="
                p.nome + ': ' + p.x + ' vendidos, margem de ' + fmtBRL(p.y) + ' por unidade'
              "
              (click)="pointClick.emit(p.id)"
              (keydown.enter)="pointClick.emit(p.id)"
              (mouseenter)="hover.set(p.id)"
              (mouseleave)="hover.set(null)"
              (focus)="hover.set(p.id)"
              (blur)="hover.set(null)"
            >
              <g
                [attr.transform]="
                  'translate(' +
                  px(p.x) +
                  ' ' +
                  py(p.y) +
                  ') scale(' +
                  (p.escala ?? 1) +
                  ') translate(' +
                  -px(p.x) +
                  ' ' +
                  -py(p.y) +
                  ')'
                "
              >
                @switch (p.forma) {
                  @case ('square') {
                    <rect
                      [attr.x]="px(p.x) - 7"
                      [attr.y]="py(p.y) - 7"
                      width="14"
                      height="14"
                      [attr.fill]="p.cor"
                      fill-opacity="0.9"
                      stroke="var(--card)"
                    />
                  }
                  @case ('diamond') {
                    <rect
                      [attr.x]="px(p.x) - 6"
                      [attr.y]="py(p.y) - 6"
                      width="12"
                      height="12"
                      [attr.transform]="'rotate(45 ' + px(p.x) + ' ' + py(p.y) + ')'"
                      [attr.fill]="p.cor"
                      fill-opacity="0.9"
                      stroke="var(--card)"
                    />
                  }
                  @case ('triangle') {
                    <polygon
                      [attr.points]="triangle(px(p.x), py(p.y))"
                      [attr.fill]="p.cor"
                      fill-opacity="0.9"
                      stroke="var(--card)"
                    />
                  }
                  @default {
                    <circle
                      [attr.cx]="px(p.x)"
                      [attr.cy]="py(p.y)"
                      r="8"
                      [attr.fill]="p.cor"
                      fill-opacity="0.9"
                      stroke="var(--card)"
                    />
                  }
                }
              </g>
              @if (rotulos().get(p.id); as r) {
                @if (r.guia; as g) {
                  <line
                    [attr.x1]="g.x1"
                    [attr.y1]="g.y1"
                    [attr.x2]="g.x2"
                    [attr.y2]="g.y2"
                    stroke="var(--muted-foreground)"
                    stroke-width="1"
                    stroke-opacity="0.6"
                    class="pointer-events-none"
                  />
                }
                <text
                  [attr.x]="r.x"
                  [attr.y]="r.y"
                  [attr.text-anchor]="r.anchor"
                  font-size="10.5"
                  fill="var(--foreground)"
                  class="pointer-events-none select-none"
                  data-testid="rotulo-prato"
                  [attr.data-prato]="p.id"
                >
                  {{ r.texto }}
                </text>
              }
              @if (p.id === selectedId) {
                <circle
                  [attr.cx]="px(p.x)"
                  [attr.cy]="py(p.y)"
                  r="13"
                  fill="none"
                  stroke="var(--ocean)"
                  stroke-width="2"
                />
              }
            </g>
          }
        </svg>

        @if (tip(); as t) {
          <div
            class="m3-card m3-elev rounded-xl px-3 py-2 text-[12px] max-w-[240px] pointer-events-none absolute z-20"
            [style.left.px]="t.left"
            [style.top.px]="t.top"
          >
            <div class="font-semibold">{{ t.p.nome }}</div>
            @if (t.p.categoria) {
              <div class="text-muted-foreground">{{ t.p.categoria }}</div>
            }
            <div class="mt-1 tabular-nums">
              {{ t.p.x }} vendidos · {{ fmtBRL(t.p.y) }} de lucro por unidade ({{
                t.p.margemPct.toFixed(0)
              }}%)
            </div>
            <div class="mt-1 font-semibold">{{ t.p.grupoLabel }}</div>
          </div>
        }
      </div>
    </div>
  `,
})
export class ScatterChartComponent implements OnInit, OnDestroy {
  private readonly _points = signal<ScatterPoint[]>([]);
  @Input() set points(value: ScatterPoint[]) {
    this._points.set(value);
  }
  get points(): ScatterPoint[] {
    return this._points();
  }
  private readonly _ghost = signal<{ x: number; y: number } | null>(null);
  @Input() set ghost(value: { x: number; y: number } | null) {
    this._ghost.set(value);
  }
  get ghost(): { x: number; y: number } | null {
    return this._ghost();
  }
  private readonly _selectedId = signal<string | null>(null);
  @Input() set selectedId(value: string | null) {
    this._selectedId.set(value);
  }
  get selectedId(): string | null {
    return this._selectedId();
  }
  private readonly _mediaX = signal<number>(0);
  @Input() set mediaX(value: number) {
    this._mediaX.set(value);
  }
  get mediaX(): number {
    return this._mediaX();
  }
  private readonly _mediaY = signal<number>(0);
  @Input() set mediaY(value: number) {
    this._mediaY.set(value);
  }
  get mediaY(): number {
    return this._mediaY();
  }
  private readonly _xMax = signal<number>(1);
  @Input() set xMax(value: number) {
    this._xMax.set(value);
  }
  get xMax(): number {
    return this._xMax();
  }
  private readonly _yMin = signal<number>(0);
  @Input() set yMin(value: number) {
    this._yMin.set(value);
  }
  get yMin(): number {
    return this._yMin();
  }
  private readonly _yMax = signal<number>(100);
  @Input() set yMax(value: number) {
    this._yMax.set(value);
  }
  get yMax(): number {
    return this._yMax();
  }
  @Output() pointClick = new EventEmitter<string>();

  protected readonly M = M;
  protected readonly fmtBRL = formatBRL;
  protected hover = signal<string | null>(null);
  protected size = signal({ w: 720, h: 520 });
  protected w = computed(() => this.size().w);
  protected h = computed(() => this.size().h);

  private el = inject(ElementRef<HTMLElement>);
  private resizeObserver?: ResizeObserver;

  ngOnInit(): void {
    const host = this.el.nativeElement as HTMLElement;
    const measure = () => {
      const r = host.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        this.size.set({ w: Math.max(520, Math.round(r.width)), h: Math.round(r.height) });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(measure);
      this.resizeObserver.observe(host);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  px(x: number): number {
    const span = this.xMax || 1;
    return M.left + (x / span) * (this.w() - M.left - M.right);
  }

  py(y: number): number {
    const span = this.yMax - this.yMin || 1;
    return this.h() - M.bottom - ((y - this.yMin) / span) * (this.h() - M.top - M.bottom);
  }

  // Métodos (não computed): dependem dos @Input, que não são signals.
  protected mx(): number {
    return this.px(this.mediaX);
  }
  protected my(): number {
    return this.py(this.mediaY);
  }

  protected triangle(cx: number, cy: number): string {
    return `${cx},${cy - 8} ${cx + 8},${cy + 7} ${cx - 8},${cy + 7}`;
  }

  protected xTicks(): { v: number; pos: number; label: string }[] {
    return [0, 1, 2, 3, 4].map((i) => {
      const v = (this.xMax * i) / 4;
      return { v, pos: this.px(v), label: String(Math.round(v)) };
    });
  }

  protected yTicks(): { v: number; pos: number; label: string }[] {
    return [0, 1, 2, 3, 4].map((i) => {
      const v = this.yMin + ((this.yMax - this.yMin) * i) / 4;
      return { v, pos: this.py(v), label: `R$ ${formatCompact(Math.round(v))}` };
    });
  }

  /**
   * Onde vai o nome de cada prato. Testa os lugares em volta do PRÓPRIO ponto, do mais perto para o mais longe, e fica
   * com o de menor custo: encostar em outro nome, cobrir o ponto de outro prato ou ficar mais perto de outro ponto do
   * que do seu custam caro (reteste 30/11: "Sashimi" caía em cima do ponto do Uramaki e parecia o nome dele). Nome que
   * precisou se afastar ganha uma linha fina até o ponto (`guia`). Nenhum nome some nem sai da área do gráfico.
   */
  protected rotulos(): Map<string, Rotulo> {
    const out = new Map<string, Rotulo>();
    const caixas: Caixa[] = [];
    const larguraLetra = 5.9;
    const altura = 12;
    const esq = M.left - 4;
    const dir = this.w() - M.right + 4;
    const topo = M.top - 6;
    const base = this.h() - M.bottom + 4;
    const pontos = this.points.map((p) => ({
      id: p.id,
      x: this.px(p.x),
      y: this.py(p.y),
      r: 8 * (p.escala ?? 1) + 1,
    }));
    const area = (c: Caixa, d: Caixa) =>
      Math.max(0, Math.min(c.x2, d.x2) - Math.max(c.x1, d.x1)) *
      Math.max(0, Math.min(c.y2, d.y2) - Math.max(c.y1, d.y1));
    const distancia = (c: Caixa, q: { x: number; y: number }) =>
      Math.hypot(Math.max(c.x1 - q.x, 0, q.x - c.x2), Math.max(c.y1 - q.y, 0, q.y - c.y2));
    const ordem = [...this.points].filter((p) => p.rotulo).sort((p, q) => q.x * q.y - p.x * p.y);
    for (const p of ordem) {
      const texto = p.nome.length > 18 ? p.nome.slice(0, 17) + '…' : p.nome;
      const larg = texto.length * larguraLetra;
      const eu = pontos.find((q) => q.id === p.id)!;
      const raio = 9 * (p.escala ?? 1) + 4;
      let melhor: { r: Rotulo; box: Caixa; custo: number } | null = null;
      for (const dy of [0, -14, 14, -28, 28, -42, 42]) {
        for (const anchor of ['start', 'end', 'middle'] as const) {
          // Centrado só acima ou abaixo do ponto: na altura dele cobriria o próprio ponto.
          if (anchor === 'middle' && Math.abs(dy) < 14) continue;
          const desvio = anchor === 'middle' ? Math.sign(dy) * (raio - 9) : 0;
          const bruto =
            anchor === 'start'
              ? eu.x + raio
              : anchor === 'end'
                ? eu.x - raio - larg
                : eu.x - larg / 2;
          const x1 = Math.min(Math.max(bruto, esq), dir - larg);
          // Empurrado pela borda: na altura do ponto cobriria o próprio ponto, então só vale acima ou abaixo.
          if (x1 !== bruto && Math.abs(dy) < 14) continue;
          const y = eu.y + 4 + dy + desvio;
          const box = { x1, x2: x1 + larg, y1: y - altura + 2, y2: y + 2 };
          if (box.y1 < topo || box.y2 > base) continue;
          let custo = Math.abs(dy) * 1.5 + (anchor === 'end' ? 2 : anchor === 'middle' ? 4 : 0);
          for (const c of caixas) custo += area(c, box) * 4;
          const meu = distancia(box, eu);
          for (const q of pontos) {
            if (q.id === p.id) continue;
            custo += area({ x1: q.x - q.r, x2: q.x + q.r, y1: q.y - q.r, y2: q.y + q.r }, box) * 6;
            if (distancia(box, q) < meu) custo += 60;
          }
          if (melhor && custo >= melhor.custo) continue;
          const x = anchor === 'start' ? x1 : anchor === 'end' ? x1 + larg : x1 + larg / 2;
          const perto = { x: Math.min(Math.max(eu.x, x1), x1 + larg), y: dy < 0 ? box.y2 : box.y1 };
          const guia = Math.abs(dy) >= 28 ? { x1: eu.x, y1: eu.y, x2: perto.x, y2: perto.y } : null;
          melhor = { r: { x, y, anchor, texto, guia }, box, custo };
        }
      }
      if (!melhor) continue;
      caixas.push(melhor.box);
      out.set(p.id, melhor.r);
    }
    return out;
  }

  protected tip(): { p: ScatterPoint; left: number; top: number } | null {
    const id = this.hover();
    const p = id ? this.points.find((x) => x.id === id) : undefined;
    if (!p) return null;
    const left = Math.min(Math.max(8, this.px(p.x) + 14), this.w() - 250);
    const top = Math.max(8, this.py(p.y) - 70);
    return { p, left, top };
  }
}
