import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { useState } from 'react';
import { GalleryCaptionEditor } from '@/components/travel/gallery/GalleryCaptionEditor';
import { updateGalleryCaption } from '@/api/misc';

jest.mock('@/api/misc', () => ({ updateGalleryCaption: jest.fn() }));
function Editor() {
  const [caption, setCaption] = useState('');
  return <GalleryCaptionEditor imageId="123" caption={caption} onCaptionChange={setCaption} />;
}
const originalOS = Platform.OS;
afterEach(() => { Object.defineProperty(Platform, 'OS', { value: originalOS }); jest.restoreAllMocks(); jest.clearAllMocks(); });

it('VoiceOver announces only status transitions; repeated blur while saving does not duplicate the request', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios' });
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  let reject!: () => void;
  let succeed!: () => void;
  (updateGalleryCaption as jest.Mock).mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = () => fail(new Error('synthetic')); }));
  (updateGalleryCaption as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { succeed = () => resolve({ caption: 'Point' }); }));
  const screen = await render(<Editor />);
  const input = screen.getByTestId('gallery-caption-input-123');
  await fireEvent.changeText(input, 'P'); await fireEvent.changeText(input, 'Point');
  expect(announce).not.toHaveBeenCalled();
  await fireEvent(input, 'blur'); await fireEvent(input, 'submitEditing');
  expect(updateGalleryCaption).toHaveBeenCalledTimes(1);
  await act(async () => reject());
  await waitFor(() => expect(screen.getByTestId('gallery-caption-retry-123')).toBeTruthy());
  expect(announce).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  // A fast resolved promise can batch saving and saved into one committed
  // status. Hold the retry pending to observe all four actual transitions.
  expect(updateGalleryCaption).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(announce).toHaveBeenCalledTimes(3));
  expect(announce).toHaveBeenNthCalledWith(3, 'Сохраняем…');
  await act(async () => succeed());
  await waitFor(() => expect(screen.queryByTestId('gallery-caption-retry-123')).toBeNull());
  await waitFor(() => expect(announce).toHaveBeenCalledTimes(4));
  expect(announce).toHaveBeenNthCalledWith(4, 'Сохранено');
});

it('TalkBack keeps the persistent live region separate from ordinary input changes', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'android' });
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  const screen = await render(<Editor />);
  const status = screen.getByTestId('gallery-caption-status-123');
  expect(status.props.accessibilityLiveRegion).toBe('polite');
  await fireEvent.changeText(screen.getByTestId('gallery-caption-input-123'), 'M');
  expect(status.props.children).toBe('');
  expect(announce).not.toHaveBeenCalled();
});
