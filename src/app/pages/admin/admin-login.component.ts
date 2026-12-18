import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LogoComponent } from '../../shared/logo.component';
import { PlataformaService } from '../../services/plataforma.service';
import { apiErrorInfo } from '../../shared/api-error';
import { BOTAO, CAMPO } from './admin-ui';

/** Login do painel do administrador do sistema (só o Nathan e os sócios têm conta). */
@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [FormsModule, LogoComponent],
  template: `
    <main class="min-h-screen grid place-items-center bg-background px-4">
      <form
        (ngSubmit)="entrar()"
        class="m3-card w-full max-w-sm p-6 space-y-4"
        data-testid="admin-login"
      >
        <div class="flex items-center gap-2">
          <app-logo [to]="null" [size]="28" />
          <span class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold"
            >Painel do sistema</span
          >
        </div>
        <div>
          <h1 class="text-xl font-bold">Entrar no painel</h1>
          <p class="text-sm text-muted-foreground mt-1">
            Acesso só da equipe do Mintly. Restaurantes entram pelo login normal.
          </p>
        </div>
        @if (erro()) {
          <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
            {{ erro() }}
          </div>
        }
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">E-mail</span>
          <input
            type="email"
            name="email"
            [(ngModel)]="email"
            autocomplete="username"
            [class]="campo"
          />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Senha</span>
          <input
            type="password"
            name="password"
            [(ngModel)]="senha"
            autocomplete="current-password"
            [class]="campo"
          />
        </label>
        <button type="submit" [disabled]="carregando()" [class]="botao + ' w-full'">
          {{ carregando() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </main>
  `,
})
export class AdminLoginComponent {
  private plataforma = inject(PlataformaService);
  private router = inject(Router);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected email = '';
  protected senha = '';
  protected erro = signal<string | null>(null);
  protected carregando = signal(false);

  async entrar(): Promise<void> {
    this.erro.set(null);
    if (!this.email.trim() || !this.senha) {
      this.erro.set('Preencha o e-mail e a senha.');
      return;
    }
    this.carregando.set(true);
    try {
      await this.plataforma.login(this.email, this.senha);
      this.router.navigate(['/admin']);
    } catch (err) {
      const { status } = apiErrorInfo(err);
      this.erro.set(
        status === 401
          ? 'E-mail ou senha incorretos.'
          : this.plataforma.errorMessage(err, 'Não foi possível entrar agora. Tente de novo.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }
}
