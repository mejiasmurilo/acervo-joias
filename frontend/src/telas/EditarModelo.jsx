import { useCallback, useEffect, useState } from 'react';
import { api, mensagemErro } from '../api';
import { enviarFoto } from '../foto';
import { Aviso, Carregando, Confirmacao, Foto } from '../componentes';
import { CAMPOS_TECNICOS } from '../tipos';
import { paraNumero, paraTexto, reaisParaTexto } from '../numeros';

export default function EditarModelo({ modeloId }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [pedido, setPedido] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const [modelo, familias, categorias, materiais] = await Promise.all(
        [`/modelos/${modeloId}`, '/familias', '/categorias', '/materiais'].map(api.get));
      setDados({ ...modelo, familias, categorias, materiais });  // modelo traz { modelo, produtos, custos }
    } catch (e) {
      setErro(mensagemErro(e));
    }
  }, [modeloId]);

  useEffect(() => { carregar(); }, [carregar]);

  // Executa, mostra o resultado e recarrega do banco (a fonte oficial).
  const executar = useCallback(async (acao, sucesso) => {
    setErro(''); setAviso('');
    try {
      await acao();
      setAviso(sucesso);
      setTimeout(() => setAviso((a) => (a === sucesso ? '' : a)), 4000);
      await carregar();
    } catch (e) {
      setErro(mensagemErro(e));
    }
  }, [carregar]);

  if (!dados) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;
  const { modelo, produtos, familias } = dados;
  const familia = familias.find((f) => f.id === modelo.familia_id);

  async function adicionarVariante() {
    await executar(async () => {
      const { codigo } = await api.post(`/modelos/${modelo.id}/variantes`);
      setTimeout(() => document.getElementById(`variante-${codigo}`)?.scrollIntoView({ behavior: 'smooth' }), 100);
    }, 'Variante criada.');
  }

  return (
    <main className="pagina edicao">
      <p><a className="link" href={`#/modelo/${modelo.id}`}>Ver no catálogo</a></p>
      <h1>{modelo.nome}</h1>
      <div className="mensagens" aria-live="polite">
        <Aviso>{erro}</Aviso>
        <Aviso tipo="ok">{aviso}</Aviso>
      </div>

      <div className="edicao-grade">
        <FotoEditavel caminho={modelo.foto_path} descricao={modelo.nome} rotulo={familia.prefixo}
          enviar={(arquivo) => executar(() => enviarFoto(arquivo, `/modelos/${modelo.id}/foto`), 'Foto atualizada.')} />
        <FormModelo dados={dados} executar={executar} pedirConfirmacao={setPedido} />
      </div>

      <section aria-labelledby="titulo-variantes">
        <div className="secao-titulo">
          <h2 id="titulo-variantes">Variantes</h2>
          <button className="botao secundario" onClick={adicionarVariante}>Adicionar variante</button>
        </div>
        <p className="apoio">Cada medida ou cor diferente é uma variante, com ID, preço e estoque próprios.</p>
        {produtos.map((p) => (
          <FormVariante key={p.id} p={p} custo={dados.custos[p.id]} familia={familia}
                        executar={executar} pedirConfirmacao={setPedido} />
        ))}
      </section>
      <Confirmacao pedido={pedido} fechar={() => setPedido(null)} />
    </main>
  );
}

function FotoEditavel({ caminho, descricao, rotulo, enviar }) {
  const [enviando, setEnviando] = useState(false);
  return (
    <div className="foto-editavel">
      <Foto caminho={caminho} descricao={descricao} rotulo={rotulo} />
      <label className="botao secundario">
        {enviando ? 'Enviando…' : caminho ? 'Trocar foto' : 'Adicionar foto'}
        <input type="file" accept="image/*" className="sr" disabled={enviando} onChange={async (e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = '';
          if (!arquivo) return;
          setEnviando(true);
          await enviar(arquivo);
          setEnviando(false);
        }} />
      </label>
    </div>
  );
}

function FormModelo({ dados, executar, pedirConfirmacao }) {
  const { modelo, familias, categorias, materiais, produtos } = dados;
  const [f, setF] = useState({
    nome: modelo.nome, familia_id: String(modelo.familia_id), categoria_id: String(modelo.categoria_id ?? ''),
    material_id: String(modelo.material_id ?? ''), observacoes: modelo.observacoes ?? '',
  });
  const mudar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });

  const salvar = () => executar(() => api.patch(`/modelos/${modelo.id}`, {
      nome: f.nome.trim(), familia_id: Number(f.familia_id), categoria_id: f.categoria_id ? Number(f.categoria_id) : null,
      material_id: f.material_id ? Number(f.material_id) : null, observacoes: f.observacoes.trim() || null,
    }), 'Dados do modelo salvos.');

  function enviar(e) {
    e.preventDefault();
    if (Number(f.familia_id) === modelo.familia_id) return salvar();
    const nova = familias.find((x) => String(x.id) === f.familia_id);
    pedirConfirmacao({
      titulo: `Mudar a família para ${nova.nome}?`,
      texto: `Os IDs já emitidos (${produtos.map((p) => p.codigo).join(', ')}) são permanentes e continuam com o prefixo atual. `
        + `Novas variantes deste modelo receberão o prefixo ${nova.prefixo}. Se este cadastro foi feito na família errada e ainda não teve `
        + 'movimentação, prefira arquivá-lo e cadastrar a joia de novo.',
      botao: 'Mudar família',
      acao: salvar,
    });
  }

  const ativosOuAtual = (itens, atual) => itens.filter((i) => i.ativo || i.id === atual);
  return (
    <form className="formulario" onSubmit={enviar}>
      <label>Nome<input required maxLength={120} value={f.nome} onChange={mudar('nome')} /></label>
      <div className="linha">
        <label>Família
          <select value={f.familia_id} onChange={mudar('familia_id')}>
            {familias.filter((x) => x.ativo || x.id === modelo.familia_id).map((x) => <option key={x.id} value={x.id}>{x.nome} ({x.prefixo})</option>)}
          </select>
        </label>
        <label>Categoria
          <select value={f.categoria_id} onChange={mudar('categoria_id')}>
            <option value="">Não informada</option>
            {ativosOuAtual(categorias, modelo.categoria_id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>
        <label>Material
          <select value={f.material_id} onChange={mudar('material_id')}>
            <option value="">Não informado</option>
            {ativosOuAtual(materiais, modelo.material_id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>
      </div>
      <label>Observações<textarea rows={2} value={f.observacoes} onChange={mudar('observacoes')} /></label>
      <div className="acoes"><button className="botao">Salvar modelo</button></div>
    </form>
  );
}

function FormVariante({ p, custo, familia, executar, pedirConfirmacao }) {
  const campos = CAMPOS_TECNICOS.filter((c) => familia.campos_tecnicos.includes(c.campo) || p[c.campo] != null);
  const [f, setF] = useState(() => ({
    ...Object.fromEntries(CAMPOS_TECNICOS.map((c) => [c.campo, c.numerico ? paraTexto(p[c.campo]) : (p[c.campo]) ?? ''])),
    preco_venda: reaisParaTexto(p.preco_venda), custo: reaisParaTexto(custo), estoque_minimo: String(p.estoque_minimo),
    prazo_reposicao_dias: paraTexto(p.prazo_reposicao_dias), observacoes: p.observacoes ?? '',
  }));
  const mudar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });
  const arquivado = p.status === 'arquivado';

  const salvar = (e) => {
    e.preventDefault();
    executar(async () => {
      const tecnicos = Object.fromEntries(campos.map((c) => [c.campo,
        c.numerico ? paraNumero(f[c.campo], c.rotulo) : f[c.campo].trim() || null]));
      for (const c of campos) {
        if (c.numerico && tecnicos[c.campo] === 0) throw new Error(`${c.rotulo}: a medida precisa ser maior que zero.`);
      }
      const novoCusto = paraNumero(f.custo, 'Custo');
      await api.patch(`/produtos/${p.id}`, {
        ...tecnicos,
        preco_venda: paraNumero(f.preco_venda, 'Preço de venda'),
        estoque_minimo: paraNumero(f.estoque_minimo, 'Estoque mínimo', true) ?? 0,
        prazo_reposicao_dias: paraNumero(f.prazo_reposicao_dias, 'Prazo de reposição', true),
        observacoes: f.observacoes.trim() || null,
      });
      if (f.custo !== reaisParaTexto(custo)) {  // só se a pessoa editou: o custo médio guarda 4 casas, a tela mostra 2
        await api.patch(`/produtos/${p.id}/custo`, { custo_medio: novoCusto });
      }
    }, `${p.codigo} salva.`);
  };

  const mudarStatus = (status, sucesso) =>
    executar(() => api.patch(`/produtos/${p.id}`, { status }), sucesso);

  return (
    <form id={`variante-${p.codigo}`} className={`variante-form ${arquivado ? 'arquivada' : ''}`} onSubmit={salvar}>
      <div className="variante-topo">
        <h3 className="codigo">{p.codigo}</h3>
        <span className="apoio">Saldo: {p.saldo} {p.saldo === 1 ? 'unidade' : 'unidades'}</span>
        {p.status !== 'ativo' && <span className="etiqueta">{arquivado ? 'Arquivada' : 'Descontinuada'}</span>}
      </div>

      <fieldset disabled={arquivado}>
        <div className="campos">
          {campos.map((c) => (
            <label key={c.campo}>{c.rotulo}
              <input value={f[c.campo]} onChange={mudar(c.campo)} inputMode={c.numerico ? 'decimal' : undefined}
                     list={c.campo === 'rosca' ? 'opcoes-rosca' : undefined} />
            </label>
          ))}
          <label>Preço de venda (R$)<input inputMode="decimal" value={f.preco_venda} onChange={mudar('preco_venda')} /></label>
          <label>Custo médio (R$)
            <input inputMode="decimal" value={f.custo} onChange={mudar('custo')} aria-describedby={`custo-${p.id}`} />
          </label>
          <label>Estoque mínimo<input inputMode="numeric" value={f.estoque_minimo} onChange={mudar('estoque_minimo')} /></label>
          <label>Prazo de reposição (dias)
            <input inputMode="numeric" value={f.prazo_reposicao_dias} onChange={mudar('prazo_reposicao_dias')} placeholder="o do fornecedor" />
          </label>
        </div>
        <p className="apoio" id={`custo-${p.id}`}>O custo médio é recalculado a cada compra. Edite só para informar um custo de referência ou corrigir.</p>
        <label>Observações<textarea rows={2} value={f.observacoes} onChange={mudar('observacoes')} /></label>
      </fieldset>
      <datalist id="opcoes-rosca"><option value="Interna" /><option value="Externa" /><option value="Push-pin (sem rosca)" /></datalist>

      <div className="acoes">
        {!arquivado && <button className="botao">Salvar {p.codigo}</button>}
        {!arquivado && (
          <label className="botao secundario">
            {p.foto_path ? 'Trocar foto da variante' : 'Foto própria da variante'}
            <input type="file" accept="image/*" className="sr" onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = '';
              if (arquivo) executar(() => enviarFoto(arquivo, `/produtos/${p.id}/foto`), `Foto de ${p.codigo} atualizada.`);
            }} />
          </label>
        )}
        {p.status === 'ativo' && (
          <button type="button" className="botao secundario" onClick={() => pedirConfirmacao({
            titulo: `Descontinuar ${p.codigo}?`,
            texto: 'A joia deixa de ser reposta e sai das sugestões de compra, mas continua no catálogo enquanto houver estoque.',
            botao: 'Descontinuar', acao: () => mudarStatus('descontinuado', `${p.codigo} descontinuada.`),
          })}>Descontinuar</button>
        )}
        {p.status === 'descontinuado' && (
          <button type="button" className="botao secundario" onClick={() => mudarStatus('ativo', `${p.codigo} reativada.`)}>Reativar</button>
        )}
        {!arquivado && (
          <button type="button" className="botao secundario perigo-texto" disabled={p.saldo > 0}
                  title={p.saldo > 0 ? 'Zere o estoque antes de arquivar (ajuste, perda ou devolução)' : undefined}
                  onClick={() => pedirConfirmacao({
                    titulo: `Arquivar ${p.codigo}?`, perigo: true,
                    texto: `A joia sai do catálogo e não recebe movimentações. O ID ${p.codigo} fica reservado e nunca será reutilizado. Todo o histórico é mantido.`,
                    botao: 'Arquivar', acao: () => mudarStatus('arquivado', `${p.codigo} arquivada.`),
                  })}>Arquivar</button>
        )}
        {arquivado && (
          <button type="button" className="botao secundario" onClick={() => mudarStatus('ativo', `${p.codigo} voltou ao catálogo.`)}>
            Desarquivar
          </button>
        )}
      </div>
      {p.saldo > 0 && !arquivado && <p className="apoio">Para arquivar, o estoque precisa estar zerado.</p>}
    </form>
  );
}
