import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX } from 'mintly-lib';
import type { Announcement } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { ToastService } from '../../shared/toast.service';
import { quando } from './admin-format';
import { BOTAO, CAMPO } from './admin-ui';

/** Comunicados: e-mail para todos os donos e/ou aviso no sininho de todo mundo. */
@Component({
  selector: 'app-admin-comunicados',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="space-y-5">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Comunicados</h1>
        <p class="text-sm text-muted-foreground mt-1">
          O e-mail vai para o dono de cada restaurante (menos os banidos). O sininho aparece para
          todo mundo por {{ diasSino }} dias, até a pessoa marcar como lido.
        </p>
      </div>

      <form (ngSubmit)="enviar()" class="m3-card p-4 space-y-3" data-testid="admin-comunicado">
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Título</span>
          <input name="titulo" [(ngModel)]="titulo" [attr.maxlength]="tituloMax" [class]="campo" />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Texto</span>
          <textarea
            name="texto"
            [(ngModel)]="texto"
            rows="5"
            [attr.maxlength]="textoMax"
            class="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
          ></textarea>
        </label>
        <div class="flex flex-wrap gap-4 text-sm">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" name="email" [(ngModel)]="porEmail" /> Mandar por e-mail aos
            donos
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" name="sino" [(ngModel)]="noSino" /> Mostrar no sininho
          </label>
        </div>
        <div class="flex justify-end">
          <button
            type="submit"
            [class]="botao"
            [disabled]="
              enviando() ||
              titulo.trim().length < 3 ||
              texto.trim().length < 10 ||
              (!porEmail && !noSino)
            "
          >
            {{ enviando() ? 'Enviando…' : 'Enviar comunicado' }}
          </button>
        </div>
      </form>

      <section class="space-y-2">
        <h2 class="font-semibold">Enviados</h2>
        @for (a of lista(); track a._id) {
          <article class="m3-card p-4 space-y-1">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-semibold">{{ a.title }}</h3>
              <span class="text-[12px] text-muted-foreground"
                >{{ quando(a.createdAt) }} · {{ a.createdByName }}</span
              >
            </div>
            <p class="text-sm whitespace-pre-line text-foreground/80">{{ a.body }}</p>
            <div class="flex flex-wrap gap-3 text-[12.5px] text-muted-foreground">
              @if (a.bell) {
                <span>No sininho</span>
              }
              @if (a.email; as e) {
                <span data-testid="admin-envio">
                  E-mail: {{ e.sent }} de {{ e.recipients }} enviado(s)
                  @if (e.failed) {
                    , {{ e.failed }} com falha
                  }
                  @if (e.status === 'sending') {
                    (enviando…)
                  }
                </span>
              }
            </div>
          </article>
        } @empty {
          <p class="text-sm text-muted-foreground">Nenhum comunicado ainda.</p>
        }
      </section>
    </div>
  `,
})
export class AdminComunicadosComponent implements OnInit, OnDestroy {
  private plataforma = inject(PlataformaService);
  private toast = inject(ToastService);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected readonly tituloMax = ANNOUNCEMENT_TITLE_MAX;
  protected readonly textoMax = ANNOUNCEMENT_BODY_MAX;
  protected readonly diasSino = 60;
  protected readonly quando = quando;
  protected titulo = '';
  protected texto = '';
  protected porEmail = true;
  protected noSino = true;
  protected lista = signal<Announcement[]>([]);
  protected enviando = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    void this.carregar();
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Enquanto algum e-mail está saindo, atualiza os contadores a cada 3 s. */
  async carregar(): Promise<void> {
    try {
      const lista = await this.plataforma.comunicados();
      this.lista.set(lista);
      if (this.timer) clearTimeout(this.timer);
      if (lista.some((a) => a.email?.status === 'sending')) {
        this.timer = setTimeout(() => void this.carregar(), 3000);
      }
    } catch (err) {
      this.toast.error(
        this.plataforma.errorMessage(err, 'Não foi possível carregar os comunicados.'),
      );
    }
  }

  async enviar(): Promise<void> {
    this.enviando.set(true);
    try {
      await this.plataforma.enviarComunicado({
        title: this.titulo.trim(),
        body: this.texto.trim(),
        email: this.porEmail,
        bell: this.noSino,
      });
      this.titulo = '';
      this.texto = '';
      this.toast.success('Comunicado enviado.');
      await this.carregar();
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível enviar o comunicado.'));
    } finally {
      this.enviando.set(false);
    }
  }
}
