import { Platform } from 'react-native';

import type { RouteExportResult } from './types';
import { downloadTextFileWeb } from './download';
import { shareRouteFile } from './shareRouteFile';
import { translate as i18nT } from '@/i18n';


export async function saveRouteExportFile(
  file: RouteExportResult,
  dialogTitle = i18nT('export:utils.routeExport.save.sohranit_fayl_marshruta_39cdf9d4'),
  isCurrent: () => boolean = () => true,
): Promise<boolean> {
  if (!isCurrent()) return false;
  if (Platform.OS === 'web') {
    return downloadTextFileWeb(file);
  }

  return shareRouteFile({
    filename: file.filename,
    fallbackName: file.filename.endsWith('.kml') ? 'route.kml' : 'route.gpx',
    text: file.content,
    mimeType: file.mimeType,
    dialogTitle,
    confirmCurrentAfterHandoff: true,
  }, isCurrent);
}
