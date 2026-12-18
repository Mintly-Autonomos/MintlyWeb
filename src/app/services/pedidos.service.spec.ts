import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ApiError } from 'mintly-lib';
import { MintlyClientService } from './mintly-client.service';
import { PedidosService } from './pedidos.service';

describe('PedidosService (sessão do aparelho de pedidos)', () => {
  const access = {
    id: 'a1',
    role: 'waiter' as const,
    name: 'Ana',
    table: null,
    restaurant: { id: 'r1', name: 'Cantina' },
  };

  function create() {
    localStorage.clear();
    const operationClient = {
      login: vi
        .fn()
        .mockResolvedValue({ payload: { accessToken: 'at1', refreshToken: 'rt1', access } }),
      refresh: vi.fn().mockResolvedValue({ payload: { accessToken: 'at2', refreshToken: 'rt2' } }),
      logout: vi.fn().mockResolvedValue({ payload: null }),
      me: vi.fn().mockResolvedValue({ payload: { ...access, name: 'Ana Paula' } }),
      menu: vi.fn().mockResolvedValue({ payload: [] }),
      menuPhoto: vi.fn().mockResolvedValue({ payload: { photo: 'data:x' } }),
      orders: vi.fn().mockResolvedValue({ payload: [] }),
      create: vi.fn().mockResolvedValue({ payload: { id: 'o1' } }),
      updateItems: vi.fn().mockResolvedValue({ payload: { id: 'o1' } }),
      setStatus: vi.fn().mockResolvedValue({ payload: { id: 'o1' } }),
      call: vi.fn().mockResolvedValue({ payload: { id: 'o1' } }),
      pay: vi.fn().mockResolvedValue({ payload: { id: 'o1' } }),
      checkout: vi.fn().mockResolvedValue({ payload: { checkoutUrl: 'https://mp.test/x' } }),
      calls: vi.fn().mockResolvedValue({ payload: [] }),
      readCall: vi.fn().mockResolvedValue({ payload: null }),
    };
    const router = { navigate: vi.fn().mockResolvedValue(true) };
    TestBed.configureTestingModule({
      providers: [
        { provide: MintlyClientService, useValue: { client: { operationClient } } },
        { provide: Router, useValue: router },
      ],
    });
    return { svc: TestBed.inject(PedidosService), operationClient, router };
  }

  afterEach(() => localStorage.clear());

  it('entra com código e PIN e guarda a sessão no aparelho (sobrevive a recarregar)', async () => {
    const { svc, operationClient } = create();
    expect(svc.logado()).toBe(false);
    await svc.entrar(' rst-abc234 ', ' 123456 ');
    expect(operationClient.login).toHaveBeenCalledWith(
      { restaurantCode: 'rst-abc234', pin: '123456' },
      expect.objectContaining({ env: expect.any(String) }),
    );
    expect(svc.logado()).toBe(true);
    expect(svc.sessao()).toEqual(access);
    expect(localStorage.getItem('mintly-operation-access')).toBe('at1');
    expect(JSON.parse(localStorage.getItem('mintly-operation-session')!)).toEqual(access);

    const s = await svc.atualizarSessao();
    expect(s.name).toBe('Ana Paula');
    expect(svc.sessao()!.name).toBe('Ana Paula');
  });

  it('manda o token do aparelho em cada chamada e monta o pedido sem campos vazios', async () => {
    const { svc, operationClient } = create();
    await svc.entrar('RST-ABC234', '123456');
    await svc.criar([{ menuItemId: 'm1', qty: 2 }], '  ', '  ');
    expect(operationClient.create).toHaveBeenCalledWith(
      { items: [{ menuItemId: 'm1', qty: 2 }] },
      expect.objectContaining({ authorization: 'Bearer at1' }),
    );
    await svc.criar([{ menuItemId: 'm1', qty: 1 }], ' 7 ', ' rápido ');
    expect(operationClient.create).toHaveBeenLastCalledWith(
      { items: [{ menuItemId: 'm1', qty: 1 }], table: '7', note: 'rápido' },
      expect.anything(),
    );
    await svc.alterarItens('o1', [{ menuItemId: 'm1', qty: 3 }]);
    expect(operationClient.updateItems).toHaveBeenCalledWith(
      'o1',
      { items: [{ menuItemId: 'm1', qty: 3 }] },
      expect.anything(),
    );
    await svc.mudarStatus('o1', 'preparing');
    expect(operationClient.setStatus).toHaveBeenCalledWith(
      'o1',
      { status: 'preparing' },
      expect.anything(),
    );
    await svc.chamar('o1', ' Pronto ');
    expect(operationClient.call).toHaveBeenCalledWith(
      'o1',
      { message: 'Pronto' },
      expect.anything(),
    );
    await svc.pagar('o1', 'pix');
    expect(operationClient.pay).toHaveBeenCalledWith('o1', { method: 'pix' }, expect.anything());
    expect(await svc.checkout('o1')).toBe('https://mp.test/x');
    expect(operationClient.checkout).toHaveBeenCalledWith('o1', expect.anything());
    expect(await svc.foto('m1')).toBe('data:x');
    await svc.cardapio();
    await svc.pedidos();
    await svc.chamadas();
    await svc.lerChamada('o1', 'c1');
    expect(operationClient.readCall).toHaveBeenCalledWith('o1', 'c1', expect.anything());
  });

  it('401: renova uma vez e repete; renovação recusada (aparelho desconectado) volta para a entrada', async () => {
    const { svc, operationClient, router } = create();
    await svc.entrar('RST-ABC234', '123456');
    operationClient.orders.mockRejectedValueOnce(new ApiError('AUTH-0001', 'expirado', 401));
    await svc.pedidos();
    expect(operationClient.refresh).toHaveBeenCalledWith('rt1', expect.anything());
    expect(operationClient.orders).toHaveBeenLastCalledWith(
      expect.objectContaining({ authorization: 'Bearer at2' }),
    );

    operationClient.orders.mockRejectedValueOnce(new ApiError('AUTH-0001', 'expirado', 401));
    operationClient.refresh.mockRejectedValueOnce(new ApiError('AUTH-0001', 'desconectado', 401));
    await expect(svc.pedidos()).rejects.toBeInstanceOf(ApiError);
    expect(svc.logado()).toBe(false);
    expect(localStorage.getItem('mintly-operation-access')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/pedidos/entrar']);
  });

  it('outros erros não derrubam a sessão; sair avisa a API e limpa o aparelho', async () => {
    const { svc, operationClient, router } = create();
    await svc.entrar('RST-ABC234', '123456');
    operationClient.pay.mockRejectedValueOnce(
      new ApiError('CONFLICT', 'Este pedido já foi pago.', 409),
    );
    const err = await svc.pagar('o1', 'cash').catch((e) => e);
    expect(svc.errorMessage(err)).toBe('Este pedido já foi pago.');
    expect(svc.logado()).toBe(true);

    await svc.sair();
    expect(operationClient.logout).toHaveBeenCalledWith('rt1', expect.anything());
    expect(svc.logado()).toBe(false);
    expect(svc.sessao()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/pedidos/entrar']);
  });
});
