import { Routes } from '@angular/router';
import { authGuard, guestGuard, reportsGuard, sessionExpiredGuard } from './guards/auth.guard';
import { subscriptionGuard } from './guards/subscription.guard';
import { onboardingGuard } from './guards/onboarding.guard';
import { plataformaGuard, plataformaGuestGuard } from './guards/plataforma.guard';
import { contabilidadeGuard, contabilidadeGuestGuard } from './guards/contabilidade.guard';
import { pedidosGuard, pedidosGuestGuard } from './guards/pedidos.guard';
import { environment } from '../environments/environment';

export const routes: Routes = [
  // Auth routes (wrapped in AuthShell)
  {
    path: 'auth',
    loadComponent: () => import('./layout/auth-shell.component').then((m) => m.AuthShellComponent),
    children: [
      {
        path: 'login',
        title: 'Entrar',
        canActivate: [guestGuard],
        loadComponent: () => import('./pages/auth/login.component').then((m) => m.LoginComponent),
      },
      {
        path: 'cadastro',
        title: 'Criar conta',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./pages/auth/cadastro.component').then((m) => m.CadastroComponent),
      },
      {
        path: 'sessao-expirada',
        title: 'Sessão expirada',
        canActivate: [sessionExpiredGuard],
        loadComponent: () =>
          import('./pages/auth/sessao-expirada.component').then((m) => m.SessaoExpiradaComponent),
      },
      {
        path: 'esqueci-senha',
        title: 'Recuperar senha',
        loadComponent: () =>
          import('./pages/auth/esqueci-senha.component').then((m) => m.EsqueciSenhaComponent),
      },
      {
        path: 'redefinir-senha',
        title: 'Redefinir senha',
        loadComponent: () =>
          import('./pages/auth/redefinir-senha.component').then((m) => m.RedefinirSenhaComponent),
      },
      {
        path: 'aceitar-convite',
        title: 'Aceitar convite',
        loadComponent: () =>
          import('./pages/auth/aceitar-convite.component').then((m) => m.AceitarConviteComponent),
      },
      {
        path: 'token-invalido',
        title: 'Link expirado',
        loadComponent: () =>
          import('./pages/auth/token-invalido.component').then((m) => m.TokenInvalidoComponent),
      },
      {
        path: 'bloqueado',
        title: 'Acesso bloqueado',
        loadComponent: () =>
          import('./pages/auth/bloqueado.component').then((m) => m.BloqueadoComponent),
      },
      {
        path: 'logout',
        title: 'Sessão encerrada',
        loadComponent: () => import('./pages/auth/logout.component').then((m) => m.LogoutComponent),
      },
      {
        path: 'onboarding',
        title: 'Preparando sua conta',
        // Precisa da sessão E da assinatura: confere a conta e as categorias criadas no cadastro.
        canActivate: [authGuard, subscriptionGuard],
        loadComponent: () =>
          import('./pages/auth/onboarding.component').then((m) => m.OnboardingComponent),
      },
      { path: '', redirectTo: 'login', pathMatch: 'full' },
    ],
  },
  // Dev showcase (navbar/popup/dev-test + Material) — preserva o trabalho anterior da staging
  {
    path: 'dev',
    // Vitrine de componentes: só em desenvolvimento (em produção cai na página "não encontrada").
    canMatch: [() => !environment.production],
    loadComponent: () => import('./pages/dev/dev-home.component').then((m) => m.DevHomeComponent),
  },
  // Painel do administrador do sistema (fase 2, parte 6): login e sessão próprios, separados dos restaurantes.
  {
    path: 'admin/login',
    title: 'Painel do sistema',
    canActivate: [plataformaGuestGuard],
    loadComponent: () =>
      import('./pages/admin/admin-login.component').then((m) => m.AdminLoginComponent),
  },
  {
    path: 'admin',
    canActivate: [plataformaGuard],
    loadComponent: () =>
      import('./pages/admin/admin-layout.component').then((m) => m.AdminLayoutComponent),
    children: [
      { path: '', redirectTo: 'restaurantes', pathMatch: 'full' },
      {
        path: 'restaurantes',
        title: 'Restaurantes · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-restaurantes.component').then(
            (m) => m.AdminRestaurantesComponent,
          ),
      },
      {
        path: 'restaurantes/:id',
        title: 'Restaurante · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-restaurante.component').then(
            (m) => m.AdminRestauranteComponent,
          ),
      },
      {
        path: 'comunicados',
        title: 'Comunicados · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-comunicados.component').then(
            (m) => m.AdminComunicadosComponent,
          ),
      },
      {
        path: 'logs',
        title: 'Logs · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-logs.component').then((m) => m.AdminLogsComponent),
      },
      {
        path: 'desempenho',
        title: 'Tempo das chamadas · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-desempenho.component').then(
            (m) => m.AdminDesempenhoComponent,
          ),
      },
      {
        path: 'fornecedores',
        title: 'Fornecedores parceiros · Painel',
        loadComponent: () =>
          import('./pages/admin/admin-fornecedores.component').then(
            (m) => m.AdminFornecedoresComponent,
          ),
      },
    ],
  },
  // Painel do escritório de contabilidade (fase 2, parte 7): login e sessão próprios, separados dos restaurantes.
  {
    path: 'contabilidade/entrar',
    title: 'Escritório de contabilidade',
    canActivate: [contabilidadeGuestGuard],
    loadComponent: () =>
      import('./pages/contabilidade/contabilidade-login.component').then(
        (m) => m.ContabilidadeLoginComponent,
      ),
  },
  {
    path: 'contabilidade/cadastro',
    title: 'Cadastrar escritório',
    canActivate: [contabilidadeGuestGuard],
    loadComponent: () =>
      import('./pages/contabilidade/contabilidade-cadastro.component').then(
        (m) => m.ContabilidadeCadastroComponent,
      ),
  },
  {
    path: 'contabilidade',
    title: 'Painel do escritório',
    canActivate: [contabilidadeGuard],
    loadComponent: () =>
      import('./pages/contabilidade/contabilidade-painel.component').then(
        (m) => m.ContabilidadePainelComponent,
      ),
  },
  // Aparelhos de pedidos (fase 2, parte 8a): mesa, garçom, cozinha e caixa. Sessão própria (código + PIN).
  {
    path: 'pedidos/entrar',
    title: 'Pedidos',
    canActivate: [pedidosGuestGuard],
    loadComponent: () =>
      import('./pages/pedidos/pedidos-login.component').then((m) => m.PedidosLoginComponent),
  },
  {
    path: 'pedidos',
    title: 'Pedidos',
    canActivate: [pedidosGuard],
    loadComponent: () =>
      import('./pages/pedidos/pedidos.component').then((m) => m.PedidosComponent),
  },
  // Assinatura: exige login, mas NÃO a assinatura (é por aqui que quem não tem assina).
  {
    path: 'assinatura',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/auth-shell.component').then((m) => m.AuthShellComponent),
    children: [
      {
        path: '',
        title: 'Assinatura',
        loadComponent: () =>
          import('./pages/assinatura/assinatura.component').then((m) => m.AssinaturaComponent),
      },
      {
        path: 'retorno',
        title: 'Confirmando pagamento',
        loadComponent: () =>
          import('./pages/assinatura/assinatura-retorno.component').then(
            (m) => m.AssinaturaRetornoComponent,
          ),
      },
      {
        path: 'simulador',
        title: 'Pagamento de teste',
        loadComponent: () =>
          import('./pages/assinatura/assinatura-simulador.component').then(
            (m) => m.AssinaturaSimuladorComponent,
          ),
      },
    ],
  },
  // Parte 8b: volta da autorização do Mercado Pago do restaurante (o dono, logado, conclui a conexão).
  {
    path: 'mercado-pago',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/auth-shell.component').then((m) => m.AuthShellComponent),
    children: [
      {
        path: 'retorno',
        title: 'Conectando o Mercado Pago',
        loadComponent: () =>
          import('./pages/conta/mercado-pago-retorno.component').then(
            (m) => m.MercadoPagoRetornoComponent,
          ),
      },
    ],
  },
  // App routes (wrapped in AppLayout — protegidas por authGuard e pela assinatura válida)
  {
    path: '',
    // Recém-cadastrado (onboarding pendente no servidor) passa pelo onboarding antes de usar o app.
    canActivate: [authGuard, subscriptionGuard, onboardingGuard],
    loadComponent: () => import('./layout/app-layout.component').then((m) => m.AppLayoutComponent),
    children: [
      { path: '', redirectTo: 'visao-geral', pathMatch: 'full' },
      {
        path: 'contas',
        title: 'Contas financeiras',
        loadComponent: () =>
          import('./pages/contas/contas.component').then((m) => m.ContasComponent),
      },
      {
        path: 'movimentacoes',
        title: 'Movimentações',
        loadComponent: () =>
          import('./pages/movimentacoes/movimentacoes.component').then(
            (m) => m.MovimentacoesComponent,
          ),
      },
      {
        path: 'categorias',
        title: 'Categorias',
        loadComponent: () =>
          import('./pages/categorias/categorias.component').then((m) => m.CategoriasComponent),
      },
      {
        path: 'cardapio',
        title: 'Cardápio',
        loadComponent: () =>
          import('./pages/cardapio/cardapio.component').then((m) => m.CardapioComponent),
      },
      // Fase 2: estoque (insumos e compra de insumos). Operação também usa: lança compra e ajuste.
      {
        path: 'estoque',
        title: 'Insumos',
        loadComponent: () =>
          import('./pages/estoque/estoque.component').then((m) => m.EstoqueComponent),
      },
      // Fase 2, parte 4: a Despensa tem gasto, CMV e desperdício: é relatório (a Operação não vê).
      {
        path: 'despensa',
        title: 'Despensa',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/despensa/despensa.component').then((m) => m.DespensaComponent),
      },
      // Fase 2, parte 5: compras inteligentes mostram gasto e preços pagos: é relatório (a Operação não vê).
      {
        path: 'estoque/compras-inteligentes',
        title: 'Compras inteligentes',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/compras/compras-inteligentes.component').then(
            (m) => m.ComprasInteligentesComponent,
          ),
      },
      {
        path: 'estoque/compra',
        title: 'Compra de insumos',
        loadComponent: () =>
          import('./pages/estoque/compra-insumos.component').then((m) => m.CompraInsumosComponent),
      },
      {
        path: 'receitas',
        title: 'Receitas',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/receitas/receitas.component').then((m) => m.ReceitasComponent),
      },
      {
        path: 'custos',
        title: 'Custos e despesas',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/custos/custos.component').then((m) => m.CustosComponent),
      },
      {
        path: 'fluxo-de-caixa',
        title: 'Fluxo de caixa',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/fluxo-caixa/fluxo-caixa.component').then((m) => m.FluxoCaixaComponent),
      },
      {
        path: 'resultado',
        title: 'Resultado',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/resultado/resultado.component').then((m) => m.ResultadoComponent),
      },
      {
        path: 'previsoes',
        title: 'Previsões',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/previsoes/previsoes.component').then((m) => m.PrevisoesComponent),
      },
      {
        path: 'visao-geral',
        title: 'Visão geral',
        canActivate: [reportsGuard],
        loadComponent: () =>
          import('./pages/visao-geral/visao-geral.component').then((m) => m.VisaoGeralComponent),
      },
    ],
  },
  // Textos legais: públicos (o cadastro abre em outra aba, sem tirar a pessoa do fluxo).
  {
    path: 'termos',
    title: 'Termos de Uso',
    loadComponent: () => import('./pages/legal/termos.component').then((m) => m.TermosComponent),
  },
  {
    path: 'privacidade',
    title: 'Política de Privacidade',
    loadComponent: () =>
      import('./pages/legal/privacidade.component').then((m) => m.PrivacidadeComponent),
  },
  {
    path: '**',
    title: 'Página não encontrada',
    loadComponent: () => import('./pages/not-found.component').then((m) => m.NotFoundComponent),
  },
];
