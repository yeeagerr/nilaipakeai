import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

const CreateTemplateSchema = z.object({
  name: z.string().min(2).max(100),
  columns: z
    .array(
      z.object({
        key: z.string().min(1),
        header: z.string().min(1),
      })
    )
    .min(1),
});

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const templates = await prisma.exportTemplate.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ templates });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = CreateTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Format template ekspor tidak valid." },
      { status: 400 }
    );
  }

  const template = await prisma.exportTemplate.create({
    data: {
      userId: user.id,
      name: parsed.data.name.trim(),
      columns: parsed.data.columns,
    },
  });

  return NextResponse.json({ template }, { status: 201 });
}
