import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import './estilos.css';
import App from './App';
import { registrarErro } from './supabase';

// Falhas que nenhuma tela tratou também vão para o registro de erros.
addEventListener('error', (e) => registrarErro(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => registrarErro(e.reason));

createRoot(document.getElementById('raiz')!).render(<StrictMode><App /></StrictMode>);
