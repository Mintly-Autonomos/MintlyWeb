import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import type { AccountingDashboard } from 'mintly-lib';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { ContabilidadePainelComponent } from './contabilidade-painel.component';

const firm = { id: 'f1', name: 'Escritório Ana', code: 'ESC-ABC234' };

function dashboard(): AccountingDashboard {
  return {
    firm,
    clients: [
      {
        linkId: 'l1',
        restaurantId: 'r1',
        restaurantName: 'Cantina',
        since: new Date('2026-06-01T12:00:00Z'),
        subscription: { status: 'active', endsAt: null, tier: 'basic' },
        warnings: [{ kind: 'noMovements', month: '2026-11' }],
        commission: { paidMonths: 3, nextRate: 0.15, totalCents: 6_750 },
        lastExportMonth: null,
      },
      {
        linkId: 'l2',
        restaurantId: 'r2',
        restaurantName: 'Pizzaria',
        since: new Date('2025-01-01T12:00:00Z'),
        subscription: { status: 'expired', endsAt: null, tier: 'basic' },
        warnings: [],
        commission: { paidMonths: 14, nextRate: 0.1, totalCents: 40_000 },
        lastExportMonth: '2026-10',
      },
    ],
    pending: [
      {
        linkId: 'p1',
        origin: 'ownerInvite',
        createdAt: new Date('2026-12-10T12:00:00Z'),
        firm: { ...firm, email: 'ana@escritorio.test' },
        restaurant: { id: 'r3', name: 'Lanchonete' },
      },
      {
        linkId: 'p2',
        origin: 'firmRequest',
        createdAt: new Date('2026-12-11T12:00:00Z'),
        firm: { ...firm, email: 'ana@escritorio.test' },
        restaurant: { id: 'r4', name: 'Doceria' },
      },
    ],
    income: {
      thisMonthCents: 2_250,
      last12MonthsCents: 46_750,
      totalCents: 46_750,
      byMonth: [
        { month: '2026-11', cents: 0 },
        { month: '2026-12', cents: 2_250 },
      ],
    },
  };
}

function render(over: Partial<Record<keyof ContabilidadeService, unknown>> = {}) {
  const svc = {
    contador: signal(null),
    painel: vi.fn(() => Promise.resolve(dashboard())),
    pedirAcesso: vi.fn(() => Promise.resolve({})),
    aceitar: vi.fn(() => Promise.resolve(null)),
    recusar: vi.fn(() => Promise.resolve(null)),
    encerrar: vi.fn(() => Promise.resolve(null)),
    entrarNoRestaurante: vi.fn(() => Promise.resolve()),
    abertura: vi.fn(() =>
      Promise.resolve({ activityStart: '2026-06', revenueBeforeMintly: [], history: [] }),
    ),
    logout: vi.fn(),
    errorMessage: (_e: unknown, f = 'Erro') => f,
    ...over,
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ContabilidadeService, useValue: svc }],
  });
  const fixture = TestBed.createComponent(ContabilidadePainelComponent);
  const el = fixture.nativeElement as HTMLElement;
  // As ações encadeiam promessas (ação → recarregar o painel): espera todas antes de olhar a tela.
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
    fixture.detectChanges();
  };
  const botao = (raiz: Element, texto: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto)!;
  return { fixture, el, svc, settle, botao };
}

describe('ContabilidadePainelComponent', () => {
  it('mostra a renda, o código do escritório, os pendentes e os clientes com os avisos', async () => {
    const { el, settle } = render();
    await settle();
    expect(el.querySelector('[data-testid="renda-mes"]')!.textContent).toContain('22,50');
    expect(el.textContent).toContain('ESC-ABC234');
    const pendentes = el.querySelector('[data-testid="pendentes"]')!;
    expect(pendentes.textContent).toContain('O dono convidou o escritório');
    expect(pendentes.textContent).toContain('aguardando o dono aceitar');
    const cantina = el.querySelector('[data-testid="cliente-r1"]')!;
    expect(cantina.textContent).toContain('Nenhum lançamento em Novembro/2026');
    expect(cantina.textContent).toContain('15% · 3 de 12 meses pagos');
    const pizzaria = el.querySelector('[data-testid="cliente-r2"]')!;
    expect(pizzaria.textContent).toContain('Tudo em dia.');
    expect(pizzaria.textContent).toContain('Vencida');
  });

  it('só entra em cliente com assinatura ativa', async () => {
    const { el, settle, svc, botao } = render();
    await settle();
    const pizzaria = el.querySelector('[data-testid="cliente-r2"]')!;
    expect(botao(pizzaria, 'Entrar').disabled).toBe(true);
    botao(el.querySelector('[data-testid="cliente-r1"]')!, 'Entrar').click();
    await settle();
    expect(svc.entrarNoRestaurante).toHaveBeenCalledWith('r1');
  });

  it('convite do dono: aceitar e recusar; pedido próprio: só cancelar', async () => {
    const { el, settle, svc, botao } = render();
    await settle();
    const itens = () => [...el.querySelectorAll('[data-testid="pendentes"] li')];
    expect(botao(itens()[1], 'Aceitar')).toBeUndefined();
    botao(itens()[0], 'Aceitar').click();
    await settle();
    expect(svc.aceitar).toHaveBeenCalledWith('p1');
    expect(svc.painel).toHaveBeenCalledTimes(2);
    botao(itens()[1], 'Cancelar pedido').click();
    await settle();
    expect(svc.recusar).toHaveBeenCalledWith('p2');
  });

  it('pedir acesso exige o código e limpa o campo depois de pedir', async () => {
    const { fixture, el, settle, svc } = render();
    await settle();
    const form = el.querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
    await settle();
    expect(svc.pedirAcesso).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Informe o código');
    const comp = fixture.componentInstance as unknown as { codigo: string; pedir(): Promise<void> };
    comp.codigo = 'RST-AB23CD';
    await comp.pedir();
    await settle();
    expect(svc.pedirAcesso).toHaveBeenCalledWith('RST-AB23CD');
    expect(comp.codigo).toBe('');
    expect(el.textContent).toContain('Pedido enviado');
  });

  it('parar de atender pede confirmação antes', async () => {
    const { el, settle, svc, botao } = render();
    await settle();
    const cantina = () => el.querySelector('[data-testid="cliente-r1"]')!;
    botao(cantina(), 'Parar de atender').click();
    await settle();
    expect(svc.encerrar).not.toHaveBeenCalled();
    botao(cantina(), 'Confirmar: parar de atender').click();
    await settle();
    expect(svc.encerrar).toHaveBeenCalledWith('l1');
  });

  it('abre e fecha a abertura da empresa de um cliente por vez', async () => {
    const { el, settle, svc, botao } = render();
    await settle();
    const cantina = () => el.querySelector('[data-testid="cliente-r1"]')!;
    expect(el.querySelector('app-contabilidade-abertura')).toBeNull();
    botao(cantina(), 'Abertura da empresa').click();
    await settle();
    expect(svc.abertura).toHaveBeenCalledWith('r1');
    expect(cantina().querySelector('app-contabilidade-abertura')).not.toBeNull();
    botao(cantina(), 'Fechar abertura').click();
    await settle();
    expect(el.querySelector('app-contabilidade-abertura')).toBeNull();
  });

  it('erro ao carregar aparece na tela', async () => {
    const { el, settle } = render({ painel: vi.fn(() => Promise.reject(new Error('x'))) });
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain(
      'Não foi possível carregar o painel.',
    );
  });
});
