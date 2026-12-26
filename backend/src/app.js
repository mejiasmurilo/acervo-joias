import express from 'express';
import { conectar, ErroHttp } from './supabase.js';
import { rotasPublicas, rotasDoUsuario } from './rotas/sessao.js';
import joias from './rotas/joias.js';
import estoque from './rotas/estoque.js';
import cadastros from './rotas/cadastros.js';
import equipe from './rotas/equipe.js';

// permitirLogin(req, email) devolve false quando a pessoa já tentou vezes demais.
export function criarApp({ url, chave, permitirLogin }) {
  const app = express();
  app.disable('x-powered-by');

  const api = express.Router();
  api.use((req, res, seguir) => { res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); seguir(); });
  api.use(express.json({ limit: '100kb' }));
  api.use((req, res, seguir) => {
    if (!url || !chave) throw new ErroHttp(503, 'sem_configuracao', 'Falta configurar SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (veja docs/IMPLANTACAO.md).');
    seguir();
  });

  // Endereço fixo das fotos (o bucket é público): o front não precisa conhecer o Supabase.
  api.get('/fotos/*caminho', (req, res) => {
    const caminho = req.params.caminho.map(encodeURIComponent).join('/');
    res.set('Cache-Control', 'public, max-age=86400').redirect(`${url}/storage/v1/object/public/fotos/${caminho}`);
  });
  api.use(rotasPublicas({ url, chave, permitirLogin }));

  // Daqui para baixo, tudo roda no Supabase com o token de quem pediu: valem o RLS, os perfis e a autoria do banco.
  api.use((req, res, seguir) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new ErroHttp(401, 'sem_sessao', 'Entre no sistema para continuar.');
    req.token = token;
    req.banco = conectar({ url, chave }, token);
    seguir();
  });
  api.use(rotasDoUsuario({ url, chave }), joias, estoque, cadastros({ url, chave }), equipe);
  api.use((req) => { throw new ErroHttp(404, 'rota_inexistente', `Rota inexistente: ${req.method} ${req.path}`); });

  app.use('/api', api);

  app.use((erro, req, res, seguir) => {
    if (res.headersSent) return seguir(erro);
    const status = erro.status ?? 500;
    if (status >= 500) console.error(req.method, req.path, erro);
    // Erros nossos e do banco têm mensagem para a tela; o resto não revela detalhes internos.
    const mensagem = erro instanceof ErroHttp ? erro.message
      : status === 413 ? 'O arquivo é grande demais.'
      : status < 500 ? 'Pedido inválido.' : 'Algo deu errado no servidor. Tente de novo.';
    res.status(status).json({ code: erro instanceof ErroHttp ? erro.code : `http_${status}`, message: mensagem });
  });
  return app;
}
