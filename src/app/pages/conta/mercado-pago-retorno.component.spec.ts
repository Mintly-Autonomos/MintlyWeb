import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { MercadoPagoRetornoComponent } from './mercado-pago-retorno.component';

function render(query: Record<string, string>, falha = false) {
  const svc = {
    conectarMercadoPago: falha
      ? vi.fn().mockRejectedValue(new Error('venceu'))
      : vi.fn().mockResolvedValue({ connected: true }),
  };
  const router = { navigateByUrl: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: ContaPedidosService, useValue: svc },
      { provide: Router, useValue: router },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  const fixture = TestBed.createComponent(MercadoPagoRetornoComponent);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  };
  return { svc, router, el, settle };
}

describe('MercadoPagoRetornoComponent (parte 8b)', () => {
  it('manda code e state para a API e confirma a conexão', async () => {
    const t = render({ code: 'TG-1', state: 's1' });
    await t.settle();
    expect(t.svc.conectarMercadoPago).toHaveBeenCalledWith('TG-1', 's1');
    expect(t.el.textContent).toContain('Mercado Pago conectado');
    t.el.querySelector<HTMLButtonElement>('[data-testid="mp-voltar"]')!.click();
    expect(t.router.navigateByUrl).toHaveBeenCalledWith('/visao-geral');
  });

  it('voltou sem autorizar: não chama a API', async () => {
    const t = render({ error: 'access_denied' });
    await t.settle();
    expect(t.svc.conectarMercadoPago).not.toHaveBeenCalled();
    expect(t.el.textContent).toContain('não foi concluída');
  });

  it('a API recusou: mostra o motivo', async () => {
    const t = render({ code: 'TG-1', state: 'velho' }, true);
    await t.settle();
    expect(t.el.textContent).toContain('não foi concluída');
  });
});
