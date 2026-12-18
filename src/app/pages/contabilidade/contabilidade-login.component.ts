import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LogoComponent } from '../../shared/logo.component';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { apiErrorInfo } from '../../shared/api-error';
import { BOTAO, CAMPO } from '../admin/admin-ui';

/** Login do painel do escritório de contabilidade (fase 2, parte 7). */
@Component({
  selector: 'app-contabilidade-login',
  standalone: true,
  imports: [FormsModule, LogoComponent, RouterLink],
  template: `
    <main class="min-h-screen grid place-items-center bg-background px-4">
      <form
        (ngSubmit)="entrar()"
        class="m3-card w-full max-w-sm p-6 space-y-4"
        data-testid="contabilidade-login"
      >
        <div class="flex items-center gap-2">
          <app-logo [to]="null" [size]="28" />
          <span class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold"
            >Escritórios de contabilidade</span
          >
        </div>
        <div>
          <h1 class="text-xl font-bold">Entrar no painel do escritório</h1>
          <p class="text-sm text-muted-foreground mt-1">
            Donos e funcionários de restaurante entram pelo
            <a routerLink="/auth/login" class="text-mint font-medium hover:underline"
              >login normal</a
            >.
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
        <p class="text-[13px] text-center text-muted-foreground">
          Ainda não tem conta?
          <a routerLink="/contabilidade/cadastro" class="text-mint font-medium hover:underline"
            >Cadastrar o escritório</a
          >
        </p>
      </form>
    </main>
  `,
})
export class ContabilidadeLoginComponent {
  private contabilidade = inject(ContabilidadeService);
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
      await this.contabilidade.login(this.email, this.senha);
      await this.router.navigate(['/contabilidade']);
    } catch (err) {
      const { status } = apiErrorInfo(err);
      this.erro.set(
        status === 401
          ? 'E-mail ou senha incorretos.'
          : this.contabilidade.errorMessage(err, 'Não foi possível entrar agora. Tente de novo.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }
}
