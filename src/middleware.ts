import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  if (!token) {
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/admin/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.href);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/((?!login).*)",
    "/api/admin/:path*",
    // BRJ OS
    "/painel/:path*",
    "/orbita/:path*",
    "/clientes/:path*",
    "/esteira/:path*",
    "/equipe/:path*",
    "/comercial/:path*",
    "/anuncios/:path*",
    "/financeiro/:path*",
    "/processos/:path*",
    "/config/:path*",
    "/roteirizacao/:path*",
    "/cs/:path*",
    "/resultados/:path*",
    "/api/os/:path*",
  ],
};
