import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireAuth } from "@/core/auth/guards";
import { createSoundscapeSchema } from "@/core/validations/schemas";

// GET: List soundscapes (global + household-specific)
export async function GET() {
  try {
    const { user } = await requireAuth();

    const soundscapes = await db.soundscape.findMany({
      where: {
        OR: [
          { householdId: null },
          { householdId: user.householdId },
        ],
      },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({
      success: true,
      soundscapes,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }
    console.error("List soundscapes error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}

// POST: Create a household soundscape (visible sur les pages de scan)
export async function POST(request: NextRequest) {
  try {
    const { user } = await requireAuth();

    const body = await request.json();
    const parsed = createSoundscapeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation échouée",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { title, category, sourceType, url } = parsed.data;

    // URL : http(s) absolu OU chemin local commençant par /
    const isUrlValid = /^https?:\/\/.+/i.test(url) || /^\/.+/.test(url);
    if (!isUrlValid) {
      return NextResponse.json(
        {
          success: false,
          error:
            "URL invalide — utilisez une URL https:// ou un fichier local (/audio/...)",
        },
        { status: 400 }
      );
    }

    // Limite raisonnable par foyer
    const count = await db.soundscape.count({
      where: { householdId: user.householdId },
    });
    if (count >= 24) {
      return NextResponse.json(
        { success: false, error: "Limite de 24 ambiances atteinte — supprimez-en d'abord." },
        { status: 400 }
      );
    }

    const soundscape = await db.soundscape.create({
      data: {
        householdId: user.householdId,
        title: title.trim(),
        category,
        sourceType,
        url: url.trim(),
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, soundscape }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }
    console.error("Create soundscape error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}

// PATCH: Update an owned soundscape (titre, catégorie, URL, actif)
export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireAuth();

    const body = await request.json();
    const { id, ...updates } = body as {
      id?: string;
      title?: string;
      category?: string;
      url?: string;
      isActive?: boolean;
    };

    if (!id) {
      return NextResponse.json(
        { success: false, error: "id requis" },
        { status: 400 }
      );
    }

    // Seulement les ambiances du foyer (les globales sont en lecture seule)
    const existing = await db.soundscape.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Ambiance introuvable" },
        { status: 404 }
      );
    }
    if (existing.householdId !== user.householdId) {
      return NextResponse.json(
        { success: false, error: "Cette ambiance fait partie de la bibliothèque globale" },
        { status: 403 }
      );
    }

    const data: Record<string, unknown> = {};
    if (typeof updates.title === "string" && updates.title.trim())
      data.title = updates.title.trim().slice(0, 100);
    if (typeof updates.category === "string") data.category = updates.category;
    if (typeof updates.url === "string" && updates.url.trim()) {
      const u = updates.url.trim();
      if (!/^https?:\/\/.+/i.test(u) && !/^\/.+/.test(u)) {
        return NextResponse.json(
          { success: false, error: "URL invalide" },
          { status: 400 }
        );
      }
      data.url = u;
    }
    if (typeof updates.isActive === "boolean") data.isActive = updates.isActive;

    const soundscape = await db.soundscape.update({ where: { id }, data });

    return NextResponse.json({ success: true, soundscape });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }
    console.error("Update soundscape error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}

// DELETE: Remove an owned soundscape
export async function DELETE(request: NextRequest) {
  try {
    const { user } = await requireAuth();

    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "id requis" },
        { status: 400 }
      );
    }

    const existing = await db.soundscape.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Ambiance introuvable" },
        { status: 404 }
      );
    }
    if (existing.householdId !== user.householdId) {
      return NextResponse.json(
        { success: false, error: "Cette ambiance fait partie de la bibliothèque globale" },
        { status: 403 }
      );
    }

    await db.soundscape.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }
    console.error("Delete soundscape error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
