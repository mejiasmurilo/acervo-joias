import { useEffect, useState } from 'react';

// Navegação por #/caminho: funciona em qualquer hospedagem estática e o botão voltar do aparelho funciona.
export function useRota(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const mudar = () => setHash(location.hash);
    addEventListener('hashchange', mudar);
    return () => removeEventListener('hashchange', mudar);
  }, []);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

export const ir = (caminho = '') => { location.hash = `/${caminho}`; };
