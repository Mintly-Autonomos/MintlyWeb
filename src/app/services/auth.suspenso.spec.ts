import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { AuthService } from './auth.service';

declare const process: { env: Record<string, string | undefined> };
beforeAll(() => {
  process.env['BACK_END_URL'] = 'http://api.test';
});

const BANIDO = 'O acesso deste restaurante foi suspenso pelo Mintly. Fale com o suporte.';

describe('AuthService — restaurante banido pelo Mintly (fase 2, parte 6)', () => {
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  it('403 de banido com o app aberto: sai e leva ao login com o motivo', () => {
    localStorage.setItem('mintly-access-token', 'tok');
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    expect(auth.onApiError(new ApiError('APP-0003', BANIDO, 403))).toBe(true);
    expect(auth.suspenso()).toBe(BANIDO);
    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('mintly-access-token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('outro 403 (perfil sem permissão) não derruba a sessão', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    expect(auth.onApiError(new ApiError('APP-0003', 'Seu perfil não pode fazer isso.', 403))).toBe(
      false,
    );
    expect(auth.suspenso()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
