import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LogoComponent } from '../../shared/logo.component';
import { PlataformaService } from '../../services/plataforma.service';
import { BOTAO_LEVE } from './admin-ui';

/** Moldura do painel do administrador: abas e o "Sair" (fase 2, parte 6). */
@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LogoComponent],
  template: `
    <div class="min-h-screen bg-background">
      <header class="border-b border-border bg-card">
        <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div class="flex items-center gap-2">
            <app-logo [to]="null" [size]="28" />
            <span class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold"
              >Painel do sistema</span
            >
          </div>
          <div class="flex items-center gap-3">
            <span class="text-sm text-muted-foreground hidden sm:inline">{{
              plataforma.admin()?.name
            }}</span>
            <button type="button" [class]="botaoLeve" (click)="plataforma.logout()">Sair</button>
          </div>
        </div>
        <nav
          class="max-w-6xl mx-auto px-4 flex gap-1 overflow-x-auto"
          aria-label="Seções do painel"
        >
          @for (aba of abas; track aba.rota) {
            <a
              [routerLink]="aba.rota"
              routerLinkActive="border-mint text-foreground"
              class="whitespace-nowrap px-3 py-2.5 text-sm font-medium border-b-2 border-transparent text-muted-foreground hover:text-foreground"
              >{{ aba.label }}</a
            >
          }
        </nav>
      </header>
      <main class="max-w-6xl mx-auto px-4 py-6">
        <router-outlet />
      </main>
    </div>
  `,
})
export class AdminLayoutComponent {
  protected plataforma = inject(PlataformaService);
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly abas = [
    { rota: '/admin/restaurantes', label: 'Restaurantes' },
    { rota: '/admin/comunicados', label: 'Comunicados' },
    { rota: '/admin/logs', label: 'Logs' },
    { rota: '/admin/desempenho', label: 'Tempo das chamadas' },
    { rota: '/admin/fornecedores', label: 'Fornecedores parceiros' },
  ];
}
