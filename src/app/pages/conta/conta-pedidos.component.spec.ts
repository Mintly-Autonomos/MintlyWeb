import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { RestaurantOperationView } from 'mintly-lib';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { ContasService } from '../../services/contas.service';
import { CategoriasService } from '../../services/categorias.service';
import { ContaPedidosComponent } from './conta-pedidos.component';

const mesa = {
  id: 'a1',
  role: 'table' as const,
  name: 'Tablet 4',
  table: '4',
  active: true,
  createdAt: new Date('2026-12-18T12:00:00Z'),
  lastSeenAt: null,
};

const vazio: RestaurantOperationView = { code: 'RST-ABC234', accesses: [], settings: null };
const comMesa: RestaurantOperationView = { ...vazio, accesses: [mesa] };

function render(view: RestaurantOperationView = vazio) {
  const svc = {
    ver: vi.fn().mockResolvedValueOnce(view).mockResolvedValue(comMesa),
    criar: vi.fn().mockResolvedValue({ access: mesa, pin: '048213' }),
    novoPin: vi.fn().mockResolvedValue({ access: mesa, pin: '771100' }),
    desconectar: vi.fn().mockResolvedValue(vazio),
    salvarConfiguracao: vi
      .fn()
      .mockResolvedValue({ ...comMesa, settings: { accountId: 'c1', categoryId: 'k1' } }),
  };
  const contas = {
    accounts: signal([
      { id: 'c1', name: 'Caixa', active: true },
      { id: 'c2', name: 'Antiga', active: false },
    ]),
    refresh: vi.fn().mockResolvedValue(undefined),
  };
  const categorias = {
    categories: signal([
      { id: 'k1', name: 'Vendas', type: 'income', active: true },
      { id: 'k2', name: 'Insumos', type: 'expense', active: true },
      { id: 'k3', name: 'Saldo inicial', type: 'income', active: true, system: true },
    ]),
    refresh: vi.fn().mockResolvedValue(undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: ContaPedidosService, useValue: svc },
      { provide: ContasService, useValue: contas },
      { provide: CategoriasService, useValue: categorias },
    ],
  });
  const fixture = TestBed.createComponent(ContaPedidosComponent);
  const el = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(id: string) =>
    el.querySelector<T>(`[data-testid="${id}"]`);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
    fixture.detectChanges();
  };
  const comp = fixture.componentInstance as unknown as {
    novoPapel: string;
    novoNome: string;
    novaMesa: string;
    contaId: string;
    categoriaId: string;
  };
  return { fixture, el, q, svc, settle, comp };
}

describe('Minha conta → Aparelhos de pedidos', () => {
  it('mostra o código, o aviso sem configuração e só contas ativas e categorias de receita', async () => {
    const { q, el, settle } = render();
    await settle();
    expect(q('pedidos-codigo')!.textContent).toBe('RST-ABC234');
    expect(q('sem-aparelhos')).not.toBeNull();
    expect(q('config-vendas')!.textContent).toContain('não consegue marcar pedidos como pagos');
    const opcoes = (id: string) =>
      Array.from(el.querySelectorAll(`[data-testid="${id}"] option`)).map((o) =>
        o.textContent!.trim(),
      );
    expect(opcoes('campo-conta')).toEqual(['Escolha…', 'Caixa']);
    expect(opcoes('campo-categoria')).toEqual(['Escolha…', 'Vendas']);
  });

  it('cria o aparelho e mostra o PIN uma vez; mesa exige o número', async () => {
    const { q, el, svc, settle, comp } = render();
    await settle();
    comp.novoNome = 'Tablet 4';
    q('criar-aparelho')!.click();
    await settle();
    expect(svc.criar).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Informe a mesa');

    comp.novaMesa = '4';
    q('criar-aparelho')!.click();
    await settle();
    expect(svc.criar).toHaveBeenCalledWith({ role: 'table', name: 'Tablet 4', table: '4' });
    expect(q('pin-valor')!.textContent!.trim()).toBe('048213');
    expect(q('lista-aparelhos')!.textContent).toContain('Tablet 4');
    expect(comp.novoNome).toBe('');
    q('pin-ok')!.click();
    await settle();
    expect(q('pin-novo')).toBeNull();
  });

  it('aparelho sem nome não é criado', async () => {
    const { q, el, svc, settle } = render();
    await settle();
    q('criar-aparelho')!.click();
    await settle();
    expect(svc.criar).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Dê um nome');
  });

  it('gera PIN novo e desconecta com confirmação', async () => {
    const { q, svc, settle } = render(comMesa);
    await settle();
    expect(q('lista-aparelhos')!.textContent).toContain('Ainda não entrou');
    q('novo-pin-a1')!.click();
    await settle();
    expect(q('pin-valor')!.textContent!.trim()).toBe('771100');

    q('desconectar-a1')!.click();
    await settle();
    expect(svc.desconectar).not.toHaveBeenCalled();
    q('confirmar-desconectar-a1')!.click();
    await settle();
    expect(svc.desconectar).toHaveBeenCalledWith('a1');
    expect(q('pin-novo')).toBeNull();
    expect(q('sem-aparelhos')).not.toBeNull();
  });

  it('salva a conta e a categoria das vendas; erro da API aparece', async () => {
    const { q, el, svc, settle, comp } = render();
    await settle();
    const escolher = (id: string, valor: string) => {
      const s = q<HTMLSelectElement>(id)!;
      s.value = valor;
      s.dispatchEvent(new Event('change'));
    };
    escolher('campo-conta', 'c1');
    escolher('campo-categoria', 'k1');
    await settle();
    expect(comp.contaId).toBe('c1');
    q('salvar-config')!.click();
    await settle();
    expect(svc.salvarConfiguracao).toHaveBeenCalledWith('c1', 'k1');
    expect(el.textContent).toContain('Salvo.');
    expect(q('config-vendas')!.textContent).not.toContain('não consegue marcar');

    svc.novoPin.mockRejectedValueOnce({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Aparelho não encontrado.',
    });
    q('novo-pin-a1')!.click();
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Aparelho não encontrado.');
  });

  it('falha ao carregar mostra o erro', async () => {
    const { el, svc, settle } = render();
    svc.ver.mockReset().mockRejectedValue(new Error('rede'));
    await settle();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Não foi possível carregar');
  });
});
