import { streamText } from "ai";

export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const prompt = typeof body?.prompt === "string" && body.prompt.trim() ? body.prompt : "Hello!";

  const result = streamText({
    model: "openai/gpt-6-astra",
    prompt,
  });

  return result.toTextStreamResponse();
}
