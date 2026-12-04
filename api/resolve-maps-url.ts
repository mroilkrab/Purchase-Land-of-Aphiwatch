// SSRF-safe Google Maps short URL resolver for Vercel Serverless Functions and Express dev server

const ALLOWED_INITIAL_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.page',
  'maps.google.com',
  'maps.google.co.th',
  'www.google.com',
  'google.com',
  'www.google.co.th',
  'google.co.th',
]);

function isAllowedGoogleHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (ALLOWED_INITIAL_HOSTS.has(host)) return true;
  if (host.endsWith('.google.com') || host.endsWith('.google.co.th') || host.endsWith('.goo.gl')) {
    return true;
  }
  return false;
}

function validateGoogleMapsUrl(rawUrl: string, strictInitial: boolean): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    if (strictInitial) {
      if (!ALLOWED_INITIAL_HOSTS.has(host)) return null;
      if ((host === 'goo.gl' || host === 'www.google.com' || host === 'google.com' || host === 'www.google.co.th' || host === 'google.co.th') && !parsed.pathname.startsWith('/maps')) {
        return null;
      }
    } else if (!isAllowedGoogleHost(host)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function extractCoordsFromUrlOrHtml(text: string): { lat: number; lng: number } | null {
  if (!text) return null;
  const decoded = text.replace(/\\u0026/g, '&').replace(/\\u003d/g, '=').replace(/%2C/gi, ',');

  // 1. !3dLAT!4dLNG (exact pin coordinate in Google Maps URLs)
  const pinMatch = decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = parseFloat(pinMatch[1]);
    const lng = parseFloat(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2. !2dLNG!3dLAT or !4dLNG!3dLAT
  const reversePinMatch = decoded.match(/!(?:2|4)d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/);
  if (reversePinMatch) {
    const lng = parseFloat(reversePinMatch[1]);
    const lat = parseFloat(reversePinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3. @lat,lng in path
  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]);
    const lng = parseFloat(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4. Query parameters q / ll / center / markers / sll / destination / query
  const qpMatch = decoded.match(
    /[?&](?:q|ll|daddr|saddr|center|markers|sll|destination|origin|viewpoint|query)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i
  );
  if (qpMatch) {
    const lat = parseFloat(qpMatch[1]);
    const lng = parseFloat(qpMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 5. /search/lat,lng or /place/lat,lng in URL path
  const pathMatch = decoded.match(/\/maps\/(?:search|place)\/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  if (pathMatch) {
    const lat = parseFloat(pathMatch[1]);
    const lng = parseFloat(pathMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 6. Meta tag staticmap center=lat,lng
  const metaCenterMatch = decoded.match(/staticmap\?[^"']*center=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
  if (metaCenterMatch) {
    const lat = parseFloat(metaCenterMatch[1]);
    const lng = parseFloat(metaCenterMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export interface ResolveMapsResult {
  success: boolean;
  lat?: number;
  lng?: number;
  resolvedUrl?: string;
  error?: string;
}

export async function resolveGoogleMapsShortUrl(rawUrl: string): Promise<ResolveMapsResult> {
  const initial = validateGoogleMapsUrl(rawUrl, true);
  if (!initial) {
    return {
      success: false,
      error: 'รองรับเฉพาะลิงก์ Google Maps (maps.app.goo.gl, goo.gl/maps, maps.google.com)',
    };
  }

  // Fast check before making network calls
  const immediate = extractCoordsFromUrlOrHtml(initial.toString());
  if (immediate) {
    return {
      success: true,
      lat: immediate.lat,
      lng: immediate.lng,
      resolvedUrl: initial.toString(),
    };
  }

  let currentUrl = initial.toString();

  for (let hop = 0; hop < 6; hop++) {
    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LandPortfolioLocator/1.0)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    const location = response.headers.get('location');
    if (location && response.status >= 300 && response.status < 400) {
      const nextParsed = validateGoogleMapsUrl(new URL(location, currentUrl).toString(), false);
      if (!nextParsed) {
        return {
          success: false,
          resolvedUrl: currentUrl,
          error: 'ปลายทางลิงก์ไม่อยู่ในโดเมน Google Maps',
        };
      }
      currentUrl = nextParsed.toString();
      const fromRedirect = extractCoordsFromUrlOrHtml(currentUrl);
      if (fromRedirect) {
        return {
          success: true,
          lat: fromRedirect.lat,
          lng: fromRedirect.lng,
          resolvedUrl: currentUrl,
        };
      }
      continue;
    }

    if (response.ok) {
      const text = (await response.text()).slice(0, 120_000);
      const fromBody = extractCoordsFromUrlOrHtml(currentUrl) || extractCoordsFromUrlOrHtml(text);
      if (fromBody) {
        return {
          success: true,
          lat: fromBody.lat,
          lng: fromBody.lng,
          resolvedUrl: currentUrl,
        };
      }
    }

    break;
  }

  return {
    success: false,
    resolvedUrl: currentUrl,
    error: 'ไม่พบค่าพิกัดละติจูด/ลองจิจูดในลิงก์นี้',
  };
}

interface ServerlessReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessRes {
  status: (code: number) => ServerlessRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method && req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const rawParam = req.query?.url;
  const targetUrl = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (!targetUrl || typeof targetUrl !== 'string') {
    return res.status(400).json({ success: false, error: 'กรุณาระบุพารามิเตอร์ url' });
  }

  try {
    const result = await resolveGoogleMapsShortUrl(targetUrl);
    return res.status(200).json(result);
  } catch {
    return res.status(200).json({
      success: false,
      error: 'ไม่สามารถเชื่อมต่อเพื่อแปลงลิงก์ย่อ Google Maps ได้ในขณะนี้',
    });
  }
}
