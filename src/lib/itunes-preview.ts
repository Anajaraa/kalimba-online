// Busca uma prévia de 30s de uma música na API pública de busca da
// Apple/iTunes (sem precisar de chave/autenticação). Usado pra achar áudio de
// verdade pra transcrever a melodia, em vez de depender só da "memória" da
// IA. A API de preview da Spotify foi descontinuada (preview_url não vem
// mais nas respostas), então essa é a fonte que efetivamente funciona hoje.

const SEARCH_URL = "https://itunes.apple.com/search";

export interface AudioPreview {
  title: string;
  artist?: string;
  previewUrl: string;
}

export async function findItunesPreview(query: string): Promise<AudioPreview | null> {
  const url = `${SEARCH_URL}?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  const results: unknown[] = data?.results ?? [];

  for (const item of results) {
    const track = item as {
      trackName?: string;
      artistName?: string;
      previewUrl?: string;
    };
    if (track.previewUrl) {
      return {
        title: track.trackName ?? query,
        artist: track.artistName,
        previewUrl: track.previewUrl,
      };
    }
  }
  return null;
}
