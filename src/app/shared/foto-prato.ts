import { MENU_PHOTO_MAX_BYTES, MENU_PHOTO_MIME_TYPES } from 'mintly-lib';

/** Valor do `accept` do `<input type="file">` da foto do prato. */
export const FOTO_PRATO_ACCEPT = MENU_PHOTO_MIME_TYPES.join(',');

/** Lado maior da foto depois de comprimir: cabe no cardápio e no tablet da mesa sem pesar. */
export const FOTO_PRATO_LADO = 800;

/** Bytes de um data URL base64 (sem o prefixo). */
export function bytesDoDataUrl(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** Medida final mantendo a proporção, com o lado maior em no máximo `lado`. */
export function medidaReduzida(
  w: number,
  h: number,
  lado = FOTO_PRATO_LADO,
): { w: number; h: number } {
  const maior = Math.max(w, h);
  if (maior <= lado) return { w, h };
  const k = lado / maior;
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/**
 * Lê a foto escolhida, reduz para no máximo 800 px no lado maior e comprime em JPEG até caber em 512 KB
 * (o limite da API). Rejeita com um `Error` de mensagem pronta para mostrar.
 */
export async function comprimirFotoPrato(file: File): Promise<string> {
  if (!(MENU_PHOTO_MIME_TYPES as readonly string[]).includes(file.type)) {
    throw new Error('Formato não aceito. Use JPG, PNG ou WebP.');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Não foi possível ler a imagem. Tente outro arquivo.');
  }
  const { w, h } = medidaReduzida(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Seu navegador não conseguiu preparar a foto. Tente outro navegador.');
  // Fundo branco: PNG com transparência viraria preto no JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (bytesDoDataUrl(url) <= MENU_PHOTO_MAX_BYTES) return url;
  }
  throw new Error('A foto ficou grande demais mesmo comprimida. Tente uma imagem mais simples.');
}
