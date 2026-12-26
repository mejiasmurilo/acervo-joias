import { useEffect, useState, type FormEvent } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { ir } from '../rota';
import { Aviso, Carregando } from '../componentes';
import type { Familia } from '../tipos';

// Primeiro passo do cadastro progressivo: nome e família bastam para a joia ganhar o ID.
export default function NovaJoia() {
  const [familias, setFamilias] = useState<Familia[] | null>(null);
  const [nome, setNome] = useState('');
  const [familia, setFamilia] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    supabase.from('familias').select('*').eq('ativo', true).order('nome')
      .then(({ data, error }) => error ? setErro(mensagemErro(error)) : setFamilias(data as Familia[]));
  }, []);

  async function cadastrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    const { data, error } = await supabase.rpc('cadastrar_joia', { p_nome: nome.trim(), p_familia_id: Number(familia) });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    ir(`editar/${data.modelo_id}`);
  }

  if (!familias) return <main className="pagina estreita">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;

  const escolhida = familias.find((f) => String(f.id) === familia);
  return (
    <main className="pagina estreita">
      <h1>Nova joia</h1>
      {familias.length === 0 ? (
        <div className="vazio">
          <p>Para cadastrar uma joia, primeiro crie a família dela.</p>
          <button className="botao" onClick={() => ir('cadastros')}>Criar família</button>
        </div>
      ) : (
        <form className="formulario" onSubmit={cadastrar}>
          <p className="apoio">Só o nome e a família são obrigatórios agora. Medidas, preço, custo e foto podem ser preenchidos depois.</p>
          <label>Nome da joia
            <input required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
          </label>
          <label>Família
            <select required value={familia} onChange={(e) => setFamilia(e.target.value)}>
              <option value="" disabled>Escolha a família</option>
              {familias.map((f) => <option key={f.id} value={f.id}>{f.nome} ({f.prefixo})</option>)}
            </select>
          </label>
          {escolhida && (
            <p className="apoio">
              O ID será gerado automaticamente: {escolhida.prefixo}-{String(escolhida.proximo_numero).padStart(4, '0')}, se ninguém cadastrar outra {escolhida.nome.toLowerCase()} antes.
            </p>
          )}
          <Aviso>{erro}</Aviso>
          <div className="acoes">
            <button type="button" className="botao secundario" onClick={() => history.back()}>Cancelar</button>
            <button className="botao" disabled={salvando}>{salvando ? 'Cadastrando…' : 'Cadastrar e continuar'}</button>
          </div>
        </form>
      )}
    </main>
  );
}
