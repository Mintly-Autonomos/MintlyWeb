import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PlataformaService } from '../services/plataforma.service';

/** Painel do administrador do sistema: só com a sessão do painel (não a do restaurante). */
export const plataformaGuard: CanActivateFn = () => {
  const plataforma = inject(PlataformaService);
  return plataforma.logado() ? true : inject(Router).createUrlTree(['/admin/login']);
};

/** Já entrou no painel: o login do painel leva direto para dentro. */
export const plataformaGuestGuard: CanActivateFn = () => {
  const plataforma = inject(PlataformaService);
  return plataforma.logado() ? inject(Router).createUrlTree(['/admin']) : true;
};
