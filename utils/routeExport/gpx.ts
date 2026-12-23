import type { RouteExportInput, RouteExportResult } from './types';
import { escapeXml, formatRouteExportDocumentDescription, isoNow, normalizeRouteExportDocument } from './normalize';

// GPX 1.1
export const buildGpx = (input: RouteExportInput): RouteExportResult => {
  const document = normalizeRouteExportDocument(input, isoNow);
  const { name, time, track, waypoints, sourceName, sourceUrl } = document;
  const filename = `${document.fileBaseName}.gpx`;

  const wptXml = waypoints
    .map((w) => {
      const [lng, lat] = w.coordinates;
      const wName = w.name ? `<name>${escapeXml(w.name)}</name>` : '';
      const wDesc = w.description ? `<desc>${escapeXml(w.description)}</desc>` : '';
      const body = [wName, wDesc].filter(Boolean).map((line) => `    ${line}`).join('\n');
      return `  <wpt lat="${lat}" lon="${lng}">${body ? `\n${body}\n  ` : ''}</wpt>`;
    })
    .join('\n');

  // rtept — тот же тип, что wpt (GPX 1.1 wptType), порядок точек сохраняется.
  const rteXml = document.includeRoute && waypoints.length >= 2
    ? `  <rte>
    <name>${escapeXml(name)}</name>
${waypoints
    .map((w) => {
      const [lng, lat] = w.coordinates;
      const wName = w.name ? `<name>${escapeXml(w.name)}</name>` : '';
      return `    <rtept lat="${lat}" lon="${lng}">${wName}</rtept>`;
    })
    .join('\n')}
  </rte>`
    : '';

  const segments = document.trackSegments ?? (track.length >= 2 ? [track] : []);
  const trksegXml = segments.map(segment => `    <trkseg>
${segment.map(([lng, lat]) => `        <trkpt lat="${lat}" lon="${lng}"></trkpt>`).join('\n')}
    </trkseg>`).join('\n');

  const description = formatRouteExportDocumentDescription(document);
  const descXml = description ? `  <desc>${escapeXml(description)}</desc>\n` : '';
  const trackXml = segments.length
    ? `  <trk>
    <name>${escapeXml(name)}</name>
${trksegXml}
  </trk>`
    : '';

  const content = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="metravel" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${escapeXml(name)}</name>
${descXml}${document.author ? `    <author><name>${escapeXml(document.author)}</name></author>\n` : ''}${sourceUrl ? `    <link href="${escapeXml(sourceUrl)}"><text>${escapeXml(sourceName || 'MeTravel')}</text></link>\n` : ''}    <time>${escapeXml(time)}</time>
  </metadata>
${wptXml ? wptXml + '\n' : ''}${rteXml ? rteXml + '\n' : ''}${trackXml ? trackXml + '\n' : ''}
</gpx>
`;

  return {
    filename,
    mimeType: 'application/gpx+xml',
    content,
  };
};
