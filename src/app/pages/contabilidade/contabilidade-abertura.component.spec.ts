import { TestBed } from '@angular/core/testing';
import type { ActivityStartChange, RestaurantOpeningView } from 'mintly-lib';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { ContabilidadeAberturaComponent } from './contabilidade-abertura.component';
import { autorMudanca, resumoAbertura, textoMesAbertura } from './abertura-historico.component';

const doVinculo: ActivityStartChange = {
  id: 'h1',
  at: new Date('2026-06-15T15:00:00Z'),
  source: 'link',
  firmName: 'Contábil Sol',
  byName: null,
  before: { activityStart: '', revenueBeforeMintly: [] },
  after: { activityStart: '2026-06', revenueBeforeMintly: [] },
  reason: null,
};

function view(over: Partial<RestaurantOpeningView> = {}): RestaurantOpeningView {
  return { activityStart: '2026-06', revenueBeforeMintly: [], history: [doVinculo], ...over };
}

function render(over: Partial<Record<keyof ContabilidadeService, unknown>> = {}) {
  const svc = {
    abertura: vi.fn(() => Promise.resolve(view())),
    salvarAbertura: vi.fn((_id: string, body: { activityStart: string }) =>
      Promise.resolve(
        view({
          activityStart: body.activityStart,
          history: [
            {
              ...doVinculo,
              id: 'h2',
              source: 'accountant',
              byName: 'Rita',
              reason: 'Contrato social',
              before: doVinculo.after,
              after: { activityStart: body.activityStart, revenueBeforeMintly: [] },
            },
            doVinculo,
          ],
        }),
      ),
    ),
    errorMessage: (_e: unknown, f = 'Erro') => f,
    ...over,
  };
  TestBed.configureTestingModule({ providers: [{ provide: ContabilidadeService, useValue: svc }] });
  const fixture = TestBed.createComponent(ContabilidadeAberturaComponent);
  fixture.componentRef.setInput('restaurantId', 'r1');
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
  const type = async (id: string, value: string) => {
    const campo = q<HTMLInputElement | HTMLTextAreaElement>(id)!;
    campo.value = value;
    campo.dispatchEvent(new Event('input'));
    await settle();
  };
  const click = async (id: string) => {
    q<HTMLButtonElement>(id)!.click();
    await settle();
  };
  return { el, q, svc, settle, type, click };
}

describe('ContabilidadeAberturaComponent', () => {
  it('carrega a abertura do cliente e mostra o histórico', async () => {
    const { q, svc, settle } = render();
    await settle();
    expect(svc.abertura).toHaveBeenCalledWith('r1');
    expect(q<HTMLInputElement>('abertura-inicio')!.value).toBe('2026-06');
    expect(q('abertura-historico')!.textContent).toContain('Preenchido ao vincular Contábil Sol');
    // Sem mudança e sem motivo, não salva.
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(true);
  });

  it('corrige o mês e o faturamento anterior, com motivo obrigatório', async () => {
    const { q, svc, settle, type, click, el } = render();
    await settle();
    await type('abertura-inicio', '2025-03');
    await click('abertura-adicionar');
    await type('abertura-mes-0', '2025-02');
    // Campo de dinheiro: cada dígito entra pelos centavos.
    await type('abertura-valor-0', '4200000');
    expect(q<HTMLInputElement>('abertura-valor-0')!.value).toBe('42.000,00');
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(true);
    await type('abertura-motivo', '  Contrato social ');
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(false);
    await click('abertura-salvar');
    expect(svc.salvarAbertura).toHaveBeenCalledWith('r1', {
      activityStart: '2025-03',
      revenueBeforeMintly: [{ month: '2025-02', amount: 42000 }],
      reason: 'Contrato social',
    });
    expect(el.textContent).toContain('Abertura corrigida.');
    expect(q('abertura-historico')!.textContent).toContain('Rita (Contábil Sol) corrigiu');
    expect(q<HTMLTextAreaElement>('abertura-motivo')!.value).toBe('');
  });

  it('mês repetido ou abertura vazia bloqueiam o salvar', async () => {
    const { q, settle, type, click, el } = render();
    await settle();
    await type('abertura-motivo', 'Correção');
    await click('abertura-adicionar');
    await type('abertura-mes-0', '2025-10');
    await type('abertura-valor-0', '100');
    await click('abertura-adicionar');
    await type('abertura-mes-1', '2025-10');
    await type('abertura-valor-1', '100');
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(true);
    expect(el.textContent).toContain('cada um uma vez só');
    el.querySelectorAll<HTMLButtonElement>('li button')[1].click();
    await settle();
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(false);
    await type('abertura-inicio', '');
    expect(q<HTMLButtonElement>('abertura-salvar')!.disabled).toBe(true);
  });

  it('erros ao carregar e ao salvar aparecem na tela', async () => {
    const falhaLer = render({ abertura: vi.fn(() => Promise.reject(new Error('x'))) });
    await falhaLer.settle();
    expect(falhaLer.el.querySelector('[role="alert"]')!.textContent).toContain(
      'Não foi possível carregar a abertura da empresa.',
    );
    TestBed.resetTestingModule();
    const falhaSalvar = render({ salvarAbertura: vi.fn(() => Promise.reject(new Error('x'))) });
    await falhaSalvar.settle();
    await falhaSalvar.type('abertura-inicio', '2025-03');
    await falhaSalvar.type('abertura-motivo', 'Contrato social');
    await falhaSalvar.click('abertura-salvar');
    expect(falhaSalvar.el.textContent).toContain('Não foi possível salvar a correção.');
  });

  it('textos do histórico', () => {
    expect(textoMesAbertura('')).toBe('não informado');
    expect(resumoAbertura({ activityStart: '2025-03', revenueBeforeMintly: [] })).toBe(
      'Março/2025',
    );
    expect(
      resumoAbertura({
        activityStart: '2025-03',
        revenueBeforeMintly: [
          { month: '2025-01', amount: 1000 },
          { month: '2025-02', amount: 900 },
        ],
      }),
    ).toMatch(/^Março\/2025 · 2 meses antes do Mintly \(R\$\s1\.900,00\)$/);
    expect(
      resumoAbertura({ activityStart: '', revenueBeforeMintly: [{ month: '2025-01', amount: 1 }] }),
    ).toContain('não informado · 1 mês antes do Mintly');
    expect(autorMudanca(doVinculo)).toBe('Preenchido ao vincular Contábil Sol');
    expect(autorMudanca({ ...doVinculo, source: 'accountant', byName: null })).toBe(
      'Contábil Sol corrigiu',
    );
  });
});
