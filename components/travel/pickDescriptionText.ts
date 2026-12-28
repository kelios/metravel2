import { Platform } from 'react-native'
import { getDocumentAsync } from 'expo-document-picker'

import { DESCRIPTION_TEXT_MIME_TYPES } from '@/utils/descriptionTextImport'
import { readDescriptionText } from '@/utils/descriptionTextRead'

export async function pickDescriptionText(isCurrent: () => boolean) {
  const web = Platform.OS === 'web'
  const result = await getDocumentAsync({
    type: [...DESCRIPTION_TEXT_MIME_TYPES],
    copyToCacheDirectory: true,
    multiple: false,
    // Expo otherwise reads the whole file before we can check File.size.
    ...(web ? { base64: false } : {}),
  })
  if (result.canceled || !result.assets[0]) return null
  const asset = result.assets[0]
  // The web reader uses File directly. Release the picker's unused URL even
  // when the user has left the editor while the file dialog was open.
  if (web && asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri)
  if (!isCurrent()) return null
  return { name: asset.name, text: await readDescriptionText(asset) }
}
