import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { clientIpFrom, clientIpHeader, proxyHops } from "@/lib/client-ip";

const handler = toNextJsHandler(auth);

/** Zet het echte adres van de bezoeker in een eigen kop, zodat Better Auth per adres telt (zie client-ip.ts). */
function withClientIp(request: Request): Request {
  const headers = new Headers(request.headers);
  // Een kop met deze naam van de bezoeker zelf telt nooit.
  headers.delete(clientIpHeader);
  const ip = clientIpFrom(request.headers.get("x-forwarded-for"), proxyHops());
  if (ip) headers.set(clientIpHeader, ip);
  return new Request(request, { headers, duplex: "half" } as RequestInit);
}

export const GET = (request: Request) => handler.GET(withClientIp(request));
export const POST = (request: Request) => handler.POST(withClientIp(request));
