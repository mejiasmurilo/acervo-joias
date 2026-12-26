import { api } from './api';

const LADO_MAXIMO = 1600;

// Reduz a foto no próprio aparelho (sem distorcer: mantém a proporção) e converte para WebP,
// ou JPEG nos navegadores que não geram WebP. Fotos de celular chegam a 5–10 MB; saem com ~200 KB.
async function prepararFoto(arquivo) {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG ou WebP).');
  const imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(imagem.width * escala);
  canvas.height = Math.round(imagem.height * escala);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';  // fundo branco para PNG transparente
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
  imagem.close();
  for (const tipo of ['image/webp', 'image/jpeg']) {
    const blob = await new Promise((ok) => canvas.toBlob(ok, tipo, 0.86));
    if (blob?.type === tipo) return blob;
  }
  throw new Error('Não foi possível processar a imagem.');
}

// Envia para /modelos/:id/foto ou /produtos/:id/foto, que guarda o arquivo e já grava no cadastro.
export const enviarFoto = async (arquivo, caminho) => api.post(caminho, await prepararFoto(arquivo));
