import { TestBed } from '@angular/core/testing';
import type { RestaurantAccountingView } from 'mintly-lib';
import { ContaContabilidadeService } from '../../services/conta-contabilidade.service';
import { ContaContabilidadeComponent } from './conta-contabilidade.component';

const firm = { id: 'f1', name: 'Escritório Ana', code: 'ESC-ABC234', email: 'ana@escritorio.test' };

const comPedido: RestaurantAccountingView = {
  code: 'RST-ABC234',
  active: null,
  pending: [
    {
      linkId: 'p1',
      origin: 'firmRequest',
      createdAt: new Date('2026-12-10T12:00:00Z'),
      firm,
      restaurant: { id: 'r1', name: 'Cantina' },
    },
  ],
};

const ativo: RestaurantAccountingView = {
  code: 'RST-ABC234',
  active: { linkId: 'l1', since: new Date('2026-06-01T12:00:00Z'), firm },
  pending: [],
};

function render(dono: boolean, view: RestaurantAccountingView = comPedido) {
  const svc = {
    ver: vi.fn(() => Promise.resolve(view)),
    convidar: vi.fn(() => Promise.resolve(view)),
    aceitar: vi.fn(() => Promise.resolve(ativo)),
    recusar: vi.fn(() => Promise.resolve({ ...view, pending: [] })),
    encerrar: vi.fn(() => Promise.resolve({ ...ativo, active: null })),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: ContaContabilidadeService, useValue: svc }],
  });
  const fixture = TestBed.createComponent(ContaContabilidadeComponent);
  fixture.componentRef.setInput('dono', dono);
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(id: string) =>
    el.querySelector<T>(`[data-testid="${id}"]`);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, q, svc, settle };
}

describe('Minha conta → Escritório de contabilidade', () => {
  it('funcionário vê só o código do restaurante, sem convidar nem aceitar', async () => {
    const { q, settle } = render(false);
    await settle();
    expect(q('codigo-restaurante')!.textContent).toBe('RST-ABC234');
    expect(q('campo-escritorio')).toBeNull();
    expect(q('pedidos-escritorio')!.textContent).toContain('pediu acesso');
    expect(q('aceitar-p1')).toBeNull();
    expect(q('recusar-p1')).toBeNull();
  });

  it('dono aceita o pedido do escritório e passa a ver quem atende', async () => {
    const { q, svc, settle } = render(true);
    await settle();
    q('aceitar-p1')!.click();
    await settle();
    expect(svc.aceitar).toHaveBeenCalledWith('p1');
    expect(q('escritorio-ativo')!.textContent).toContain('Escritório Ana');
    expect(q('campo-escritorio')).toBeNull();
  });

  it('dono convida pelo e-mail ou código; campo vazio não chama a API', async () => {
    const { fixture, q, el, svc, settle } = render(true);
    await settle();
    q('convidar-escritorio')!.click();
    await settle();
    expect(svc.convidar).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Informe o e-mail');
    (fixture.componentInstance as unknown as { alvo: string }).alvo = 'ESC-ABC234';
    q('convidar-escritorio')!.click();
    await settle();
    expect(svc.convidar).toHaveBeenCalledWith('ESC-ABC234');
  });

  it('tirar o acesso pede confirmação', async () => {
    const { q, svc, settle } = render(true, ativo);
    await settle();
    q('encerrar-escritorio')!.click();
    await settle();
    expect(svc.encerrar).not.toHaveBeenCalled();
    q('confirmar-encerrar')!.click();
    await settle();
    expect(svc.encerrar).toHaveBeenCalledWith('l1');
    expect(q('escritorio-ativo')).toBeNull();
  });

  it('erro ao carregar aparece na seção', async () => {
    const { el, svc, settle } = render(true);
    svc.ver.mockReturnValueOnce(Promise.reject(new Error('x')));
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain(
      'Não foi possível carregar o escritório de contabilidade.',
    );
  });
});
