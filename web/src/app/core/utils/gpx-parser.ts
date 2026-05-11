export interface ParsedGpxPoints {
  points: Array<[number, number, number | undefined]>;
  hasTrackPoints: boolean;
}

function parseAttributes(fragment: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_:][\w:.-]*)\s*=\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;

  while ((match = attrRegex.exec(fragment)) !== null) {
    attrs[match[1]] = match[2];
  }

  return attrs;
}

export function parseGpxTrackPoints(xml: string): ParsedGpxPoints {
  const points: Array<[number, number, number | undefined]> = [];

  // Match any <trkpt ...> tag, with or without namespace prefixes.
  const trackPointRegex = /<\s*([\w-]+:)?trkpt\b([^>]*)>([\s\S]*?)<\s*\/\s*([\w-]+:)?trkpt\s*>/gi;
  let match: RegExpExecArray | null;

  while ((match = trackPointRegex.exec(xml)) !== null) {
    const attrs = parseAttributes(match[2] ?? '');
    const lat = Number.parseFloat(attrs['lat'] ?? '');
    const lon = Number.parseFloat(attrs['lon'] ?? '');

    if (
      Number.isFinite(lat) && Number.isFinite(lon) &&
      lat >= -90 && lat <= 90 &&
      lon >= -180 && lon <= 180
    ) {
      // Extract elevation from <ele> tag within the trkpt
      const eleMatch = /<\s*([\w-]+:)?ele\s*>([\s\S]*?)<\s*\/\s*([\w-]+:)?ele\s*>/i.exec(match[3] ?? '');
      const elevation = eleMatch ? Number.parseFloat(eleMatch[2].trim()) : undefined;
      const ele = Number.isFinite(elevation) ? elevation : undefined;

      points.push([lat, lon, ele]);
    }
  }

  return {
    points,
    hasTrackPoints: /<\s*([\w-]+:)?trkpt\b/i.test(xml),
  };
}
