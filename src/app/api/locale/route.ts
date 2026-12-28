import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type SupportedLocale = "en" | "id" | "es" | "ja" | "de";

const COUNTRY_TO_LOCALE: Record<string, SupportedLocale> = {
  ID: "id",
  MY: "id",
  JP: "ja",
  DE: "de",
  AT: "de",
  CH: "de",
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  PE: "es",
};

export async function GET(req: NextRequest) {
  const country = (req.headers.get("x-vercel-ip-country") || "").toUpperCase();
  const accept = (req.headers.get("accept-language") || "").toLowerCase();

  let locale: SupportedLocale = "en";
  let source: "ip" | "header" | "default" = "default";

  if (country && COUNTRY_TO_LOCALE[country]) {
    locale = COUNTRY_TO_LOCALE[country];
    source = "ip";
  } else if (accept) {
    if (accept.startsWith("id")) {
      locale = "id";
      source = "header";
    } else if (accept.startsWith("es")) {
      locale = "es";
      source = "header";
    } else if (accept.startsWith("ja")) {
      locale = "ja";
      source = "header";
    } else if (accept.startsWith("de")) {
      locale = "de";
      source = "header";
    }
  }

  return NextResponse.json({
    locale,
    country: country || "UNKNOWN",
    source,
  });
}
