import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PedidosService } from '../services/pedidos.service';

/** Tela dos pedidos: só com a sessão do aparelho (não a do restaurante). */
export const pedidosGuard: CanActivateFn = () => {
  const pedidos = inject(PedidosService);
  return pedidos.logado() ? true : inject(Router).createUrlTree(['/pedidos/entrar']);
};

/** Aparelho já logado: a entrada leva direto para os pedidos. */
export const pedidosGuestGuard: CanActivateFn = () => {
  const pedidos = inject(PedidosService);
  return pedidos.logado() ? inject(Router).createUrlTree(['/pedidos']) : true;
};
