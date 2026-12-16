import { NextRequest, NextResponse } from "next/server";
import {
  forbiddenResponse,
  getAuthenticatedUser,
  isUserAdmin,
  unauthorizedResponse,
} from "@/lib/auth-helpers";
import {
  callAiChatCompletion,
  resolveAiRouteConfig,
  type AiRouteConfig,
} from "@/lib/ai";

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (!isUserAdmin(user)) return forbiddenResponse();

  const body = (await req.json().catch(() => ({}))) as {
    route?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  };

  const route = body.route || "default";

  try {
    let overrideConfig: AiRouteConfig | undefined;

    if (body.baseUrl && body.model) {
      let apiKey = body.apiKey?.trim() || "";
      if (!apiKey) {
        const saved = await resolveAiRouteConfig(route).catch(() => null);
        apiKey = saved?.apiKey ?? "";
      }
      if (!apiKey) {
        return NextResponse.json(
          { error: "API Key belum diisi untuk pengujian." },
          { status: 400 }
        );
      }
      overrideConfig = {
        route,
        baseUrl: body.baseUrl.replace(/\/+$/, ""),
        apiKey,
        model: body.model.trim(),
        inputPriceIdrPer1M: 0,
        cachedPriceIdrPer1M: 0,
        outputPriceIdrPer1M: 0,
      };
    }

    const res = await callAiChatCompletion({
      route,
      overrideConfig,
      messages: [
        { role: "system", content: "Jawab singkat dalam 3 kata." },
        { role: "user", content: "Tes koneksi KoreksiAI." },
      ],
      temperature: 0,
      maxTokens: 32,
      retries: 0,
      timeoutMs: 15_000,
    });

    return NextResponse.json({
      ok: true,
      model: res.model,
      latencyMs: res.latencyMs,
      reply: res.content,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal terhubung ke provider AI.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
