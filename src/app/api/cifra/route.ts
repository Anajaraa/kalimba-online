import { generateText, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import { NextResponse } from "next/server";
import { describeTuningForPrompt, type TineCount } from "@/lib/kalimba-theory";

export const maxDuration = 90;

const VALID_TINE_COUNTS = [8, 17, 21] as const;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const songName = typeof body?.songName === "string" ? body.songName.trim() : "";
  const tineCount = VALID_TINE_COUNTS.includes(body?.tineCount)
    ? (body.tineCount as TineCount)
    : 17;

  if (!songName) {
    return NextResponse.json({ error: "Informe o nome de uma música." }, { status: 400 });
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
          position: z
            .number()
            .int()
            .min(1)
            .max(tineCount)
            .describe("Número da palheta a tocar, de 1 a " + tineCount),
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
        "Sequência completa da melodia, nota a nota: pelo menos um verso inteiro E o refrão inteiro (repita o refrão se ele aparece mais de uma vez na música)",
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
      reasoning: "low",
      output: Output.object({ schema }),
      system: `Você transcreve melodias conhecidas para uma kalimba virtual de ${tineCount} palhetas afinada em Dó maior.
Cada palheta tem uma posição fixa de 1 a ${tineCount} (esquerda para a direita) com esta afinação: ${describeTuningForPrompt(
        tineCount,
      )}.
Use APENAS essas posições (1 a ${tineCount}) para representar as notas. Transcreva de memória a melodia principal (vocal/tema) da música pedida, de forma simplificada (sem acordes, só a linha melódica), adaptando para caber na escala de Dó maior disponível (transponha mentalmente se a música original for em outro tom).

IMPORTANTE sobre o tamanho: não gere só os primeiros compassos. Inclua pelo menos uma estrofe (verso) completa E o refrão (chorus) inteiro da música — se a música tem refrão repetido mais de uma vez na estrutura típica (ex: verso-refrão-verso-refrão), inclua essa repetição também. O resultado deve soar como um trecho reconhecível e completo da música, não um fragmento de 5 segundos.

Seja honesto: isso é uma aproximação de memória, não uma transcrição oficial. Sempre preencha o campo "aviso" explicando isso em 1 frase curta e simpática.`,
      prompt: `Música: "${songName}". Gere a cifra para esta kalimba.`,
    });

    return NextResponse.json({
      ...object,
      artist: object.artist ?? undefined,
      tineCount,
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
