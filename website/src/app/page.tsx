import { headers } from "next/headers";
import { PlatformProvider } from "@/components/PlatformProvider";
import { LandingPage } from "@/components/LandingPage";
import { detectPlatform } from "@/lib/platform";
import { getLatestRelease } from "@/lib/releases";
import { resolvePlatformScreenshots } from "@/lib/screenshots";

interface HomePageProps {
  searchParams: Promise<{ os?: string | string[] }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [reqHeaders, params, release] = await Promise.all([
    headers(),
    searchParams,
    getLatestRelease(),
  ]);

  const queryOs = Array.isArray(params.os) ? params.os[0] : params.os;

  const initialResolution = detectPlatform({
    userAgent: reqHeaders.get("user-agent"),
    secChUaPlatform: reqHeaders.get("sec-ch-ua-platform"),
    secChUaMobile: reqHeaders.get("sec-ch-ua-mobile"),
    queryOverride: queryOs,
  });

  const screenshots = resolvePlatformScreenshots();

  return (
    <PlatformProvider initialResolution={initialResolution}>
      <LandingPage release={release} screenshots={screenshots} />
    </PlatformProvider>
  );
}
