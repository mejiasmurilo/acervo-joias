import { useEffect, useState } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { Aviso, Carregando } from '../componentes';
import { agrupar } from '../catalogo';
import { ROTULO_PENDENCIA, type Produto } from '../tipos';

// Cadastros incompletos: o que falta em cada joia (o custo só o Administrador vê).
export default function Pendencias() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('v_produtos').select('*'),
      supabase.from('produto_custos').select('produto_id').is('custo_medio', null),
    ]).then(([p, c]) => {
      if (p.error || c.error) return setErro(mensagemErro(p.error ?? c.error));
      const semCusto = new Set((c.data ?? []).map((x) => x.produto_id));
      setProdutos((p.data as Produto[]).map((v) => ({
        ...v, campos_pendentes: semCusto.has(v.id) ? [...v.campos_pendentes, 'custo'] : v.campos_pendentes,
      })));
    });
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
