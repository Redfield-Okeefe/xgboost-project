export default {
  async fetch(request, env) {
    try {
      return await env.SALESTRA.fetch(request);
    } catch {
      return new Response("Salestra sementara tidak tersedia.", {status: 502, headers: {"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
    }
  }
};
