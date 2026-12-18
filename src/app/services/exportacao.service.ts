import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { Headers } from 'mintly-lib';
import { environment } from '../../environments/environment';
import { apiErrorInfo } from '../shared/api-error';
import { loadWorkbook } from '../shared/exceljs-loader';
import { AuthService } from './auth.service';
import {
  type CategoriaBruta,
  type ContaBruta,
  type DadosExportacao,
  type MembroBruto,
  type MovimentacaoBruta,
  type PratoBruto,
  type RestauranteBruto,
  montarPlanilha,
  nomeDoArquivo,
} from './exportacao.planilha';
import { MintlyClientService } from './mintly-client.service';

/** Tamanho de página pedido; a API pode devolver menos (o cardápio corta em 100), então se pede até vir vazio. */
const TAMANHO = 500;
/** Trava contra laço infinito se a API ignorar o número da página. */
const MAX_PAGINAS = 200;

/**
 * Baixa todos os dados do restaurante numa planilha do Excel (Minha conta → Restaurante, só o dono).
 * Busca direto da API, sem passar pelos signals das telas: a exportação tem de trazer tudo, inclusive
 * inativos, e não depende de qual tela a pessoa já abriu.
 */
@Injectable({ providedIn: 'root' })
export class ExportacaoService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private client = inject(MintlyClientService).client;

  private get headers(): Headers {
    return { env: environment.mintlyEnv, authorization: `Bearer ${this.auth.getAccessToken()}` };
  }

  private async call<T>(fn: (headers: Headers) => Promise<T>): Promise<T> {
    try {
      return await fn(this.headers);
    } catch (err) {
      if (apiErrorInfo(err).status === 401) {
        if (await this.auth.refresh()) return await fn(this.headers);
        this.router.navigate(['/auth/sessao-expirada']);
      }
      throw err;
    }
  }

  /**
   * Todas as páginas de uma listagem. Para quando uma página não traz nada novo: funciona com a API
   * devolvendo menos que o pedido (limite próprio) e sem depender de `pagination`, que nem toda rota manda.
   */
  private async todas<T extends { _id?: string }>(
    pagina: (page: number, h: Headers) => Promise<{ payload?: T[] | null }>,
  ): Promise<T[]> {
    const vistos = new Set<string>();
    const tudo: T[] = [];
    for (let page = 1; page <= MAX_PAGINAS; page++) {
      const res = await this.call((h) => pagina(page, h));
      const novos = (res.payload ?? []).filter((x) => {
        const id = x._id ?? '';
        if (id && vistos.has(id)) return false;
        if (id) vistos.add(id);
        return true;
      });
      if (novos.length === 0) break;
      tudo.push(...novos);
    }
    return tudo;
  }

  async coletar(): Promise<DadosExportacao> {
    const c = this.client;
    const [restaurante, membros, contas, categorias, movimentacoes, pratos] = await Promise.all([
      this.call((h) => c.restaurantClient.me({}, h)).then(
        (r) => (r.payload?.restaurant ?? null) as RestauranteBruto | null,
      ),
      // O escritório de contabilidade não vê a equipe (fase 2, parte 7): a aba sai vazia.
      this.auth.ehEscritorio()
        ? Promise.resolve([] as MembroBruto[])
        : this.call((h) => c.restaurantClient.listMembers(h)).then(
            (r) => (r.payload ?? []) as MembroBruto[],
          ),
      this.todas<ContaBruta>(
        (page, h) =>
          c.financialAccountClient.findAll({ page, size: TAMANHO }, h) as Promise<{
            payload?: ContaBruta[];
          }>,
      ),
      this.todas<CategoriaBruta>(
        (page, h) =>
          c.financialCategoryClient.findAll({ page, size: TAMANHO }, h) as Promise<{
            payload?: CategoriaBruta[];
          }>,
      ),
      this.todas<MovimentacaoBruta>(
        (page, h) =>
          c.financialMovementClient.list({ page, size: TAMANHO }, h) as Promise<{
            payload?: MovimentacaoBruta[];
          }>,
      ),
      this.todas<PratoBruto & { _id?: string }>(
        (page, h) =>
          c.menuItemClient.findAll({ page, size: TAMANHO }, h) as Promise<{
            payload?: (PratoBruto & { _id?: string })[];
          }>,
      ),
    ]);
    return {
      geradoEm: new Date(),
      restaurante,
      membros,
      contas,
      categorias,
      movimentacoes,
      pratos,
    };
  }

  /** Monta e baixa o .xlsx. Devolve o nome do arquivo (para a mensagem de sucesso). */
  async baixar(): Promise<string> {
    const dados = await this.coletar();
    const Workbook = await loadWorkbook();
    const wb = new Workbook();
    montarPlanilha(wb, dados);
    const buffer = await wb.xlsx.writeBuffer();
    const nome = nomeDoArquivo(dados.restaurante?.name, dados.geradoEm);
    const url = URL.createObjectURL(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
    return nome;
  }
}
