import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { PlatformRestaurantDetail } from 'mintly-lib';
import { AdminRestauranteComponent } from './admin-restaurante.component';
import { PlataformaService } from '../../services/plataforma.service';
import { ToastService } from '../../shared/toast.service';

describe('AdminRestauranteComponent (painel do administrador)', () => {
  const detalhe = (ban = false): PlatformRestaurantDetail => ({
    restaurant: {
      id: 'r1',
      name: 'Cantina Bela',
      createdAt: '2026-11-01T12:00:00.000Z',
      owner: { id: 'u1', name: 'Ana', email: 'ana@teste.com' },
      emails: ['ana@teste.com', 'bia@teste.com'],
      tier: 'basic',
      subscriptionStatus: 'active',
      endsAt: '2027-01-10T12:00:00.000Z',
      recurringStatus: 'authorized',
      region: { uf: 'SP', city: 'Campinas' },
      ban: ban
        ? { at: '2026-12-18T12:00:00.000Z', reason: 'Chargeback repetido', byName: 'Nathan' }
        : null,
    },
    members: [
      {
        id: 'u1',
        name: 'Ana',
        email: 'ana@teste.com',
        role: 'owner',
        status: 'active',
        lastAccessAt: null,
      },
      {
        id: 'u2',
        name: 'Bia',
        email: 'bia@teste.com',
        role: 'member',
        profile: 'operations',
        status: 'active',
        lastAccessAt: null,
      },
    ],
    history: [{ at: '2026-11-01T12:00:00.000Z', kind: 'created', text: 'Restaurante cadastrado' }],
  });

  function render(inicial: PlatformRestaurantDetail) {
    const plataforma = {
      restaurante: vi.fn().mockResolvedValue(inicial),
      banir: vi
        .fn()
        .mockResolvedValue({ restaurant: detalhe(true).restaurant, renewalCancelled: true }),
      desbanir: vi.fn().mockResolvedValue(detalhe().restaurant),
      trocarDono: vi.fn().mockResolvedValue(detalhe()),
      errorMessage: (_e: unknown, f: string) => f,
    };
    const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PlataformaService, useValue: plataforma },
        { provide: ToastService, useValue: toast },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'r1' }) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdminRestauranteComponent);
    const root = fixture.nativeElement as HTMLElement;
    const pronto = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const clicar = async (testid: string) => {
      root.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)!.click();
      await pronto();
    };
    return { fixture, root, plataforma, toast, pronto, clicar };
  }

  it('mostra pessoas, plano e histórico; só funcionário ativo pode virar dono', async () => {
    const { root, pronto, plataforma } = render(detalhe());
    await pronto();
    expect(plataforma.restaurante).toHaveBeenCalledWith('r1');
    const texto = root.textContent ?? '';
    expect(texto).toContain('Cantina Bela');
    expect(texto).toContain('Operação');
    expect(texto).toContain('Restaurante cadastrado');
    expect(root.querySelectorAll('[data-testid="admin-tornar-dono"]')).toHaveLength(1);
  });

  it('banir pede o motivo (mínimo 5 letras) e avisa quando a renovação foi cancelada', async () => {
    const { root, pronto, clicar, plataforma, toast } = render(detalhe());
    await pronto();
    await clicar('admin-banir');
    const motivo = root.querySelector<HTMLTextAreaElement>('[data-testid="admin-motivo"]')!;
    const botaoBanir = () =>
      [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Banir',
      )!;
    motivo.value = 'abc';
    motivo.dispatchEvent(new Event('input'));
    await pronto();
    expect(botaoBanir().disabled).toBe(true);
    motivo.value = 'Chargeback repetido';
    motivo.dispatchEvent(new Event('input'));
    await pronto();
    plataforma.restaurante.mockResolvedValue(detalhe(true));
    botaoBanir().click();
    await vi.waitFor(() => expect(plataforma.restaurante).toHaveBeenCalledTimes(2));
    await pronto();
    expect(plataforma.banir).toHaveBeenCalledWith('r1', 'Chargeback repetido');
    expect(toast.success).toHaveBeenCalledWith('Restaurante banido.');
    expect(root.textContent).toContain('Motivo: Chargeback repetido');
    expect(root.querySelector('[data-testid="admin-desbanir"]')).not.toBeNull();
  });

  it('renovação não cancelada no provedor: avisa para cancelar lá', async () => {
    const { root, pronto, clicar, plataforma, toast } = render(detalhe());
    plataforma.banir.mockResolvedValue({
      restaurant: detalhe(true).restaurant,
      renewalCancelled: false,
      renewalError: 'timeout',
    });
    await pronto();
    await clicar('admin-banir');
    const motivo = root.querySelector<HTMLTextAreaElement>('[data-testid="admin-motivo"]')!;
    motivo.value = 'Fraude no cartão';
    motivo.dispatchEvent(new Event('input'));
    await pronto();
    [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Banir')!
      .click();
    await pronto();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('timeout'));
  });

  it('desbanir e trocar o dono', async () => {
    const { pronto, clicar, plataforma, toast, root } = render(detalhe(true));
    await pronto();
    await clicar('admin-desbanir');
    expect(plataforma.desbanir).toHaveBeenCalledWith('r1');
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Banimento retirado'));

    await clicar('admin-tornar-dono');
    expect(root.textContent).toContain('O dono atual passa a Gerente');
    [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Trocar o dono')!
      .click();
    await pronto();
    expect(plataforma.trocarDono).toHaveBeenCalledWith('r1', 'u2');
    expect(toast.success).toHaveBeenCalledWith('Bia agora é o dono.');
  });
});
