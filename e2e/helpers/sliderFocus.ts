import { expect, type Locator } from '@playwright/test';

/** #5471: desktop photo viewport owns the one gallery tab stop; mobile retains
 * the ordinary carousel wrapper. Wait for the intended responsive contract,
 * never manufacture focusability or accept either state. */
export async function assertSliderFocusContract(
  wrapper: Locator,
  mode: 'desktop' | 'mobile',
  timeout: number,
): Promise<Locator> {
  const viewport = wrapper.getByTestId('slider-scroll');
  if (mode === 'desktop') {
    await expect(wrapper).toHaveAttribute('tabindex', '-1', { timeout });
    await expect(viewport).toHaveAttribute('role', 'button', { timeout });
    await expect(viewport).toHaveAttribute('tabindex', '0', { timeout });
    await expect(viewport).toHaveAccessibleName('Просмотр фотографий во весь экран', { timeout });
    return viewport;
  }
  await expect(wrapper).toHaveAttribute('tabindex', '0', { timeout });
  await expect(viewport).toHaveAttribute('role', 'group', { timeout });
  await expect(viewport).toHaveAttribute('aria-roledescription', 'carousel', { timeout });
  await expect(viewport).not.toHaveAttribute('tabindex', '0', { timeout });
  return wrapper;
}
