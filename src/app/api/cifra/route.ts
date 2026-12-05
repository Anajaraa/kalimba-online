import { generateText, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import { NextResponse } from "next/server";
import { degreesToPositions, type TineCount } from "@/lib/kalimba-theory";
import { findItunesPreview } from "@/lib/itunes-preview";

export const maxDuration = 300;

const VALID_TINE_COUNTS = [8, 17, 21] as const;

const SPOTIFY_URL_RE = /open\.spotify\.com\/(?:intl-\w+\/)?track\//i;
const YOUTUBE_URL_RE = /(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)/i;

function isUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/[([][^\])]*(official|lyric|audio|video|hd|hq|4k|visualizer)[^\])]*[)\]]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Resolve um link do Spotify ou YouTube pro nome da música/artista via oEmbed (sem precisar de API key). */
async function resolveUrlToQuery(url: string): Promise<string | null> {
  try {
    if (SPOTIFY_URL_RE.test(url)) {
      const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
      if (!res.ok) return null;
      const data = await res.json();
      const title = cleanTitle(String(data.title ?? ""));
      return title || null;
    }
    if (YOUTUBE_URL_RE.test(url)) {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      );
      if (!res.ok) return null;
      const data = await res.json();
      const title = cleanTitle(String(data.title ?? ""));
      const author = typeof data.author_name === "string" ? data.author_name : undefined;
      if (!title) return null;
      return author ? `${title} - ${author}` : title;
    }
  } catch {
    return null;
  }
  return null;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const input = typeof body?.songName === "string" ? body.songName.trim() : "";
  const tineCount = VALID_TINE_COUNTS.includes(body?.tineCount)
    ? (body.tineCount as TineCount)
    : 17;

  if (!input) {
    return NextResponse.json({ error: "Informe o nome de uma música." }, { status: 400 });
  }

  const forceAi = body?.forceAi === true;

  let songName = input;
  if (isUrl(input)) {
    const resolved = await resolveUrlToQuery(input);
    if (!resolved) {
      return NextResponse.json(
        {
          error:
            "Não consegui identificar a música a partir desse link. Tente colar o nome da música em vez do link.",
        },
        { status: 422 },
      );
    }
    songName = resolved;
  }

  // Antes de recorrer à "memória" da IA, tenta achar uma prévia de 30s de
  // áudio de verdade (Apple/iTunes) — se existir, a melodia vem de
  // transcrição real (no navegador do cliente), não de um palpite do modelo.
  // Só pula essa busca quando o usuário já pediu explicitamente a versão
  // aproximada por IA (forceAi), depois de ver que não achamos prévia.
  if (!forceAi) {
    const preview = await findItunesPreview(songName).catch(() => null);
    if (preview) {
      return NextResponse.json({
        source: "preview",
        title: preview.title,
        artist: preview.artist,
        previewUrl: preview.previewUrl,
        tineCount,
      });
    }

    return NextResponse.json({ source: "none", title: songName, tineCount });
  }

  const schema = z.object({
    title: z.string().describe("Título da música reconhecida (ajuste a grafia se preciso)"),
    artist: z
      .string()
      .nullable()
      .describe("Artista/compositor, ou null se não for conhecido"),
    bpm: z.number().min(50).max(200).describe("Andamento aproximado em batidas por minuto"),
    notes: z
      .array(
        z.object({
          degree: z
            .number()
            .int()
            .min(0)
            .max(tineCount + 13)
            .describe(
              "Grau da melodia ORIGINAL na escala de Dó maior, como solfejo: 0=dó, 1=ré, 2=mi, 3=fá, 4=sol, 5=lá, 6=si, 7=dó (oitava acima), 8=ré (oitava acima), e assim por diante. NÃO é a posição da palheta — é só o grau musical, convertido pelo app depois. 0 é a nota mais grave disponível, então se o registro natural da melodia ficaria mais grave, suba uma oitava inteira (some 7 em toda a frase) em vez de inventar graus negativos.",
            ),
          beats: z
            .number()
            .min(0.25)
            .max(4)
            .describe("Duração da nota em tempos (1 = semínima, 0.5 = colcheia, 2 = mínima)"),
        }),
      )
      .min(32)
      .max(220)
      .describe(
        "Sequência completa da melodia ORIGINAL, grau a grau (solfejo): pelo menos um verso inteiro E o refrão inteiro (repita o refrão se ele aparece mais de uma vez na música). Escreva o contorno real da música — notas repetidas, saltos e resoluções precisam bater com a melodia de verdade, não um desenho genérico de escala.",
      ),
    aviso: z
      .string()
      .describe(
        "Um aviso curto e honesto em português sobre o quão aproximada é essa transcrição",
      ),
  });

  try {
    const { output: object } = await generateText({
      model: "openai/gpt-5-mini",
      reasoning: "medium",
      output: Output.object({ schema }),
      system: `Você transcreve a melodia PRINCIPAL (vocal/tema) de músicas conhecidas, de memória, em solfejo (graus da escala — dó, ré, mi...), para depois virar cifra de uma kalimba de ${tineCount} palhetas.

Siga essas etapas mentais, nessa ordem, antes de escrever a resposta final:

1. Recorde a progressão de acordes típica da música (isso você costuma saber com bastante confiança, mesmo de músicas que não lembra a melodia exata nota a nota — é o mesmo conhecimento usado em cifras de violão/cifra club). Recorde também a estrutura (introdução, verso, pré-refrão, refrão) e QUAL É A FRASE/GANCHO mais marcante e reconhecível da música — quase sempre é a linha do refrão, geralmente no título ou na frase mais repetida.
2. Lembre o contorno vocal real: onde as notas se repetem, onde tem salto, onde a frase sobe e onde resolve descendo. Use os acordes do passo 1 como guia — a melodia de uma música quase sempre pousa nas notas do acorde que está tocando naquele momento, então ancore suas escolhas de grau nisso quando não tiver certeza absoluta da nota exata. Isso evita inventar um desenho genérico de escala.
3. O refrão precisa ser a parte MAIS reconhecível da cifra: dê a ele um contorno melódico distinto do verso (registro mais alto ou saltos mais marcantes, como costuma acontecer de verdade). Se o refrão se repete mais de uma vez na música, repita EXATAMENTE a mesma sequência de graus nas repetições — não varie de um refrão pro outro.
4. Só então escreva essa melodia como graus (0=dó, 1=ré, 2=mi, 3=fá, 4=sol, 5=lá, 6=si, 7=dó da oitava acima, etc.), transpondo mentalmente para Dó maior se a original for em outro tom, mas preservando fielmente os intervalos e o contorno — a tradução pra posição física da palheta é feita depois pelo aplicativo, você só precisa acertar o solfejo.

Não gere um desenho genérico de escala subindo e descendo "porque soa musical" — isso é inaceitável, cada música pedida precisa ter um contorno de graus diferente e fiel ao tema original dela.

IMPORTANTE sobre o tamanho: inclua pelo menos uma estrofe (verso) completa E o refrão inteiro, repetindo o refrão se ele aparece mais de uma vez na estrutura típica (ex: verso-refrão-verso-refrão). Mas NUNCA estique o resultado inventando continuação genérica só pra bater um tamanho mínimo — se precisar de mais notas, repita seções reais da música (ex: segundo verso parecido com o primeiro, refrão de novo), nunca invente melodia nova que a música não tem.

Seja honesto: isso é uma aproximação de memória, não uma transcrição oficial. Sempre preencha o campo "aviso" explicando isso em 1 frase curta e simpática.`,
      prompt: `Música: "${songName}". Lembre os acordes e o solfejo real dessa melodia e transcreva fielmente o contorno, com o refrão bem reconhecível — ela precisa soar como ESSA música específica, não um padrão genérico.`,
    });

    // Quando o modelo não conhece a música de verdade, em vez de admitir isso
    // ele às vezes preenche o mínimo de notas exigido repetindo o mesmo grau
    // (ou alternando só 2) — uma cifra "achatada", sem melodia nenhuma. Isso
    // é pior que um erro claro, então barramos aqui.
    const distinctDegrees = new Set(object.notes.map((n) => n.degree)).size;
    if (distinctDegrees < 3) {
      return NextResponse.json(
        {
          error:
            "Não conheço essa música o suficiente pra gerar uma cifra fiel de memória. Tente importar o áudio (botão \"Importar áudio\") ou um arquivo MIDI dela.",
        },
        { status: 422 },
      );
    }

    const positions = degreesToPositions(
      tineCount,
      object.notes.map((n) => n.degree),
    );
    const notes = object.notes.map((n, i) => ({ position: positions[i], beats: n.beats }));

    return NextResponse.json({
      title: object.title,
      artist: object.artist ?? undefined,
      bpm: object.bpm,
      aviso: object.aviso,
      notes,
      tineCount,
      source: "ai",
      accuracy: "approximate",
    });
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err)) {
      return NextResponse.json(
        { error: "Não consegui gerar uma cifra para essa música. Tente outro nome." },
        { status: 422 },
      );
    }
    console.error(err);
    return NextResponse.json(
      { error: "Erro ao gerar a cifra. Tente novamente em instantes." },
      { status: 500 },
    );
  }
}
