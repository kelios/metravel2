import type { RouteExportInput, RouteExportResult } from './types';
import { escapeXml, formatRouteExportDocumentDescription, isoNow, normalizeRouteExportDocument } from './normalize';

// KML 2.2
export const buildKml = (input: RouteExportInput): RouteExportResult => {
  const document = normalizeRouteExportDocument(input, isoNow);
  const { name, time, track, waypoints, sourceName, sourceUrl } = document;
  const filename = `${document.fileBaseName}.kml`;

  const wpPlacemarks = waypoints
    .map((w) => {
      const [lng, lat] = w.coordinates;
      const wName = w.name?.trim() || 'Waypoint';
      const wDesc = w.description ? `        <description>${escapeXml(w.description)}</description>\n` : '';
      return `      <Placemark>
        <name>${escapeXml(wName)}</name>
        <styleUrl>#metravelPoint</styleUrl>
${wDesc}        <Point>
          <coordinates>${lng},${lat}</coordinates>
        </Point>
      </Placemark>`;
    })
    .join('\n');

  // The synthesized route input contains only longitude/latitude. KML altitude
  // is optional; writing 0 would turn unknown elevation into a measured value.
  const segments = document.trackSegments ?? (track.length >= 2 ? [track] : []);
  const linePlacemark = segments.map(segment => `    <Placemark>
      <name>${escapeXml(name)}</name>
      <styleUrl>#routeLine</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${segment.map(([lng, lat]) => `${lng},${lat}`).join(' ')}</coordinates>
      </LineString>
    </Placemark>`).join('\n');

  const desc = escapeXml(formatRouteExportDocumentDescription(document));

  const content = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(name)}</name>
    <description>${desc}</description>
    <ExtendedData>
      <Data name="time"><value>${escapeXml(time)}</value></Data>
${sourceName ? `      <Data name="source"><value>${escapeXml(sourceName)}</value></Data>\n` : ''}${sourceUrl ? `      <Data name="source_url"><value>${escapeXml(sourceUrl)}</value></Data>\n` : ''}    </ExtendedData>

    <Style id="routeLine">
      <LineStyle>
        <color>ff2b7cff</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Style id="metravelPoint">
      <IconStyle>
        <color>ff2b7cff</color>
        <scale>1.1</scale>
        <Icon>
          <href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href>
        </Icon>
      </IconStyle>
      <LabelStyle>
        <color>ff2b7cff</color>
      </LabelStyle>
    </Style>

${wpPlacemarks ? wpPlacemarks + '\n\n' : ''}${linePlacemark ? linePlacemark + '\n' : ''}
  </Document>
</kml>
`;

  return {
    filename,
    mimeType: 'application/vnd.google-earth.kml+xml',
    content,
  };
};
