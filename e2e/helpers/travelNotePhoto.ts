import { expect, type Page } from '@playwright/test';

export async function uploadFirstNotePhoto(page: Page, buffer: Buffer): Promise<void> {
  const note = page.getByTestId('travel-note.root');
  // Только готовая зона добавления файлов, без поля замены и заглушки до загрузки чанка.
  await note.locator('input[type="file"][multiple][accept]').setInputFiles({
    name: 'note-photo.png',
    mimeType: 'image/png',
    buffer,
  });
  // Создание черновика и локальная миниатюра предшествуют подтверждению загрузки.
  await expect(note.getByText('Загружено 1 из 10', { exact: true })).toBeVisible({ timeout: 15_000 });
}
