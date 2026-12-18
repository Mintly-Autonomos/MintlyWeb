import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { MintlyClientService } from './mintly-client.service';
import { PlataformaService } from './plataforma.service';

describe('PlataformaService (painel do administrador)', () => {
  const user = {
    _id: 'a1',
    name: 'Nathan',
    email: 'n@mintly.test',
    role: 'platformAdmin' as const,
  };

  function create() {
    sessionStorage.clear();
    const platformClient = {
      login: vi
        .fn()
        .mockResolvedValue({ payload: { accessToken: 'at1', refreshToken: 'rt1', user } }),
      refresh: vi.fn().mockResolvedValue({ payload: { accessToken: 'at2', refreshToken: 'rt2' } }),
      logout: vi.fn().mockResolvedValue({ payload: null }),
      restaurants: vi
        .fn()
        .mockResolvedValue({ payload: { items: [], total: 0, page: 1, size: 25 } }),
      logs: vi.fn().mockResolvedValue({ payload: { items: [], total: 0, page: 1, size: 50 } }),
      ban: vi.fn(),
    };
    const router = { navigate: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: MintlyClientService, useValue: { client: { platformClient } } },
        { provide: Router, useValue: router },
      ],
    });
    return { svc: TestBed.inject(PlataformaService), platformClient, router };
  }

  afterEach(() => sessionStorage.clear());

  it('login guarda a sessão do painel só nesta aba, separada da do restaurante', async () => {
    const { svc, platformClient } = create();
    expect(svc.logado()).toBe(false);
    await svc.login(' n@mintly.test ', 'segredo');
    expect(platformClient.login).toHaveBeenCalledWith(
      { email: 'n@mintly.test', password: 'segredo' },
      { env: 'staging' },
    );
    expect(svc.logado()).toBe(true);
    expect(svc.admin()?.name).toBe('Nathan');
    expect(sessionStorage.getItem('mintly-platform-access')).toBe('at1');
    expect(localStorage.getItem('mintly-platform-access')).toBeNull();
    expect(sessionStorage.getItem('mintly-access-token')).toBeNull();
  });

  it('manda o token do painel e só os filtros preenchidos', async () => {
    const { svc, platformClient } = create();
    await svc.login('n@mintly.test', 'segredo');
    await svc.restaurantes({ search: '  pizza ', status: undefined, page: 1 });
    expect(platformClient.restaurants).toHaveBeenCalledWith(
      { search: 'pizza' },
      { env: 'staging', authorization: 'Bearer at1' },
    );
    await svc.logs({ kind: 'webhook', page: 2 });
    expect(platformClient.logs).toHaveBeenCalledWith(
      { kind: 'webhook', page: 2 },
      expect.objectContaining({ authorization: 'Bearer at1' }),
    );
  });

  it('401: renova o token uma vez e repete a chamada', async () => {
    const { svc, platformClient } = create();
    await svc.login('n@mintly.test', 'segredo');
    platformClient.restaurants
      .mockRejectedValueOnce(new ApiError('AUTH', 'Token inválido', 401))
      .mockResolvedValueOnce({ payload: { items: [], total: 3, page: 1, size: 25 } });
    const page = await svc.restaurantes({});
    expect(page.total).toBe(3);
    expect(platformClient.refresh).toHaveBeenCalledWith('rt1', { env: 'staging' });
    expect(platformClient.restaurants).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ authorization: 'Bearer at2' }),
    );
  });

  it('renovação recusada: sai do painel e volta ao login do painel', async () => {
    const { svc, platformClient, router } = create();
    await svc.login('n@mintly.test', 'segredo');
    platformClient.restaurants.mockRejectedValue(new ApiError('AUTH', 'Token inválido', 401));
    platformClient.refresh.mockRejectedValue(new ApiError('AUTH', 'Sessão expirada', 401));
    await expect(svc.restaurantes({})).rejects.toBeTruthy();
    expect(svc.logado()).toBe(false);
    expect(sessionStorage.getItem('mintly-platform-refresh')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/admin/login']);
  });

  it('outros erros não derrubam a sessão; a mensagem é a da API', async () => {
    const { svc, platformClient } = create();
    await svc.login('n@mintly.test', 'segredo');
    const erro = new ApiError('CONFLICT', 'Este restaurante já está banido.', 409);
    platformClient.ban.mockRejectedValue(erro);
    await expect(svc.banir('r1', 'motivo qualquer')).rejects.toBe(erro);
    expect(svc.logado()).toBe(true);
    expect(svc.errorMessage(erro)).toBe('Este restaurante já está banido.');
  });

  it('sair revoga a renovação e limpa a sessão', async () => {
    const { svc, platformClient, router } = create();
    await svc.login('n@mintly.test', 'segredo');
    await svc.logout();
    expect(platformClient.logout).toHaveBeenCalledWith('rt1', { env: 'staging' });
    expect(svc.logado()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/login']);
  });
});
