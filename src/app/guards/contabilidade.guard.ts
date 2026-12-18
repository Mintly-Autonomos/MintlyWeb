import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ContabilidadeService } from '../services/contabilidade.service';

/** Painel do escritório de contabilidade: só com a sessão do painel (não a do restaurante). */
export const contabilidadeGuard: CanActivateFn = () => {
  const contabilidade = inject(ContabilidadeService);
  return contabilidade.logado() ? true : inject(Router).createUrlTree(['/contabilidade/entrar']);
};

/** Já entrou no painel: o login e o cadastro do escritório levam direto para dentro. */
export const contabilidadeGuestGuard: CanActivateFn = () => {
  const contabilidade = inject(ContabilidadeService);
  return contabilidade.logado() ? inject(Router).createUrlTree(['/contabilidade']) : true;
};
