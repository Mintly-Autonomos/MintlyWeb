import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LogoComponent } from '../../shared/logo.component';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { passwordRules } from '../../shared/password-rules';
import { BOTAO, CAMPO } from '../admin/admin-ui';

/**
 * Cadastro do escritório de contabilidade (fase 2, parte 7). O escritório se cadastra sozinho; ver um restaurante
 * depende do dono aceitar (convite do dono ou pedido do escritório com o código do restaurante).
 */
@Component({
  selector: 'app-contabilidade-cadastro',
  standalone: true,
  imports: [FormsModule, LogoComponent, RouterLink],
  template: `
    <main class="min-h-screen grid place-items-center bg-background px-4 py-8">
      <form
        (ngSubmit)="cadastrar()"
        class="m3-card w-full max-w-md p-6 space-y-4"
        data-testid="contabilidade-cadastro"
      >
        <div class="flex items-center gap-2">
          <app-logo [to]="null" [size]="28" />
          <span class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold"
            >Escritórios de contabilidade</span
          >
        </div>
        <div>
          <h1 class="text-xl font-bold">Cadastrar o escritório</h1>
          <p class="text-sm text-muted-foreground mt-1">
            Grátis. Você só vê um restaurante depois que o dono aceitar, e o acesso é só de leitura:
            relatórios, movimentações e a planilha do mês.
          </p>
        </div>
        @if (erro()) {
          <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
            {{ erro() }}
          </div>
        }
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Nome do escritório</span>
          <input
            name="firmName"
            [(ngModel)]="escritorio"
            autocomplete="organization"
            [class]="campo"
          />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Seu nome</span>
          <input name="name" [(ngModel)]="nome" autocomplete="name" [class]="campo" />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">E-mail</span>
          <input
            type="email"
            name="email"
            [(ngModel)]="email"
            autocomplete="email"
            [class]="campo"
          />
        </label>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Senha</span>
          <input
            type="password"
            name="password"
            [(ngModel)]="senha"
            autocomplete="new-password"
            [class]="campo"
          />
        </label>
        <ul class="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]" aria-label="Regras da senha">
          @for (r of regras(); track r.label) {
            <li [class]="r.ok ? 'text-mint' : 'text-muted-foreground'">
              {{ r.ok ? '✓' : '•' }} {{ r.label }}
            </li>
          }
        </ul>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Confirmar senha</span>
          <input
            type="password"
            name="confirm"
            [(ngModel)]="confirmar"
            autocomplete="new-password"
            [class]="campo"
          />
        </label>
        <label class="flex items-start gap-2 text-[13px]">
          <input type="checkbox" name="terms" [(ngModel)]="termos" class="mt-0.5" />
          <span
            >Li e aceito os
            <a routerLink="/termos" target="_blank" class="text-mint font-medium hover:underline"
              >Termos de Uso</a
            >
            e a
            <a
              routerLink="/privacidade"
              target="_blank"
              class="text-mint font-medium hover:underline"
              >Política de Privacidade</a
            >.</span
          >
        </label>
        <button type="submit" [disabled]="carregando()" [class]="botao + ' w-full'">
          {{ carregando() ? 'Cadastrando…' : 'Cadastrar' }}
        </button>
        <p class="text-[13px] text-center text-muted-foreground">
          Já tem conta?
          <a routerLink="/contabilidade/entrar" class="text-mint font-medium hover:underline"
            >Entrar</a
          >
        </p>
      </form>
    </main>
  `,
})
export class ContabilidadeCadastroComponent {
  private contabilidade = inject(ContabilidadeService);
  private router = inject(Router);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected escritorio = '';
  protected nome = '';
  protected email = '';
  protected senha = '';
  protected confirmar = '';
  protected termos = false;
  protected erro = signal<string | null>(null);
  protected carregando = signal(false);

  protected regras() {
    return passwordRules(this.senha);
  }

  /** Primeiro problema do formulário, ou null. */
  protected problema(): string | null {
    if (this.escritorio.trim().length < 2) return 'Informe o nome do escritório.';
    if (this.nome.trim().length < 2) return 'Informe seu nome.';
    if (!/^\S+@\S+\.\S+$/.test(this.email.trim())) return 'Informe um e-mail válido.';
    if (!this.regras().every((r) => r.ok)) return 'A senha não segue as regras abaixo do campo.';
    if (this.confirmar !== this.senha) return 'As senhas não coincidem.';
    if (!this.termos) return 'Aceite os Termos de Uso e a Política de Privacidade.';
    return null;
  }

  async cadastrar(): Promise<void> {
    const problema = this.problema();
    this.erro.set(problema);
    if (problema) return;
    this.carregando.set(true);
    try {
      await this.contabilidade.cadastrar({
        firmName: this.escritorio,
        name: this.nome,
        email: this.email,
        password: this.senha,
        termsAccepted: true,
      });
      await this.router.navigate(['/contabilidade']);
    } catch (err) {
      this.erro.set(
        this.contabilidade.errorMessage(err, 'Não foi possível cadastrar agora. Tente de novo.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }
}
