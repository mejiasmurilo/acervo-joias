import { supabase } from './supabase';

const LADO_MAXIMO = 1600;

// Reduz a foto no próprio aparelho (sem distorcer: mantém a proporção) e converte para WebP,
// ou JPEG nos navegadores que não geram WebP. Fotos de celular chegam a 5–10 MB; saem com ~200 KB.
async function prepararFoto(arquivo: File): Promise<{ dados: ArrayBuffer; tipo: string; extensao: string }> {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG, PNG ou WebP).');
  const imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(imagem.width * escala);
  canvas.height = Math.round(imagem.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';  // fundo branco para PNG transparente
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
  imagem.close();
  for (const [tipo, extensao] of [['image/webp', 'webp'], ['image/jpeg', 'jpg']]) {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, 0.86));
    if (blob?.type === tipo) return { dados: await blob.arrayBuffer(), tipo, extensao };
  }
  throw new Error('Não foi possível processar a imagem.');
}

// Envia com nome novo a cada troca (a foto anterior fica guardada) e devolve o caminho para gravar no cadastro.
// O corpo vai como ArrayBuffer: o Supabase recebe o arquivo puro, sem formulário multipart.
export async function enviarFoto(arquivo: File, pasta: string): Promise<string> {
  const { dados, tipo, extensao } = await prepararFoto(arquivo);
  const caminho = `${pasta}/${Date.now()}.${extensao}`;
  const { error } = await supabase.storage.from('fotos').upload(caminho, dados, { contentType: tipo });
  if (error) throw error;
  return caminho;
}
