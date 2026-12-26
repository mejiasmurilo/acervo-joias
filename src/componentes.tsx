import { useEffect, useRef, useState, type ReactNode } from 'react';
import { urlFoto } from './supabase';

// Foto sem distorção (object-fit: contain sobre fundo branco) ou a ilustração padrão enquanto não há foto.
export function Foto({ caminho, descricao, rotulo }: { caminho: string | null; descricao: string; rotulo: string }) {
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [caminho]);
  if (caminho && !falhou) {
    return <img className="foto" src={urlFoto(caminho)} alt={descricao} loading="lazy" onError={() => setFalhou(true)} />;
  }
  return (
    <div className="foto foto-vazia" role="img" aria-label={`${descricao}: sem foto`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="56" r="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="160 28.5"
                transform="rotate(118 60 56)" />
        <circle cx="60" cy="88" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span>{rotulo}</span>
    </div>
  );
}

export interface PedidoConfirmacao {
  titulo: string;
  texto: string;
  botao: string;
  perigo?: boolean;
  acao: () => Promise<void> | void;
}

// Caixa de confirmação para ações administrativas importantes.
export function Confirmacao({ pedido, fechar }: { pedido: PedidoConfirmacao | null; fechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (pedido && !ref.current?.open) ref.current?.showModal();
    if (!pedido) ref.current?.close();
  }, [pedido]);
  return (
    <dialog ref={ref} className="confirmacao" onClose={fechar}>
      {pedido && (
        <form method="dialog" onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          try { await pedido.acao(); } finally { setOcupado(false); fechar(); }
        }}>
          <h2>{pedido.titulo}</h2>
          <p>{pedido.texto}</p>
          <div className="acoes">
            <button type="button" className="botao secundario" onClick={fechar}>Cancelar</button>
            <button className={`botao ${pedido.perigo ? 'perigo' : ''}`} disabled={ocupado} autoFocus>
              {ocupado ? 'Aguarde…' : pedido.botao}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

export function Aviso({ tipo = 'erro', children }: { tipo?: 'erro' | 'ok'; children: ReactNode }) {
  if (!children) return null;
  return <p className={`aviso aviso-${tipo}`} role={tipo === 'erro' ? 'alert' : 'status'}>{children}</p>;
}

export const Carregando = () => <p className="carregando" role="status">Carregando…</p>;
