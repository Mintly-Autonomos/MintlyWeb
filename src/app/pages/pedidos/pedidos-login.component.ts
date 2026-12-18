import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LogoComponent } from '../../shared/logo.component';
import { PedidosService } from '../../services/pedidos.service';
import { apiErrorInfo } from '../../shared/api-error';
import { BOTAO, CAMPO } from '../admin/admin-ui';

/** Entrada dos aparelhos de pedidos (fase 2, parte 8a): código do restaurante + PIN do aparelho. */
@Component({
  selector: 'app-pedidos-login',
  standalone: true,
  imports: [FormsModule, LogoComponent],
  template: `
    <main class="min-h-screen grid place-items-center bg-background px-4">
      <form
        (ngSubmit)="entrar()"
        class="m3-card w-full max-w-sm p-6 space-y-4"
        data-testid="pedidos-login"
      >
        <div class="flex items-center gap-2">
          <app-logo [to]="null" [size]="28" />
          <span class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold"
            >Pedidos</span
          >
        </div>
        <div>
          <h1 class="text-xl font-bold">Entrar neste aparelho</h1>
          <p class="text-sm text-muted-foreground mt-1">
            O dono do restaurante cria o aparelho em Minha conta → Restaurante e passa o código do
            restaurante e o PIN.
          </p>
        </div>
        @if (erro()) {
          <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
            {{ erro() }}
          </div>
        }
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Código do restaurante</span>
          <input
            name="codigo"
            [(ngModel)]="codigo"
            autocapitalize="characters"
            placeholder="RST-…"
            [class]="campo + ' font-mono uppercase'"
            data-testid="campo-codigo"
          />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">PIN do aparelho</span>
          <input
            name="pin"
            [(ngModel)]="pin"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            [class]="campo + ' font-mono tracking-[0.3em]'"
            data-testid="campo-pin"
          />
        </label>
        <button
          type="submit"
          [disabled]="carregando()"
          [class]="botao + ' w-full'"
          data-testid="entrar"
        >
          {{ carregando() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </main>
  `,
})
export class PedidosLoginComponent {
  private pedidos = inject(PedidosService);
  private router = inject(Router);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected codigo = '';
  protected pin = '';
  protected erro = signal<string | null>(null);
  protected carregando = signal(false);

  async entrar(): Promise<void> {
    this.erro.set(null);
    if (this.codigo.trim().length < 3 || !/^\d{6}$/.test(this.pin.trim())) {
      this.erro.set('Preencha o código do restaurante e o PIN de 6 números.');
      return;
    }
    this.carregando.set(true);
    try {
      await this.pedidos.entrar(this.codigo, this.pin);
      await this.router.navigate(['/pedidos']);
    } catch (err) {
      const { status } = apiErrorInfo(err);
      this.erro.set(
        status === 401
          ? 'Código do restaurante ou PIN incorretos.'
          : this.pedidos.errorMessage(err, 'Não foi possível entrar agora. Tente de novo.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }
}
