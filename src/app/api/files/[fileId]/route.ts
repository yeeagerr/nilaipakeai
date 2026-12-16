import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, unauthorizedResponse } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getPrivateObjectBuffer } from "@/lib/s3";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();

  const { fileId } = await context.params;
  const file = await prisma.submissionFile.findFirst({
    where: {
      id: fileId,
      submission: { assessment: { ownerId: user.id } },
    },
  });

  if (!file) {
    return NextResponse.json(
      { error: "Berkas tidak ditemukan." },
      { status: 404 }
    );
  }

  if (file.purgedAt) {
    return NextResponse.json(
      { error: "Berkas telah dihapus otomatis sesuai kebijakan retensi data." },
      { status: 410 }
    );
  }

  const key = file.processedKey || file.storageKey;
  const contentType = file.processedKey ? "image/jpeg" : file.mime;

  try {
    const buffer = await getPrivateObjectBuffer(key);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat berkas dari penyimpanan." },
      { status: 500 }
    );
  }
}
