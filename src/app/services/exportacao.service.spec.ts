import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { ExportacaoService } from './exportacao.service';
import { MintlyClientService } from './mintly-client.service';

const ids = (prefixo: string, n: number, inicio = 0) =>
  Array.from({ length: n }, (_, i) => ({
    _id: `${prefixo}${inicio + i}`,
    name: `${prefixo}${inicio + i}`,
  }));

function montar(over: Record<string, unknown> = {}) {
  const client = {
    restaurantClient: {
      me: vi.fn(() => Promise.resolve({ payload: { restaurant: { name: 'Cantina' } } })),
      listMembers: vi.fn(() => Promise.resolve({ payload: [{ name: 'Bia' }] })),
    },
    financialAccountClient: {
      findAll: vi.fn((f: { page: number }) =>
        Promise.resolve({ payload: f.page === 1 ? ids('a', 2) : [] }),
      ),
    },
    financialCategoryClient: {
      // API que ignora a página e devolve sempre a mesma lista: não pode virar laço infinito.
      findAll: vi.fn(() => Promise.resolve({ payload: ids('c', 3) })),
    },
    financialMovementClient: {
      list: vi.fn((f: { page: number }) =>
        Promise.resolve({ payload: f.page <= 2 ? ids('m', 500, (f.page - 1) * 500) : [] }),
      ),
    },
    menuItemClient: {
      // O cardápio corta em 100 por página mesmo pedindo 500.
      findAll: vi.fn((f: { page: number }) =>
        Promise.resolve({ payload: f.page <= 2 ? ids('p', 100, (f.page - 1) * 100) : [] }),
      ),
    },
    ...over,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MintlyClientService, useValue: { client } },
      {
        provide: AuthService,
        useValue: { getAccessToken: () => 't', refresh: vi.fn(), ehEscritorio: () => false },
      },
      { provide: Router, useValue: { navigate: vi.fn() } },
    ],
  });
  return { svc: TestBed.inject(ExportacaoService), client };
}

describe('ExportacaoService.coletar', () => {
  it('traz todas as páginas de cada listagem, sem repetir', async () => {
    const { svc, client } = montar();
    const d = await svc.coletar();
    expect(d.restaurante?.name).toBe('Cantina');
    expect(d.membros).toHaveLength(1);
    expect(d.contas).toHaveLength(2);
    expect(d.movimentacoes).toHaveLength(1000);
    expect(d.pratos).toHaveLength(200);
    expect(client.menuItemClient.findAll).toHaveBeenCalledTimes(3);
  });

  it('para quando a página não traz nada novo (API que ignora a página)', async () => {
    const { svc, client } = montar();
    const d = await svc.coletar();
    expect(d.categorias).toHaveLength(3);
    expect(client.financialCategoryClient.findAll).toHaveBeenCalledTimes(2);
  });

  it('erro em qualquer busca derruba a exportação (não baixa planilha pela metade)', async () => {
    const { svc } = montar({
      menuItemClient: { findAll: vi.fn(() => Promise.reject(new Error('caiu'))) },
    });
    await expect(svc.coletar()).rejects.toThrow('caiu');
  });
});
