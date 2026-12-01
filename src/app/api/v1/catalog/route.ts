import { getStaticCatalog } from "@/server/riot/static-catalog";
import { jsonResponse } from "@/server/http/json-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Catálogo do Data Dragon (campeões, itens, runas e feitiços) em português.
export async function GET(): Promise<Response> {
  try {
    const catalog = await getStaticCatalog();
    return Response.json(
      { data: catalog },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (error) {
    console.error("Failed to load the Data Dragon catalog.", error);
    return jsonResponse(
      { error: "Game catalog is temporarily unavailable." },
      503,
    );
  }
}
