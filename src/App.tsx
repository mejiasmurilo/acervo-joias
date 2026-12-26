import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configurado, mensagemErro, pedeSenhaNova, supabase } from './supabase';
import { ir, useRota } from './rota';
import { Aviso } from './componentes';
import type { Perfil } from './tipos';
import Catalogo from './telas/Catalogo';
import NovaJoia from './telas/NovaJoia';
import EditarModelo from './telas/EditarModelo';
import Pendencias from './telas/Pendencias';
import Cadastros from './telas/Cadastros';
import Movimentacoes from './telas/Movimentacoes';
import { Rotatividade, SugestaoCompras } from './telas/Analise';
import Equipe from './telas/Equipe';

export const NOME_DO_SISTEMA = 'Acervo';

export default function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [erroPerfil, setErroPerfil] = useState('');
  const [senhaNova, setSenhaNova] = useState(pedeSenhaNova);
  const usuarioId = sessao?.user.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSessao(s);
      if (evento === 'PASSWORD_RECOVERY') setSenhaNova(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!usuarioId) { setPerfil(undefined); return; }
    setErroPerfil('');
    supabase.from('perfis').select('user_id, nome, papel, ativo').eq('user_id', usuarioId).maybeSingle()
      .then(({ data, error }) => {
        if (error) setErroPerfil(mensagemErro(error));
        else setPerfil(data?.ativo ? (data as Perfil) : null);
      });
  }, [usuarioId]);

  if (!configurado) {
    return <main className="tela-central"><Aviso>Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example).</Aviso></main>;
  }
  if (sessao === undefined) return null;
  if (!sessao) return <Login />;
  if (senhaNova) return <DefinirSenha concluir={() => setSenhaNova(false)} />;
  if (erroPerfil) {
    return (
      <main className="tela-central">
        <Aviso>{erroPerfil}</Aviso>
        <button className="botao" onClick={() => location.reload()}>Tentar de novo</button>
      </main>
    );
  }
  if (perfil === undefined) return null;
  if (perfil === null) {
    return (
      <main className="tela-central">
        <h1 className="marca">{NOME_DO_SISTEMA}</h1>
        <p>Seu usuário ainda não tem acesso ao sistema. Peça ao administrador para liberar o seu perfil.</p>
        <button className="botao secundario" onClick={() => supabase.auth.signOut()}>Sair</button>
      </main>
    );
  }
  return <Moldura perfil={perfil} />;
}

function Moldura({ perfil }: { perfil: Perfil }) {
  const rota = useRota();
  const admin = perfil.papel === 'administrador';
  const gestao = admin || perfil.papel === 'gerencia';
  const pagina = rota[0] ?? '';
  const abas = [
    { caminho: '', rotulo: 'Catálogo', ativa: pagina === '' || pagina === 'modelo' },
    { caminho: 'movimentacoes', rotulo: 'Movimentações', ativa: pagina === 'movimentacoes' },
    ...(gestao ? [
      { caminho: 'rotatividade', rotulo: 'Rotatividade', ativa: pagina === 'rotatividade' },
      { caminho: 'compras', rotulo: 'Sugestão de compras', ativa: pagina === 'compras' },
    ] : []),
    ...(admin ? [
      { caminho: 'pendencias', rotulo: 'Pendências', ativa: pagina === 'pendencias' },
      { caminho: 'cadastros', rotulo: 'Famílias e listas', ativa: pagina === 'cadastros' },
      { caminho: 'equipe', rotulo: 'Equipe', ativa: pagina === 'equipe' },
    ] : []),
  ];

  let conteudo;
  if (admin && pagina === 'nova') conteudo = <NovaJoia />;
  else if (admin && pagina === 'editar' && rota[1]) conteudo = <EditarModelo modeloId={rota[1]} />;
  else if (admin && pagina === 'pendencias') conteudo = <Pendencias />;
  else if (admin && pagina === 'cadastros') conteudo = <Cadastros />;
  else if (admin && pagina === 'equipe') conteudo = <Equipe perfil={perfil} />;
  else if (gestao && pagina === 'rotatividade') conteudo = <Rotatividade perfil={perfil} />;
  else if (gestao && pagina === 'compras') conteudo = <SugestaoCompras />;
  else if (pagina === 'movimentacoes') {
    const codigo = rota[1] ? decodeURIComponent(rota[1]) : '';
    conteudo = <Movimentacoes key={codigo} perfil={perfil} codigoInicial={codigo} />;
  }
  else conteudo = <Catalogo perfil={perfil} modeloAberto={pagina === 'modelo' ? rota[1] : undefined} />;

  return (
    <>
      {import.meta.env.DEV && <div className="faixa-dev">Ambiente de desenvolvimento local: todos os dados são fictícios</div>}
      <header className="topo">
        <a className="marca" href="#/">{NOME_DO_SISTEMA}</a>
        <nav aria-label="Seções">
          {abas.map((a) => (
            <a key={a.caminho} href={`#/${a.caminho}`} aria-current={a.ativa ? 'page' : undefined}>{a.rotulo}</a>
          ))}
        </nav>
        <div className="usuario">
          {admin && <button className="botao" onClick={() => ir('nova')}>Nova joia</button>}
          <span title={perfil.papel}>{perfil.nome}</span>
          <button className="link" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </header>
      {conteudo}
    </>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function pedirLink(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEntrando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname });
    setEntrando(false);
    if (error) setErro(/rate limit|security purposes/i.test(error.message)
      ? 'Muitos pedidos seguidos. Espere um minuto e tente de novo.'
      : 'Não foi possível enviar o link. Verifique a conexão e tente de novo.');
    else setEnviado(true);
  }

  if (esqueci) {
    return (
      <main className="tela-central">
        <form className="login" onSubmit={pedirLink}>
          <h1 className="marca">{NOME_DO_SISTEMA}</h1>
          {enviado ? (
            <p role="status">Se o e-mail {email.trim()} tiver acesso ao sistema, chega nele em alguns minutos um link para criar uma senha nova. Confira também a caixa de spam.</p>
          ) : (
            <>
              <p className="apoio">Informe o seu e-mail. Você vai receber um link para criar uma senha nova.</p>
              <label>E-mail
                <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <Aviso>{erro}</Aviso>
              <button className="botao" disabled={entrando}>{entrando ? 'Enviando…' : 'Enviar link'}</button>
            </>
          )}
          <button type="button" className="link" onClick={() => { setEsqueci(false); setEnviado(false); setErro(''); }}>Voltar para o login</button>
        </form>
      </main>
    );
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEntrando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEntrando(false);
    if (error) {
      setErro(/invalid login credentials/i.test(error.message) ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar. Verifique a conexão e tente de novo.');
    }
  }

  return (
    <main className="tela-central">
      <form className="login" onSubmit={entrar}>
        <h1 className="marca">{NOME_DO_SISTEMA}</h1>
        <p className="apoio">Catálogo e estoque de joias</p>
        <label>E-mail
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>Senha
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <Aviso>{erro}</Aviso>
        <button className="botao" disabled={entrando}>{entrando ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setEsqueci(true); setErro(''); }}>Esqueci minha senha</button>
      </form>
    </main>
  );
}

// Primeiro acesso (link de convite) ou recuperação: a pessoa já entrou pelo link e só falta criar a senha.
function DefinirSenha({ concluir }: { concluir: () => void }) {
  const [senha, setSenha] = useState('');
  const [repetir, setRepetir] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setErro('Use pelo menos 8 caracteres.');
    if (senha !== repetir) return setErro('As duas senhas não são iguais.');
    setErro('');
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setSalvando(false);
    if (error) setErro(/different from the old/i.test(error.message) ? 'A senha nova precisa ser diferente da anterior.'
      : /weak|characters/i.test(error.message) ? 'Senha fraca demais. Use letras e números, com pelo menos 8 caracteres.'
      : 'Não foi possível salvar a senha. Verifique a conexão e tente de novo.');
    else concluir();
  }

  return (
    <main className="tela-central">
      <form className="login" onSubmit={salvar}>
        <h1 className="marca">{NOME_DO_SISTEMA}</h1>
        <p className="apoio">Crie a sua senha. Ela é só sua: não a compartilhe com outros profissionais.</p>
        <label>Senha nova
          <input type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <label>Repita a senha
          <input type="password" autoComplete="new-password" required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </label>
        <Aviso>{erro}</Aviso>
        <button className="botao" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar senha e entrar'}</button>
      </form>
    </main>
  );
}
