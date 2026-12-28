import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, TextInput } from 'react-native';
import { useState } from 'react';
import { GalleryCaptionEditor } from '@/components/travel/gallery/GalleryCaptionEditor';
import { updateGalleryCaption } from '@/api/misc';

jest.mock('@/api/misc', () => ({ updateGalleryCaption: jest.fn() }));
function Editor({ disabled = false }: { disabled?: boolean }) {
  const [caption, setCaption] = useState('');
  return <GalleryCaptionEditor imageId="123" disabled={disabled} caption={caption} onCaptionChange={setCaption} />;
}
const originalOS = Platform.OS;
afterEach(() => { Object.defineProperty(Platform, 'OS', { value: originalOS }); jest.restoreAllMocks(); jest.clearAllMocks(); });

it.each(['ios', 'android'])('%s announces both failures when save and retry reject immediately', async os => {
  Object.defineProperty(Platform, 'OS', { value: os });
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  const focus = jest.spyOn(TextInput.prototype, 'focus');
  (updateGalleryCaption as jest.Mock)
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'));
  const screen = await render(<Editor />);
  const input = screen.getByTestId('gallery-caption-input-123');
  await fireEvent.changeText(input, 'Point');
  await fireEvent(input, 'blur');
  const failures = () => announce.mock.calls.filter(([message]) => message === 'Не сохранено — повторить');
  expect(updateGalleryCaption).toHaveBeenCalledTimes(1);
  const status = screen.getByTestId('gallery-caption-status-123');
  expect(status.props.children).toBe('Не сохранено — повторить');
  // Android announces the first failure through the live region.
  expect(failures()).toHaveLength(os === 'ios' ? 1 : 0);
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  expect(focus).toHaveBeenCalledTimes(1);
  expect(updateGalleryCaption).toHaveBeenCalledTimes(2);
  expect(updateGalleryCaption).toHaveBeenNthCalledWith(2, '123', 'Point');
  expect(screen.getByTestId('gallery-caption-retry-123')).toBeTruthy();
  expect(input.props.editable).toBe(true);
  expect(failures()).toHaveLength(os === 'ios' ? 2 : 1);
  await screen.rerender(<Editor disabled />);
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  expect(updateGalleryCaption).toHaveBeenCalledTimes(2);
  expect(focus).toHaveBeenCalledTimes(1);
  expect(failures()).toHaveLength(os === 'ios' ? 2 : 1);
});

it('TalkBack relies on the live region when a pending retry changes the status before failing', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'android' });
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  let reject!: () => void;
  (updateGalleryCaption as jest.Mock)
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = () => fail(new Error('offline')); }));
  const screen = await render(<Editor />);
  const input = screen.getByTestId('gallery-caption-input-123');
  const status = screen.getByTestId('gallery-caption-status-123');
  await fireEvent.changeText(input, 'Point');
  await fireEvent(input, 'blur');
  expect(status.props.children).toBe('Не сохранено — повторить');
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  expect(status.props.children).toBe('Сохраняем…');
  await act(async () => reject());
  expect(status.props.children).toBe('Не сохранено — повторить');
  expect(updateGalleryCaption).toHaveBeenCalledTimes(2);
  expect(announce).not.toHaveBeenCalled();
});

it('VoiceOver ignores a retry that fails after leaving the editor', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios' });
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  let reject!: () => void;
  (updateGalleryCaption as jest.Mock)
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = () => fail(new Error('offline')); }));
  const screen = await render(<Editor />);
  const input = screen.getByTestId('gallery-caption-input-123');
  await fireEvent.changeText(input, 'Point');
  await fireEvent(input, 'blur');
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  expect(updateGalleryCaption).toHaveBeenCalledTimes(2);
  await screen.unmount();
  announce.mockClear();
  await act(async () => reject());
  expect(announce).not.toHaveBeenCalled();
});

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
  const focus = jest.spyOn(TextInput.prototype, 'focus');
  await fireEvent.press(screen.getByTestId('gallery-caption-retry-123'));
  expect(focus).toHaveBeenCalledTimes(1);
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
