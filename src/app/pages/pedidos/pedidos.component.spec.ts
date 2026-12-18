import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import type { OperationRole, OperationSession, Order } from 'mintly-lib';
import { PedidosService } from '../../services/pedidos.service';
import { PedidosComponent, hora, pedidoEncerrado } from './pedidos.component';

const cardapio = [
  { id: 'm1', name: 'Pizza', price: 45.5, category: 'Massas', hasPhoto: true },
  { id: 'm2', name: 'Suco', price: 9.9, category: null, hasPhoto: false },
];

function pedido(over: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    number: 1,
    day: '2026-12-18',
    table: '4',
    status: 'received',
    items: [{ menuItemId: 'm1', name: 'Pizza', unitPrice: 45.5, qty: 2, note: 'sem cebola' }],
    total: 91,
    note: null,
    createdBy: { accessId: 'a-mesa', role: 'table', name: 'Tablet 4' },
    createdAt: new Date('2026-12-18T15:30:00Z'),
    updatedAt: new Date('2026-12-18T15:30:00Z'),
    paid: null,
    calls: [],
    ...over,
  };
}

function render(role: OperationRole, pedidos: Order[] = [pedido()], id = 'a-mesa') {
  const sessao = signal<OperationSession | null>({
    id,
    role,
    name: role === 'table' ? 'Tablet 4' : 'Aparelho',
    table: role === 'table' ? '4' : null,
    restaurant: { id: 'r1', name: 'Cantina' },
  });
  const svc = {
    sessao,
    atualizarSessao: vi.fn().mockResolvedValue(sessao()),
    pedidos: vi.fn().mockResolvedValue(pedidos),
    chamadas: vi.fn().mockResolvedValue([]),
    cardapio: vi.fn().mockResolvedValue(cardapio),
    foto: vi.fn().mockResolvedValue('data:image/png;base64,AAA'),
    criar: vi.fn().mockResolvedValue(pedido()),
    alterarItens: vi.fn().mockResolvedValue(pedido()),
    mudarStatus: vi.fn().mockResolvedValue(pedido()),
    chamar: vi.fn().mockResolvedValue(pedido()),
    pagar: vi.fn().mockResolvedValue(pedido()),
    checkout: vi.fn().mockResolvedValue('https://mp.test/sandbox'),
    lerChamada: vi.fn().mockResolvedValue(null),
    sair: vi.fn().mockResolvedValue(undefined),
    errorMessage: vi.fn((err: { message?: string }) => err?.message ?? 'Erro'),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: PedidosService, useValue: svc }],
  });
  const fixture = TestBed.createComponent(PedidosComponent);
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(id: string) =>
    el.querySelector<T>(`[data-testid="${id}"]`);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
    fixture.detectChanges();
  };
  const comp = fixture.componentInstance as unknown as {
    mesa: string;
    obs: string;
    mensagem: string;
  };
  return { fixture, el, q, svc, settle, comp };
}

afterEach(() => TestBed.resetTestingModule());

describe('Aparelhos de pedidos (/pedidos)', () => {
  it('helpers: encerrado = cancelado ou pago e pronto; hora em HH:MM', () => {
    expect(pedidoEncerrado(pedido({ status: 'cancelled' }))).toBe(true);
    expect(pedidoEncerrado(pedido({ status: 'ready' }))).toBe(false);
    expect(
      pedidoEncerrado(
        pedido({
          status: 'ready',
          paid: { method: 'pix', at: new Date(), byName: 'Caixa', movementId: 'x' },
        }),
      ),
    ).toBe(true);
    expect(hora('2026-12-18T15:30:00Z')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('mesa: monta o pedido pelo cardápio (com foto), sem escolher mesa, e envia', async () => {
    const { q, el, svc, settle, comp } = render('table');
    await settle();
    expect(q('cabecalho-aparelho')!.textContent).toContain('Cantina');
    expect(q('cabecalho-aparelho')!.textContent).toContain('mesa 4');
    // Pedido recebido e meu: posso alterar e cancelar, não posso mudar status nem receber.
    expect(q('alterar-1')).not.toBeNull();
    expect(q('cancelar-1')).not.toBeNull();
    expect(q('status-1-preparing')).toBeNull();
    expect(q('receber-1')).toBeNull();
    expect(q('chamar-1')).toBeNull();

    q('novo-pedido')!.click();
    await settle();
    expect(q('campo-mesa-pedido')).toBeNull();
    expect(el.querySelector('[data-testid="prato-m1"] img')!.getAttribute('src')).toContain(
      'data:image',
    );
    expect(svc.foto).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Outros');
    q('prato-m1')!.click();
    q('prato-m1')!.click();
    q('prato-m2')!.click();
    await settle();
    expect(q('qtd-0')!.textContent).toBe('2');
    expect(q('total-carrinho')!.textContent).toContain('100,90');
    q('menos-1')!.click();
    await settle();
    expect(q('linha-1')).toBeNull();
    const nota = q<HTMLInputElement>('nota-0')!;
    nota.value = ' sem cebola ';
    nota.dispatchEvent(new Event('input'));
    comp.obs = 'rápido';
    comp.mesa = '9';
    await settle();
    q('enviar-pedido')!.click();
    await settle();
    expect(svc.criar).toHaveBeenCalledWith(
      [{ menuItemId: 'm1', qty: 2, note: 'sem cebola' }],
      undefined,
      'rápido',
    );
    expect(q('montar-pedido')).toBeNull();
  });

  it('mesa não mexe no pedido dos outros nem depois que a cozinha começou', async () => {
    const { q, settle } = render('table', [
      pedido({ createdBy: { accessId: 'outro', role: 'waiter', name: 'Ana' } }),
      pedido({ id: 'o2', number: 2, status: 'preparing' }),
    ]);
    await settle();
    expect(q('alterar-1')).toBeNull();
    expect(q('cancelar-1')).toBeNull();
    expect(q('alterar-2')).toBeNull();
    expect(q('cancelar-2')).toBeNull();
  });

  it('garçom escolhe a mesa; alterar carrega os itens e salva; cancelar pede confirmação', async () => {
    const { q, svc, settle, comp } = render(
      'waiter',
      [pedido({ createdBy: { accessId: 'a-g', role: 'waiter', name: 'Ana' } })],
      'a-g',
    );
    await settle();
    q('novo-pedido')!.click();
    await settle();
    expect(q('campo-mesa-pedido')).not.toBeNull();
    comp.mesa = '7';
    q('prato-m2')!.click();
    await settle();
    q('enviar-pedido')!.click();
    await settle();
    expect(svc.criar).toHaveBeenCalledWith([{ menuItemId: 'm2', qty: 1 }], '7', '');

    q('alterar-1')!.click();
    await settle();
    expect(q<HTMLInputElement>('nota-0')!.value).toBe('sem cebola');
    q('mais-0')!.click();
    await settle();
    q('enviar-pedido')!.click();
    await settle();
    expect(svc.alterarItens).toHaveBeenCalledWith('o1', [
      { menuItemId: 'm1', qty: 3, note: 'sem cebola' },
    ]);

    q('cancelar-1')!.click();
    await settle();
    expect(svc.mudarStatus).not.toHaveBeenCalled();
    q('confirmar-cancelar-1')!.click();
    await settle();
    expect(svc.mudarStatus).toHaveBeenCalledWith('o1', 'cancelled');
  });

  it('cozinha: quadro por status, avança o pedido e chama quem pediu; não faz pedido', async () => {
    const { q, svc, settle, comp } = render(
      'kitchen',
      [
        pedido(),
        pedido({ id: 'o2', number: 2, status: 'ready' }),
        pedido({ id: 'o3', number: 3, status: 'cancelled' }),
      ],
      'a-coz',
    );
    await settle();
    expect(q('novo-pedido')).toBeNull();
    expect(q('coluna-received')!.textContent).toContain('Pedido 1');
    expect(q('coluna-ready')!.textContent).toContain('Pedido 2');
    expect(q('quadro-cozinha')!.textContent).not.toContain('Pedido 3');
    expect(q('receber-1')).toBeNull();
    expect(q('status-2-preparing')!.textContent).toContain('Voltar para o preparo');

    q('status-1-preparing')!.click();
    await settle();
    expect(svc.mudarStatus).toHaveBeenCalledWith('o1', 'preparing');

    q('chamar-2')!.click();
    await settle();
    expect(comp.mensagem).toBe('Pedido pronto');
    q('enviar-chamada-2')!.click();
    await settle();
    expect(svc.chamar).toHaveBeenCalledWith('o2', 'Pedido pronto');
  });

  it('caixa recebe escolhendo a forma; erro da API aparece e a lista atualiza', async () => {
    const { q, el, svc, settle } = render(
      'cashier',
      [
        pedido({ status: 'ready' }),
        pedido({
          id: 'o2',
          number: 2,
          status: 'ready',
          paid: { method: 'cash', at: new Date(), byName: 'Caixa', movementId: 'm' },
        }),
      ],
      'a-cx',
    );
    await settle();
    expect(q('encerrados')!.textContent).toContain('Pedido 2');
    expect(q('encerrados')!.textContent).toContain('Pago · Dinheiro');
    q('receber-1')!.click();
    await settle();
    svc.pagar.mockRejectedValueOnce({
      message: 'Antes de marcar pedidos como pagos, o dono escolhe…',
    });
    q('pagar-1-pix')!.click();
    await settle();
    expect(svc.pagar).toHaveBeenCalledWith('o1', 'pix');
    expect(q('erro')!.textContent).toContain('Antes de marcar');
    expect(q('formas-1')).not.toBeNull();
    q('pagar-1-pix')!.click();
    await settle();
    expect(q('formas-1')).toBeNull();
    expect(el.textContent).toContain('Em andamento');
  });

  it('Mercado Pago (8b): a mesa paga o próprio pedido pelo link; pago mostra o comprovante', async () => {
    const abrir = vi
      .spyOn(
        PedidosComponent.prototype as unknown as { abrirLink: (u: string) => void },
        'abrirLink',
      )
      .mockImplementation(() => undefined);
    const mesa = render('table', [
      pedido(),
      pedido({ id: 'o2', number: 2, createdBy: { accessId: 'outra', role: 'table', name: 'T5' } }),
    ]);
    await mesa.settle();
    expect(mesa.q('mercado-pago-1')).not.toBeNull();
    // A mesa só vê os próprios pedidos, mas mesmo assim o botão não aparece em pedido de outra.
    expect(mesa.q('mercado-pago-2')).toBeNull();
    mesa.svc.checkout.mockRejectedValueOnce({
      message: 'O restaurante ainda não conectou a conta',
    });
    mesa.q('mercado-pago-1')!.click();
    await mesa.settle();
    expect(mesa.q('erro')!.textContent).toContain('ainda não conectou');
    mesa.q('mercado-pago-1')!.click();
    await mesa.settle();
    expect(mesa.svc.checkout).toHaveBeenCalledWith('o1');
    expect(abrir).toHaveBeenCalledWith('https://mp.test/sandbox');
    TestBed.resetTestingModule();

    const cozinha = render('kitchen', [pedido()], 'a-coz');
    await cozinha.settle();
    expect(cozinha.q('mercado-pago-1')).toBeNull();
    TestBed.resetTestingModule();

    const pago = render(
      'waiter',
      [
        pedido({
          status: 'ready',
          paid: {
            method: 'mercadopago',
            at: new Date(),
            byName: 'Mercado Pago',
            movementId: 'm',
            receipt: '555',
          },
        }),
      ],
      'a-gar',
    );
    await pago.settle();
    expect(pago.el.textContent).toContain('Pago · Mercado Pago');
    expect(pago.q('comprovante-1')!.textContent).toContain('555');
    expect(pago.q('mercado-pago-1')).toBeNull();
    abrir.mockRestore();
  });

  it('sino: mostra as chamadas e marca como lida; sair encerra', async () => {
    const { q, svc, settle } = render('table');
    svc.chamadas.mockResolvedValue([
      {
        id: 'c1',
        message: 'Pizza saindo!',
        at: new Date(),
        byName: 'Cozinha',
        readAt: null,
        orderId: 'o1',
        orderNumber: 1,
        table: '4',
      },
    ]);
    await settle();
    expect(q('sino-contador')!.textContent).toBe('1');
    q('sino')!.click();
    await settle();
    expect(q('painel-chamadas')!.textContent).toContain('Pizza saindo!');
    q('ler-chamada-c1')!.click();
    await settle();
    expect(svc.lerChamada).toHaveBeenCalledWith('o1', 'c1');
    expect(q('sino-contador')).toBeNull();

    q('sair')!.click();
    await settle();
    expect(svc.sair).toHaveBeenCalled();
  });

  it('falha ao atualizar mostra "sem conexão" até a próxima volta dar certo', async () => {
    const { fixture, q, svc, settle } = render('waiter');
    svc.pedidos.mockRejectedValueOnce(new Error('rede'));
    await settle();
    expect(q('sem-conexao')).not.toBeNull();
    await (fixture.componentInstance as unknown as { atualizar: () => Promise<void> }).atualizar();
    await settle();
    expect(q('sem-conexao')).toBeNull();
  });
});
