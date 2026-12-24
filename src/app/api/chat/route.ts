import { toBaseMessages, toUIMessageStream } from "@ai-sdk/langchain";
import { createUIMessageStreamResponse, type UIMessage } from "ai";
import { cookies } from "next/headers";
import { accessRequired, verifyToken } from "@/core/access";
import { buildGraph } from "@/core/graph";
import { checkRateLimit } from "@/core/ratelimit";
import { pack } from "@/packs";

export const maxDuration = 30;

const MAX_CHARS = 1000;
const MAX_HISTORY = 10;
const MAX_HISTORY_CHARS = 12000;

const graph = buildGraph(pack);

function textOf(message: UIMessage): string {
  return message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
}

function fail(message: string, status: number, code?: string) {
  return Response.json({ error: message, code }, { status });
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anonymous";

    const owner = verifyToken((await cookies()).get("access_key")?.value);
    if (accessRequired() && !owner) {
      return fail("Access code required.", 401, "ACCESS_REQUIRED");
    }

    if (!(await checkRateLimit(owner ?? ip))) {
      return fail("Too many requests. Please wait a minute.", 429);
    }

    const { messages }: { messages: UIMessage[] } = await req.json();
    if (!Array.isArray(messages)) return fail("Empty message.", 400);

    const history = messages.slice(-MAX_HISTORY);
    const last = history.at(-1);
    const text = last ? textOf(last) : "";

    if (!text.trim()) return fail("Empty message.", 400);
    if (text.length > MAX_CHARS) {
      return fail(`Message is too long (maximum ${MAX_CHARS} characters).`, 400);
    }

    // Bound the total size of the history that is sent to the model.
    const historyChars = history.reduce((sum, m) => sum + textOf(m).length, 0);
    if (historyChars > MAX_HISTORY_CHARS) {
      return fail("This conversation is too long. Please start a new chat.", 400);
    }

    const langchainMessages = await toBaseMessages(history);
    const stream = await graph.stream(
        { messages: langchainMessages },
        { streamMode: ["values", "messages"], recursionLimit: 12 }
    );

    return createUIMessageStreamResponse({ stream: toUIMessageStream(stream) });
  } catch (err) {
    console.error("chat error", err);
    const status = (err as { status?: number })?.status;
    if (status === 429) {
      return fail("The free model's daily limit has been reached. Please try again later.", 429);
    }
    return fail("Failed to get a response. Please try again later.", 500);
  }
}