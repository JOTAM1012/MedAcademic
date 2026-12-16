// Telas carregadas sob demanda: se o arquivo não vier (o site foi atualizado e a aba aberta
// ainda pede o arquivo antigo, ou caiu a internet), recarrega a página UMA vez para pegar a
// versão nova. Se falhar de novo logo em seguida, deixa o erro aparecer (tela de erro do app).
const RELOAD_KEY = 'medacademic_chunk_reload_at';

export function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  return load().catch((err) => {
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    } catch {
      /* sem armazenamento */
    }
    if (navigator.onLine && Date.now() - last > 30_000) {
      try {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {
        /* sem armazenamento */
      }
      window.location.reload();
      return new Promise<T>(() => undefined);
    }
    throw err;
  });
}
