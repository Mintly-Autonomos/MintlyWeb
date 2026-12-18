import { TestBed } from '@angular/core/testing';
import type { MercadoPagoConnectionView } from 'mintly-lib';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { ContaMercadoPagoComponent } from './conta-mercado-pago.component';

const desligado: MercadoPagoConnectionView = {
  available: true,
  connected: false,
  mpUserId: null,
  connectedAt: null,
  liveMode: null,
};
const ligado: MercadoPagoConnectionView = {
  available: true,
  connected: true,
  mpUserId: '777',
  connectedAt: new Date('2026-12-18T12:00:00Z'),
  liveMode: false,
};

function render(view: MercadoPagoConnectionView | Error) {
  const svc = {
    mercadoPago:
      view instanceof Error ? vi.fn().mockRejectedValue(view) : vi.fn().mockResolvedValue(view),
    mercadoPagoUrl: vi.fn().mockRejectedValue(new Error('fora do ar')),
    desconectarMercadoPago: vi.fn().mockResolvedValue(desligado),
  };
  TestBed.configureTestingModule({ providers: [{ provide: ContaPedidosService, useValue: svc }] });
  const fixture = TestBed.createComponent(ContaMercadoPagoComponent);
  const el = fixture.nativeElement as HTMLElement;
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  };
  return { svc, el, q, settle };
}

describe('ContaMercadoPagoComponent (parte 8b)', () => {
  it('sem as credenciais na API: avisa que ainda não está disponível', async () => {
    const t = render({ ...desligado, available: false });
    await t.settle();
    expect(t.q('mp-indisponivel')).toBeTruthy();
    expect(t.q('mp-conectar')).toBeNull();
  });

  it('desconectado: botão de conectar; erro ao abrir o Mercado Pago aparece', async () => {
    const t = render(desligado);
    await t.settle();
    t.q('mp-conectar')!.click();
    await t.settle();
    expect(t.svc.mercadoPagoUrl).toHaveBeenCalled();
    expect(t.el.querySelector('[role="alert"]')).toBeTruthy();
    expect((t.q('mp-conectar') as HTMLButtonElement).disabled).toBe(false);
  });

  it('conectado: mostra a conta (de teste) e desconecta só depois de confirmar', async () => {
    const t = render(ligado);
    await t.settle();
    expect(t.q('mp-conectado')!.textContent).toContain('777');
    expect(t.q('mp-teste')).toBeTruthy();
    t.q('mp-desconectar')!.click();
    await t.settle();
    expect(t.svc.desconectarMercadoPago).not.toHaveBeenCalled();
    t.q('mp-confirmar-desconectar')!.click();
    await t.settle();
    expect(t.svc.desconectarMercadoPago).toHaveBeenCalled();
    expect(t.q('mp-conectar')).toBeTruthy();
  });

  it('erro ao carregar', async () => {
    const t = render(new Error('x'));
    await t.settle();
    expect(t.el.querySelector('[role="alert"]')).toBeTruthy();
  });
});
