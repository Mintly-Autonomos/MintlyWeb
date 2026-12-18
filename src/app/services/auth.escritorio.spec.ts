import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { AuthService } from './auth.service';

declare const process: { env: Record<string, string | undefined> };
beforeAll(() => {
  process.env['BACK_END_URL'] = 'http://api.test';
});

const entrada = {
  accessToken: 'rat',
  refreshToken: 'rrt',
  restaurant: { id: 'r1', name: 'Cantina' },
  subscription: { endsAt: new Date('2027-01-10T00:00:00.000Z'), tier: 'basic' as const },
};

describe('AuthService — escritório de contabilidade dentro do restaurante (fase 2, parte 7)', () => {
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('entra só de leitura, na sessão desta aba, sem mexer na conta lembrada', () => {
    localStorage.setItem(
      'mintly-saved-account',
      JSON.stringify({ email: 'dono@x.test', nome: 'Dono' }),
    );
    auth.entrarComoEscritorio(entrada, { nome: 'Escritório Ana', email: 'ana@escritorio.test' });
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.ehEscritorio()).toBe(true);
    expect(auth.podeEscrever()).toBe(false);
    expect(auth.podeMudarCadastros()).toBe(false);
    expect(auth.podeVerRelatorios()).toBe(true);
    expect(auth.currentUser()?.empresa).toBe('Cantina');
    expect(localStorage.getItem('mintly-access-token')).toBeNull();
    expect(localStorage.getItem('mintly-saved-account')).toContain('dono@x.test');
  });

  it('dono e funcionários continuam podendo lançar', () => {
    expect(auth.ehEscritorio()).toBe(false);
    expect(auth.podeEscrever()).toBe(true);
  });

  it('renovação recusada (dono tirou o acesso) volta ao painel do escritório, sem "sessão expirada"', async () => {
    auth.entrarComoEscritorio(entrada, { nome: 'Escritório Ana', email: 'ana@escritorio.test' });
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const client = (auth as unknown as { authClient: { refresh: (...a: unknown[]) => unknown } })
      .authClient;
    vi.spyOn(client, 'refresh').mockRejectedValue(new ApiError('AUTH', 'Acesso encerrado', 401));
    expect(await auth.refresh()).toBe(false);
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/contabilidade']);
    expect(auth.consumeSessionEnded()).toBe(false);
  });
});
