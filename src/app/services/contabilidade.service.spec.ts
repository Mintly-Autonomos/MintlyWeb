import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { MintlyClientService } from './mintly-client.service';
import { AuthService } from './auth.service';
import { ContabilidadeService, mesAnterior } from './contabilidade.service';

describe('ContabilidadeService (painel do escritório de contabilidade)', () => {
  const user = {
    _id: 'u1',
    name: 'Ana Contadora',
    email: 'ana@escritorio.test',
    role: 'accountant' as const,
    firm: { id: 'f1', name: 'Escritório Ana', code: 'ESC-ABC234' },
  };

  function create() {
    sessionStorage.clear();
    const accountingClient = {
      signup: vi
        .fn()
        .mockResolvedValue({ payload: { accessToken: 'at0', refreshToken: 'rt0', user } }),
      login: vi
        .fn()
        .mockResolvedValue({ payload: { accessToken: 'at1', refreshToken: 'rt1', user } }),
      refresh: vi.fn().mockResolvedValue({ payload: { accessToken: 'at2', refreshToken: 'rt2' } }),
      logout: vi.fn().mockResolvedValue({ payload: null }),
      dashboard: vi.fn().mockResolvedValue({ payload: { clients: [] } }),
      requestAccess: vi.fn().mockResolvedValue({ payload: { linkId: 'l1' } }),
      accept: vi.fn().mockResolvedValue({ payload: null }),
      decline: vi.fn().mockResolvedValue({ payload: null }),
      end: vi.fn().mockResolvedValue({ payload: null }),
      recordExport: vi.fn().mockResolvedValue({ payload: null }),
      opening: vi.fn().mockResolvedValue({ payload: { activityStart: '2025-03' } }),
      saveOpening: vi.fn().mockResolvedValue({ payload: { activityStart: '2025-04' } }),
      enter: vi.fn().mockResolvedValue({
        payload: {
          accessToken: 'rat',
          refreshToken: 'rrt',
          restaurant: { id: 'r1', name: 'Cantina' },
          subscription: { endsAt: null, tier: 'basic' },
        },
      }),
    };
    const router = { navigate: vi.fn().mockResolvedValue(true) };
    const auth = {
      entrarComoEscritorio: vi.fn(),
      sairDoRestauranteComoEscritorio: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: MintlyClientService, useValue: { client: { accountingClient } } },
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: auth },
      ],
    });
    return { svc: TestBed.inject(ContabilidadeService), accountingClient, router, auth };
  }

  afterEach(() => sessionStorage.clear());

  it('mesAnterior: o mês que o escritório fecha (janeiro volta para dezembro do ano anterior)', () => {
    expect(mesAnterior(new Date(2026, 11, 18))).toBe('2026-11');
    expect(mesAnterior(new Date(2027, 0, 31))).toBe('2026-12');
  });

  it('login guarda a sessão do painel só nesta aba, separada da do restaurante', async () => {
    const { svc, accountingClient } = create();
    expect(svc.logado()).toBe(false);
    await svc.login(' ana@escritorio.test ', 'segredo');
    expect(accountingClient.login).toHaveBeenCalledWith(
      { email: 'ana@escritorio.test', password: 'segredo' },
      { env: 'staging' },
    );
    expect(svc.logado()).toBe(true);
    expect(svc.contador()?.firm.code).toBe('ESC-ABC234');
    expect(sessionStorage.getItem('mintly-accounting-access')).toBe('at1');
    expect(localStorage.getItem('mintly-accounting-access')).toBeNull();
    expect(sessionStorage.getItem('mintly-access-token')).toBeNull();
  });

  it('cadastro tira os espaços das pontas e já entra', async () => {
    const { svc, accountingClient } = create();
    await svc.cadastrar({
      firmName: ' Escritório Ana ',
      name: ' Ana ',
      email: ' ana@escritorio.test ',
      password: 'Senha123',
      termsAccepted: true,
    });
    expect(accountingClient.signup).toHaveBeenCalledWith(
      {
        firmName: 'Escritório Ana',
        name: 'Ana',
        email: 'ana@escritorio.test',
        password: 'Senha123',
        termsAccepted: true,
      },
      { env: 'staging' },
    );
    expect(svc.logado()).toBe(true);
  });

  it('chamada com token vencido renova uma vez e repete com o token novo', async () => {
    const { svc, accountingClient } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    accountingClient.dashboard
      .mockRejectedValueOnce(new ApiError('AUTH', 'Token inválido', 401))
      .mockResolvedValueOnce({ payload: { clients: ['ok'] } });
    const painel = await svc.painel();
    expect(painel).toEqual({ clients: ['ok'] });
    expect(accountingClient.refresh).toHaveBeenCalledWith('rt1', { env: 'staging' });
    expect(accountingClient.dashboard).toHaveBeenLastCalledWith({
      env: 'staging',
      authorization: 'Bearer at2',
    });
  });

  it('renovação recusada encerra a sessão do painel e volta ao login do escritório', async () => {
    const { svc, accountingClient, router } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    accountingClient.dashboard.mockRejectedValue(new ApiError('AUTH', 'Token inválido', 401));
    accountingClient.refresh.mockRejectedValue(new ApiError('AUTH', 'Sessão expirada', 401));
    await expect(svc.painel()).rejects.toBeInstanceOf(ApiError);
    expect(svc.logado()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/contabilidade/entrar']);
  });

  it('pedir acesso, aceitar, recusar, encerrar e marcar a exportação usam o token do painel', async () => {
    const { svc, accountingClient } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    const h = { env: 'staging', authorization: 'Bearer at1' };
    await svc.pedirAcesso(' rst-abc234 ');
    expect(accountingClient.requestAccess).toHaveBeenCalledWith(
      { restaurantCode: 'rst-abc234' },
      h,
    );
    await svc.aceitar('l1');
    await svc.recusar('l2');
    await svc.encerrar('l3');
    await svc.marcarExportacao('r1', '2026-11');
    expect(accountingClient.accept).toHaveBeenCalledWith('l1', h);
    expect(accountingClient.decline).toHaveBeenCalledWith('l2', h);
    expect(accountingClient.end).toHaveBeenCalledWith('l3', h);
    expect(accountingClient.recordExport).toHaveBeenCalledWith('r1', { month: '2026-11' }, h);
  });

  it('abertura da empresa: lê e corrige com o token do painel', async () => {
    const { svc, accountingClient } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    const h = { env: 'staging', authorization: 'Bearer at1' };
    expect((await svc.abertura('r1')).activityStart).toBe('2025-03');
    const body = { activityStart: '2025-04', revenueBeforeMintly: [], reason: 'Contrato social' };
    expect((await svc.salvarAbertura('r1', body)).activityStart).toBe('2025-04');
    expect(accountingClient.opening).toHaveBeenCalledWith('r1', h);
    expect(accountingClient.saveOpening).toHaveBeenCalledWith('r1', body, h);
  });

  it('entrar no restaurante abre a sessão só de leitura com o nome do escritório e vai à Visão geral', async () => {
    const { svc, accountingClient, auth, router } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    await svc.entrarNoRestaurante('r1');
    expect(accountingClient.enter).toHaveBeenCalledWith('r1', {
      env: 'staging',
      authorization: 'Bearer at1',
    });
    expect(auth.entrarComoEscritorio).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: 'rat', restaurant: { id: 'r1', name: 'Cantina' } }),
      { nome: 'Escritório Ana', email: 'ana@escritorio.test' },
    );
    expect(router.navigate).toHaveBeenCalledWith(['/visao-geral']);
    // A sessão do painel continua guardada.
    expect(svc.logado()).toBe(true);
  });

  it('voltar ao painel sai do restaurante e volta para /contabilidade', async () => {
    const { svc, auth, router } = create();
    await svc.voltarAoPainel();
    expect(auth.sairDoRestauranteComoEscritorio).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/contabilidade']);
  });

  it('sair limpa a sessão do painel e avisa a API', async () => {
    const { svc, accountingClient, router } = create();
    await svc.login('ana@escritorio.test', 'segredo');
    await svc.logout();
    expect(svc.logado()).toBe(false);
    expect(sessionStorage.getItem('mintly-accounting-access')).toBeNull();
    expect(accountingClient.logout).toHaveBeenCalledWith('rt1', { env: 'staging' });
    expect(router.navigate).toHaveBeenCalledWith(['/contabilidade/entrar']);
  });
});
