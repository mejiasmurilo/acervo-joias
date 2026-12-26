import { useEffect, useState } from 'react';
import { api, mensagemErro } from '../api';
import { Aviso, Carregando } from '../componentes';
import { agrupar } from '../catalogo';
import { ROTULO_PENDENCIA } from '../tipos';

// Cadastros incompletos: o que falta em cada joia (o custo só o Administrador vê).
export default function Pendencias() {
  const [produtos, setProdutos] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    Promise.all([api.get('/produtos'), api.get('/produtos/sem-custo')]).then(([p, ids]) => {
      const semCusto = new Set(ids);
      setProdutos(p.map((v) => ({
        ...v, campos_pendentes: semCusto.has(v.id) ? [...v.campos_pendentes, 'custo'] : v.campos_pendentes,
      })));
    }, (e) => setErro(mensagemErro(e)));
  }, []);

  if (!produtos) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;
  const modelos = agrupar(produtos)
    .map((m) => ({ ...m, variantes: m.variantes.filter((v) => v.campos_pendentes.length) }))
    .filter((m) => m.variantes.length);

  return (
    <main className="pagina estreita">
      <h1>Pendências de cadastro</h1>
      {modelos.length === 0 ? (
        <p className="vazio">Todos os cadastros estão completos.</p>
      ) : (
        <>
          <p className="apoio">
            {modelos.length === 1 ? '1 modelo tem' : `${modelos.length} modelos têm`} informações faltando.
            Uma joia incompleta continua no catálogo, mas sem preço não pode ser vendida.
          </p>
          <ul className="pendencias">
            {modelos.map((m) => (
              <li key={m.id}>
                <a href={`#/editar/${m.id}`}>
                  <strong>{m.nome}</strong>
                  {m.variantes.map((v) => (
                    <span key={v.id} className="pendencia-linha">
                      <span className="codigo">{v.codigo}</span>
                      <span>falta {v.campos_pendentes.map((c) => ROTULO_PENDENCIA[c] ?? c).join(', ')}</span>
                    </span>
                  ))}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
