import { Component, computed, signal, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthCardComponent } from '../../layout/auth-shell.component';
import { IconComponent } from '../../shared/icon.component';
import { FormFieldComponent } from '../../shared/form-field.component';
import { AlertComponent } from '../../shared/alert.component';
import { AuthService } from '../../services/auth.service';
import { apiErrorInfo } from '../../shared/api-error';
import { maskEmail } from '../../shared/mask-email';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AuthCardComponent,
    IconComponent,
    FormFieldComponent,
    AlertComponent,
  ],
  template: `
    <app-auth-card title="Bem-vindo de volta" [subtitle]="subtitulo()" [hasFooter]="true">
      <form (ngSubmit)="onSubmit()" class="space-y-4">
        @if (resetOk) {
          <app-alert variant="success" title="Senha redefinida com sucesso">
            Entre com sua nova senha para continuar.
          </app-alert>
        }
        @if (conviteOk) {
          <app-alert variant="success" title="Senha criada">
            Agora é só entrar com seu e-mail e a senha que você acabou de criar.
          </app-alert>
        }
        @if (auth.suspenso(); as aviso) {
          <div
            role="alert"
            data-testid="login-suspenso"
            class="p-3.5 rounded-xl border bg-error/10 border-error/20 text-[13px] text-foreground/80"
          >
            {{ aviso }}
          </div>
        }
        @if (error()) {
          <div
            role="alert"
            class="flex items-start gap-3 p-3.5 rounded-xl border bg-error/10 border-error/20"
          >
            <app-icon
              name="error"
              [style]="{ fontSize: '20px' }"
              className="text-error shrink-0 mt-0.5"
            />
            <div class="text-[13px] text-foreground/80">{{ error() }}</div>
          </div>
        }

        @if (saved(); as conta) {
          <div
            data-testid="conta-salva"
            class="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5"
          >
            @if (conta.avatarDataUrl) {
              <img
                [src]="conta.avatarDataUrl"
                alt=""
                class="h-12 w-12 rounded-full object-cover shrink-0"
              />
            }
            <div class="min-w-0">
              <div class="text-sm font-semibold truncate">{{ conta.nome }}</div>
              <div class="text-[13px] text-muted-foreground truncate" data-testid="email-parcial">
                {{ emailParcial(conta.email) }}
              </div>
            </div>
          </div>
        } @else {
          <app-form-field label="E-mail" icon="mail">
            <input
              type="email"
              [(ngModel)]="email"
              name="email"
              placeholder="voce@restaurante.com"
              autocomplete="email"
              class="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-muted-foreground"
            />
          </app-form-field>
        }

        <app-form-field label="Senha" icon="lock">
          <input
            [type]="showPwd() ? 'text' : 'password'"
            [(ngModel)]="password"
            name="password"
            placeholder="Sua senha"
            autocomplete="current-password"
            class="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-muted-foreground"
          />
          <button
            fieldSuffix
            type="button"
            [attr.aria-label]="showPwd() ? 'Ocultar senha' : 'Mostrar senha'"
            (click)="showPwd.set(!showPwd())"
            class="relative h-8 w-8 rounded-lg grid place-items-center text-muted-foreground hover:bg-muted cursor-pointer before:absolute before:-inset-1 before:content-['']"
          >
            <app-icon
              [name]="showPwd() ? 'visibility_off' : 'visibility'"
              [style]="{ fontSize: '18px' }"
            />
          </button>
        </app-form-field>

        <div class="flex items-center justify-between">
          @if (saved()) {
            <button
              type="button"
              data-testid="usar-outra-conta"
              (click)="usarOutraConta()"
              class="text-[13px] text-foreground/80 hover:underline py-2 -my-2 cursor-pointer"
            >
              Usar outra conta
            </button>
          } @else {
            <label class="flex items-center gap-2 cursor-pointer select-none py-2 -my-2">
              <input
                type="checkbox"
                [(ngModel)]="remember"
                name="remember"
                class="h-4 w-4 rounded border-border accent-mint"
              />
              <span class="text-[13px] text-foreground/80">Manter conectado</span>
            </label>
          }
          <a
            routerLink="/auth/esqueci-senha"
            [state]="{ email: emailParaRecuperar() }"
            data-testid="esqueci-senha"
            class="text-[13px] text-ocean font-medium hover:underline py-2 -my-2"
            >Esqueci minha senha</a
          >
        </div>

        <button
          type="submit"
          [disabled]="loading()"
          class="w-full h-12 rounded-xl bg-mint text-primary-foreground font-semibold text-sm hover:brightness-95 disabled:opacity-50 transition flex items-center justify-center gap-2 cursor-pointer"
        >
          @if (loading()) {
            <app-icon
              name="progress_activity"
              [style]="{ fontSize: '20px' }"
              className="animate-spin"
            />
            <span>Processando…</span>
          } @else {
            <span>Entrar</span>
            <app-icon name="arrow_forward" [style]="{ fontSize: '20px' }" />
          }
        </button>

        <div class="flex items-center gap-3 my-2">
          <span class="flex-1 h-px bg-border"></span>
          <span class="text-[11px] uppercase tracking-wider text-muted-foreground">ou</span>
          <span class="flex-1 h-px bg-border"></span>
        </div>

        <button
          type="button"
          (click)="router.navigate(['/auth/cadastro'])"
          class="w-full h-12 rounded-xl border border-border bg-card text-foreground font-medium text-sm hover:bg-muted transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <app-icon name="person_add" [style]="{ fontSize: '20px' }" />
          <span>Criar uma conta</span>
        </button>

        <p class="flex items-start gap-2 text-[12px] text-muted-foreground pt-1">
          <app-icon
            name="shield"
            [style]="{ fontSize: '16px' }"
            className="text-mint mt-0.5 shrink-0"
          />
          <span>Para sua segurança, nunca compartilhamos seus dados de acesso.</span>
        </p>
      </form>

      <div slot="footer">
        Não tem conta?
        <a routerLink="/auth/cadastro" class="text-ocean font-semibold hover:underline"
          >Criar conta</a
        >
      </div>
    </app-auth-card>
  `,
})
export class LoginComponent {
  protected router = inject(Router);
  protected auth = inject(AuthService);
  /** Chegou da redefinição de senha (`?reset=ok`). */
  protected resetOk = inject(ActivatedRoute).snapshot.queryParamMap.get('reset') === 'ok';
  /** Chegou do convite de funcionário (`?convite=ok&email=...`): o e-mail já vem preenchido. */
  private query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected conviteOk = this.query.get('convite') === 'ok';
  protected email = this.conviteOk ? (this.query.get('email') ?? '') : '';
  protected password = '';
  protected remember = false;
  /** Conta lembrada neste aparelho ("Manter conectado" marcado antes): o login pede só a senha. */
  protected saved = this.auth.savedAccount;
  protected subtitulo = computed(() =>
    this.saved()
      ? 'Digite sua senha para continuar.'
      : 'Acesse sua conta para continuar gerenciando as finanças do seu negócio.',
  );
  protected showPwd = signal(false);
  protected loading = signal(false);
  protected error = signal<string | null>(null);

  /** O e-mail que a pessoa já informou (digitado ou da conta lembrada): a tela de recuperação já abre com ele. */
  protected emailParaRecuperar(): string {
    return (this.saved()?.email ?? this.email).trim();
  }

  /** O cartão da conta lembrada mostra o e-mail só em parte; o e-mail inteiro continua guardado para entrar. */
  protected emailParcial = maskEmail;

  /** Não é você? Esquece a conta lembrada neste aparelho e volta ao login com e-mail e senha. */
  usarOutraConta(): void {
    this.auth.forgetSavedAccount();
    this.email = '';
    this.password = '';
    this.remember = false;
    this.error.set(null);
  }

  async onSubmit(): Promise<void> {
    this.error.set(null);
    const conta = this.saved();
    const email = conta ? conta.email : this.email;
    if (!email || !this.password) {
      this.error.set(
        conta ? 'Digite sua senha para continuar.' : 'Preencha seu e-mail e senha para continuar.',
      );
      return;
    }
    this.loading.set(true);
    try {
      // Conta lembrada continua lembrada: "manter conectado" segue ligado.
      await this.auth.login(email, this.password, conta ? true : this.remember);
      this.auth.suspenso.set(null);
      // Sessão que acabou sem a pessoa pedir: volta para a tela em que ela estava.
      this.router.navigateByUrl(this.auth.consumeReturnUrl() ?? '/');
    } catch (err) {
      // 429: a conta foi bloqueada por excesso de tentativas (a API pausa o acesso por alguns minutos).
      if (apiErrorInfo(err).status === 429) {
        this.router.navigate(['/auth/bloqueado']);
        return;
      }
      // 403: conta inativa ou restaurante banido pelo Mintly — a API explica o motivo.
      if (apiErrorInfo(err).status === 403) {
        this.error.set(
          apiErrorInfo(err).message ?? 'Seu acesso está bloqueado. Fale com o dono do restaurante.',
        );
        return;
      }
      this.error.set('Não conseguimos entrar com esses dados. Verifique e tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }
}
