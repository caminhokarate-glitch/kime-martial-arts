// KIME Worker entry point. Keep API fail-closed until Cloudflare Access is configured.
import { onRequest as apiHandler } from "../functions/api/[[path]].js";

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === "/api" || path.startsWith("/api/")) {
      return apiHandler({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  }
};
