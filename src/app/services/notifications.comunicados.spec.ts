import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { computeSubscriptionState } from 'mintly-lib';
import { AuthService } from './auth.service';
import { CardapioService } from './cardapio.service';
import { FluxoCaixaService } from './fluxo-caixa.service';
import { MintlyClientService } from './mintly-client.service';
import { NotificationsService } from './notifications.service';
import { RestauranteService } from './restaurante.service';

describe('NotificationsService: comunicados do Mintly no sininho', () => {
  function create(list: () => Promise<unknown>) {
    const notificationClient = { list: vi.fn(list), markRead: vi.fn().mockResolvedValue({}) };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            subscriptionState: () => computeSubscriptionState(null),
            podeMudarCadastros: () => false,
            podeVerRelatorios: () => false,
            getAccessToken: () => 'tok',
            onApiError: () => false,
            refresh: vi.fn().mockResolvedValue(false),
          },
        },
        { provide: CardapioService, useValue: { alertas: signal([]), refreshAlertas: vi.fn() } },
        {
          provide: RestauranteService,
          useValue: { profile: signal(null), refresh: vi.fn().mockResolvedValue(undefined) },
        },
        { provide: FluxoCaixaService, useValue: { fetchReport: vi.fn() } },
        { provide: MintlyClientService, useValue: { client: { notificationClient } } },
      ],
    });
    return { svc: TestBed.inject(NotificationsService), notificationClient };
  }

  const comunicado = (id: string, read = false) => ({
    id,
    title: `Novidade ${id}`,
    body: 'Chegou o estoque!\nConfira.',
    createdAt: '2026-12-18T10:00:00.000Z',
    read,
  });

  it('mostra só os não lidos, primeiro na lista, com "Marcar como lido"', async () => {
    const { svc, notificationClient } = create(async () => ({
      payload: [comunicado('n1'), comunicado('n2', true)],
    }));
    await svc.refresh();
    expect(notificationClient.list).toHaveBeenCalledWith({
      env: 'staging',
      authorization: 'Bearer tok',
    });
    expect(svc.notifications()).toEqual([
      expect.objectContaining({
        kind: 'announcement',
        id: 'n1',
        title: 'Novidade n1',
        description: 'Chegou o estoque!\nConfira.',
        actionLabel: 'Marcar como lido',
        dismissLabel: '',
      }),
    ]);
  });

  it('marcar como lido some na hora e avisa a API; se falhar, volta', async () => {
    const { svc, notificationClient } = create(async () => ({ payload: [comunicado('n1')] }));
    await svc.refresh();
    const n = svc.notifications()[0];
    await svc.markAnnouncementRead(n);
    expect(notificationClient.markRead).toHaveBeenCalledWith(
      'n1',
      expect.objectContaining({ env: 'staging' }),
    );
    expect(svc.count()).toBe(0);

    await svc.refresh();
    notificationClient.markRead.mockRejectedValueOnce(new Error('offline'));
    await expect(svc.markAnnouncementRead(svc.notifications()[0])).rejects.toThrow('offline');
    expect(svc.count()).toBe(1);
  });

  it('sem conseguir consultar, o sininho só fica sem comunicados', async () => {
    const { svc } = create(async () => {
      throw new Error('offline');
    });
    await svc.refresh();
    expect(svc.notifications()).toEqual([]);
  });
});
