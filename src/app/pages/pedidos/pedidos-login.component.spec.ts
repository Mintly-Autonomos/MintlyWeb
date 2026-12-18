import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { PedidosService } from '../../services/pedidos.service';
import { PedidosLoginComponent } from './pedidos-login.component';
import { pedidosGuard, pedidosGuestGuard } from '../../guards/pedidos.guard';

function render() {
  const svc = {
    entrar: vi.fn().mockResolvedValue(undefined),
    errorMessage: vi.fn((_e: unknown, fallback: string) => fallback),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: PedidosService, useValue: svc }],
  });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(PedidosLoginComponent);
  const el = fixture.nativeElement as HTMLElement;
  const comp = fixture.componentInstance as unknown as {
    codigo: string;
    pin: string;
    entrar: () => Promise<void>;
  };
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { el, comp, svc, navigate, settle };
}

afterEach(() => TestBed.resetTestingModule());

describe('Entrada dos aparelhos de pedidos', () => {
  it('exige código e PIN de 6 números antes de chamar a API', async () => {
    const { el, comp, svc, settle } = render();
    comp.codigo = 'RST-ABC234';
    comp.pin = '12a';
    await comp.entrar();
    await settle();
    expect(svc.entrar).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('PIN de 6 números');
  });

  it('entra e vai para os pedidos; PIN errado mostra a mensagem certa; outros erros, a da API', async () => {
    const { el, comp, svc, navigate, settle } = render();
    comp.codigo = 'RST-ABC234';
    comp.pin = '123456';
    await comp.entrar();
    expect(svc.entrar).toHaveBeenCalledWith('RST-ABC234', '123456');
    expect(navigate).toHaveBeenCalledWith(['/pedidos']);

    svc.entrar.mockRejectedValueOnce(new ApiError('AUTH-0001', 'x', 401));
    await comp.entrar();
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain(
      'Código do restaurante ou PIN incorretos',
    );

    svc.entrar.mockRejectedValueOnce(new ApiError('TOO_MANY', 'Muitos PINs errados.', 429));
    await comp.entrar();
    await settle();
    expect(svc.errorMessage).toHaveBeenCalled();
  });

  it('guards: sem sessão vai para a entrada; com sessão a entrada leva aos pedidos', () => {
    const logado = { value: false };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PedidosService, useValue: { logado: () => logado.value } },
      ],
    });
    const run = (g: typeof pedidosGuard) =>
      TestBed.runInInjectionContext(() => g({} as never, {} as never));
    expect(String(run(pedidosGuard))).toBe('/pedidos/entrar');
    expect(run(pedidosGuestGuard)).toBe(true);
    logado.value = true;
    expect(run(pedidosGuard)).toBe(true);
    expect(String(run(pedidosGuestGuard))).toBe('/pedidos');
  });
});
