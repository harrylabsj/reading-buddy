function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const url = new URL(request.url);
    const acceptsHtml = (request.headers.get("accept") || "").toLowerCase().includes("text/html");
    const isApiOrAsset = url.pathname.startsWith("/api/") || /\.[a-z0-9]{1,8}$/i.test(url.pathname);

    if (
      response.status !== 404 ||
      !acceptsHtml ||
      isApiOrAsset ||
      !["GET", "HEAD"].includes(request.method)
    ) {
      return withSecurityHeaders(response);
    }

    const indexUrl = new URL(request.url);
    indexUrl.pathname = "/index.html";
    indexUrl.search = "";
    const headers = new Headers(request.headers);
    headers.delete("range");
    const fallback = await env.ASSETS.fetch(
      new Request(indexUrl, { method: request.method, headers }),
    );
    return withSecurityHeaders(fallback);
  },
};
