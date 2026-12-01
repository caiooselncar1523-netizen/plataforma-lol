/** Resposta JSON com cache público para sucesso e sem cache para erros. */
export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control":
        status >= 400
          ? "private, no-store"
          : "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
