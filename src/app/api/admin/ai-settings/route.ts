import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  forbiddenResponse,
  getAuthenticatedUser,
  isUserAdmin,
  unauthorizedResponse,
} from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { writeAuditLog } from "@/lib/audit";

const VALID_ROUTES = ["default", "ocr", "grading", "escalation", "rubric"] as const;

const UpsertRouteSchema = z.object({
  route: z.enum(VALID_ROUTES),
  providerName: z.string().min(1).max(60).default("9router"),
  baseUrl: z.string().url("Base URL harus berupa URL valid (contoh: http://localhost:20128/v1)"),
  apiKey: z.string().optional(),
  model: z.string().min(1, "Nama model wajib diisi"),
  inputPriceIdrPer1M: z.number().nonnegative().default(3000),
  cachedPriceIdrPer1M: z.number().nonnegative().default(750),
  outputPriceIdrPer1M: z.number().nonnegative().default(12000),
});

function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (!isUserAdmin(user)) return forbiddenResponse();

  const dbRows = await prisma.aiRouteSetting.findMany();
  const byRoute = new Map(dbRows.map((r) => [r.route, r]));

  const routes = VALID_ROUTES.map((route) => {
    const db = byRoute.get(route);
    if (db) {
      let masked = "••••••••";
      try {
        masked = maskKey(decryptSecret(db.encryptedApiKey));
      } catch {
        // ignore decrypt error
      }
      return {
        route,
        source: "database" as const,
        providerName: db.providerName,
        baseUrl: db.baseUrl,
        apiKeyMasked: masked,
        hasApiKey: Boolean(db.encryptedApiKey),
        model: db.model,
        inputPriceIdrPer1M: db.inputPriceIdrPer1M,
        cachedPriceIdrPer1M: db.cachedPriceIdrPer1M,
        outputPriceIdrPer1M: db.outputPriceIdrPer1M,
        updatedAt: db.updatedAt,
      };
    }

    const prefix = `AI_${route.toUpperCase()}`;
    const envUrl = process.env[`${prefix}_BASE_URL`] || (route === "default" ? process.env.AI_DEFAULT_BASE_URL : "") || "";
    const envKey = process.env[`${prefix}_API_KEY`] || (route === "default" ? process.env.AI_DEFAULT_API_KEY : "") || "";
    const envModel = process.env[`${prefix}_MODEL`] || (route === "default" ? process.env.AI_DEFAULT_MODEL : "") || "";

    return {
      route,
      source: envUrl ? ("env" as const) : ("unconfigured" as const),
      providerName: "env",
      baseUrl: envUrl,
      apiKeyMasked: maskKey(envKey),
      hasApiKey: Boolean(envKey),
      model: envModel,
      inputPriceIdrPer1M: route === "ocr" ? 8000 : route === "escalation" ? 25000 : 3000,
      cachedPriceIdrPer1M: route === "ocr" ? 2000 : route === "escalation" ? 6250 : 750,
      outputPriceIdrPer1M: route === "ocr" ? 24000 : route === "escalation" ? 100000 : 12000,
      updatedAt: null,
    };
  });

  return NextResponse.json({ routes });
}

export async function PUT(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (!isUserAdmin(user)) return forbiddenResponse();

  const body = await req.json().catch(() => null);
  const parsed = UpsertRouteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Konfigurasi AI tidak valid" },
      { status: 400 }
    );
  }

  const existing = await prisma.aiRouteSetting.findUnique({
    where: { route: parsed.data.route },
  });

  const cleanKey = parsed.data.apiKey?.trim();
  let encryptedApiKey = existing?.encryptedApiKey ?? "";
  if (cleanKey) {
    encryptedApiKey = encryptSecret(cleanKey);
  } else if (!encryptedApiKey) {
    return NextResponse.json(
      { error: "API Key wajib diisi untuk konfigurasi baru." },
      { status: 400 }
    );
  }

  const saved = await prisma.aiRouteSetting.upsert({
    where: { route: parsed.data.route },
    update: {
      providerName: parsed.data.providerName.trim(),
      baseUrl: parsed.data.baseUrl.replace(/\/+$/, ""),
      encryptedApiKey,
      model: parsed.data.model.trim(),
      inputPriceIdrPer1M: parsed.data.inputPriceIdrPer1M,
      cachedPriceIdrPer1M: parsed.data.cachedPriceIdrPer1M,
      outputPriceIdrPer1M: parsed.data.outputPriceIdrPer1M,
      updatedBy: user.id,
    },
    create: {
      route: parsed.data.route,
      providerName: parsed.data.providerName.trim(),
      baseUrl: parsed.data.baseUrl.replace(/\/+$/, ""),
      encryptedApiKey,
      model: parsed.data.model.trim(),
      inputPriceIdrPer1M: parsed.data.inputPriceIdrPer1M,
      cachedPriceIdrPer1M: parsed.data.cachedPriceIdrPer1M,
      outputPriceIdrPer1M: parsed.data.outputPriceIdrPer1M,
      updatedBy: user.id,
    },
  });

  await writeAuditLog({
    actorId: user.id,
    action: "AI_ROUTE_UPDATED",
    entity: "ai_route_setting",
    entityId: saved.route,
    meta: {
      providerName: saved.providerName,
      baseUrl: saved.baseUrl,
      model: saved.model,
    },
  });

  return NextResponse.json({
    ok: true,
    route: saved.route,
    model: saved.model,
    baseUrl: saved.baseUrl,
  });
}
