import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { usePhotoUpload } from '@/hooks/usePhotoUpload';
import { uploadImage } from '@/api/misc';
import { useAuthStore } from '@/stores/authStore';
import { prepareWebImageFileForUpload } from '@/utils/webImageUpload';

jest.mock('@/api/misc', () => ({ uploadImage: jest.fn() }));
jest.mock('@/utils/webImageUpload', () => ({ prepareWebImageFileForUpload: jest.fn(async (file: File) => file), HeicConversionError: class extends Error {} }));

const originalOS = Platform.OS;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { value: 'web' });
  jest.clearAllMocks();
  jest.mocked(prepareWebImageFileForUpload).mockImplementation(async (file) => file);
  URL.createObjectURL = jest.fn(() => 'blob:point-preview');
  URL.revokeObjectURL = jest.fn();
});

it('finishes a point upload without allocating a preview after closing during file preparation', async () => {
  let finishPreparation!: (file: File) => void;
  jest.mocked(prepareWebImageFileForUpload).mockImplementationOnce(() => new Promise((resolve) => { finishPreparation = resolve; }));
  jest.mocked(uploadImage).mockResolvedValueOnce({ url: 'https://example.com/point.jpg' });
  const onUpload = jest.fn();
  const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', onUpload }));
  const file = new File(['jpeg'], 'point.jpg', { type: 'image/jpeg' });
  let pending!: Promise<void>;
  await act(async () => { pending = screen.result.current.handleUploadImage(file); });
  await await screen.unmount();
  await act(async () => { finishPreparation(file); await pending; });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(onUpload).toHaveBeenCalledWith('https://example.com/point.jpg');
});
afterEach(() => Object.defineProperty(Platform, 'OS', { value: originalOS }));

it('holds the save lock while a dropped web file is still being prepared (#3213)', async () => {
  let finishPreparation!: (file: File) => void;
  jest.mocked(prepareWebImageFileForUpload).mockImplementationOnce(() => new Promise((resolve) => { finishPreparation = resolve; }));
  jest.mocked(uploadImage).mockResolvedValueOnce({ url: 'https://example.com/point.jpg' });
  const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42' }));
  const file = new File(['heic'], 'point.heic', { type: 'image/heic' });
  let pending!: Promise<void>;
  await act(async () => { pending = screen.result.current.handleUploadImage(file); });
  expect(screen.result.current.loading).toBe(true);
  await act(async () => { finishPreparation(file); await pending; });
  expect(screen.result.current.loading).toBe(false);
});

it.each([true, false])('delivers a server point photo after upload completion, unmounted=%s', async (unmounted) => {
  let resolveUpload!: (value: { url: string }) => void;
  jest.mocked(uploadImage).mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
  const onUpload = jest.fn();
  const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', onUpload }));
  let pending!: Promise<void>;
  await act(async () => { pending = screen.result.current.handleUploadImage(new File(['jpeg'], 'point.jpg', { type: 'image/jpeg' })); });
  if (unmounted) await await screen.unmount();
  await act(async () => { resolveUpload({ url: 'https://example.com/point.jpg' }); await pending; });
  expect(onUpload).toHaveBeenCalledWith('https://example.com/point.jpg');
});

it.each([true, false])('never writes its disposable preview to an existing point when upload omits url, unmounted=%s', async (unmounted) => {
  let resolveUpload!: (value: { success: boolean }) => void;
  jest.mocked(uploadImage).mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
  const onUpload = jest.fn();
  const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', oldImage: 'https://example.com/old.jpg', onUpload }));
  let pending!: Promise<void>;
  await act(async () => { pending = screen.result.current.handleUploadImage(new File(['jpeg'], 'point.jpg', { type: 'image/jpeg' })); });
  if (unmounted) await await screen.unmount();
  await act(async () => { resolveUpload({ success: true }); await pending; });
  expect(onUpload).not.toHaveBeenCalled();
  if (unmounted) expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:point-preview');
  else {
    expect(screen.result.current.currentDisplayUrl).toBe('https://example.com/old.jpg');
    expect(screen.result.current.error).toBe('Ошибка при загрузке');
    expect(screen.result.current.uploadMessage).toBeNull();
  }
});

it('preserves cover callback lifetime after the upload component unmounts', async () => {
  let resolveUpload!: (value: { url: string }) => void;
  jest.mocked(uploadImage).mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
  const onUpload = jest.fn();
  const screen = await renderHook(() => usePhotoUpload({ collection: 'travelMainImage', idTravel: '42', onUpload }));
  let pending!: Promise<void>;
  await act(async () => { pending = screen.result.current.handleUploadImage(new File(['jpeg'], 'cover.jpg', { type: 'image/jpeg' })); });
  await await screen.unmount();
  await act(async () => { resolveUpload({ url: 'https://example.com/cover.jpg' }); await pending; });
  expect(onUpload).not.toHaveBeenCalled();
});

describe('native lifecycle (#3213)', () => {
  const nativeFile = { uri: 'file:///photo.jpg', name: 'photo.jpg', type: 'image/jpeg' };

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android' });
  });

  it('delivers a point photo that finishes after the editor closed, as on web', async () => {
    let resolveUpload!: (value: { url: string }) => void;
    jest.mocked(uploadImage).mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
    const onUpload = jest.fn();
    const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', onUpload }));
    let pending!: Promise<void>;
    await act(async () => { pending = screen.result.current.handleUploadImage(nativeFile); });
    await screen.unmount();
    await act(async () => { resolveUpload({ url: 'https://example.com/point.jpg' }); await pending; });
    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(onUpload).toHaveBeenCalledWith('https://example.com/point.jpg');
  });

  it('never writes the local file preview to a point when the server omits the url', async () => {
    jest.mocked(uploadImage).mockResolvedValueOnce({ success: true } as never);
    const onUpload = jest.fn();
    const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', oldImage: 'https://example.com/old.jpg', onUpload }));
    await act(async () => { await screen.result.current.handleUploadImage(nativeFile); });
    expect(onUpload).not.toHaveBeenCalled();
    expect(screen.result.current.currentDisplayUrl).toBe('https://example.com/old.jpg');
  });

  it('drops the result of an explicitly cancelled upload and restores the previous photo', async () => {
    let resolveUpload!: (value: { url: string }) => void;
    jest.mocked(uploadImage).mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
    const onUpload = jest.fn();
    const screen = await renderHook(() => usePhotoUpload({ collection: 'travelImageAddress', idTravel: '42', oldImage: 'https://example.com/old.jpg', onUpload }));
    let pending!: Promise<void>;
    await act(async () => { pending = screen.result.current.handleUploadImage(nativeFile); });
    expect(screen.result.current.loading).toBe(true);

    await act(async () => { screen.result.current.cancelUpload(); });
    expect(screen.result.current.loading).toBe(false);
    expect(screen.result.current.currentDisplayUrl).toBe('https://example.com/old.jpg');

    await act(async () => { resolveUpload({ url: 'https://example.com/late.jpg' }); await pending; });
    expect(onUpload).not.toHaveBeenCalled();
    expect(screen.result.current.currentDisplayUrl).toBe('https://example.com/old.jpg');
  });
});

it('rejects malformed remote URL without replacing an existing point or reporting success', async()=>{
  jest.mocked(uploadImage).mockResolvedValueOnce({url:12} as never)
  const onUpload=jest.fn(),onError=jest.fn()
  const screen=await renderHook(()=>usePhotoUpload({collection:'travelImageAddress',idTravel:'42',oldImage:'https://example.com/old.jpg',onUpload,onError}))
  await act(async()=>screen.result.current.handleUploadImage(new File(['jpeg'],'point.jpg',{type:'image/jpeg'})))
  expect(onUpload).not.toHaveBeenCalled()
  expect(onError).toHaveBeenCalledWith('Ошибка при загрузке')
  expect(screen.result.current.currentDisplayUrl).toBe('https://example.com/old.jpg')
  expect(screen.result.current.uploadMessage).toBeNull()
})


it('prevents stale owner point upload dispatch and delivery after async preparation', async()=>{
  const old=useAuthStore.getState().userId;
  let finishPreparation!:(file:File)=>void;
  jest.mocked(prepareWebImageFileForUpload).mockImplementationOnce(()=>new Promise(resolve=>{finishPreparation=resolve;}));
  const onUpload=jest.fn();
  const screen=await renderHook(()=>usePhotoUpload({collection:'travelImageAddress',idTravel:'42',onUpload}));
  const file=new File(['jpeg'],'point.jpg',{type:'image/jpeg'});
  try{
    useAuthStore.setState({userId:'900001'});
    let operation!:Promise<void>;
    await act(async()=>{operation=screen.result.current.handleUploadImage(file);});
    useAuthStore.setState({userId:'900002'});
    await act(async()=>{finishPreparation(file);await operation;});
    expect(uploadImage).not.toHaveBeenCalled();expect(onUpload).not.toHaveBeenCalled();
  }finally{useAuthStore.setState({userId:old});await screen.unmount();}
});

it('drops an already dispatched point response after owner switch, including after unmount', async () => {
  const old = useAuthStore.getState().userId;
  useAuthStore.setState({userId:'900001'});
  let resolveUpload!: (value: {url:string}) => void;
  jest.mocked(uploadImage).mockImplementationOnce(() => new Promise(resolve => { resolveUpload = resolve; }));
  const onUpload = jest.fn();
  const screen = await renderHook(() => usePhotoUpload({collection:'travelImageAddress',idTravel:'42',onUpload}));
  try {
    let operation!: Promise<void>;
    await act(async () => { operation = screen.result.current.handleUploadImage(new File(['jpeg'],'point.jpg',{type:'image/jpeg'})); });
    const scope = jest.mocked(uploadImage).mock.calls[0][2];
    expect(scope?.isCurrent()).toBe(true);
    await screen.unmount();
    useAuthStore.setState({userId:'900002'});
    expect(scope?.isCurrent()).toBe(false);
    await act(async () => { resolveUpload({url:'https://example.com/point.jpg'});await operation; });
    expect(onUpload).not.toHaveBeenCalled();
  } finally { useAuthStore.setState({userId:old}); }
});

it.each(['{"url":"/gallery/a.jpg"', '["/gallery/a.jpg"'])('keeps immediate cover preview local without fake callback for malformed JSON URL %j', async url => {
  jest.mocked(uploadImage).mockResolvedValueOnce({url});
  const onUpload=jest.fn(),onError=jest.fn();
  const screen=await renderHook(()=>usePhotoUpload({collection:'travelMainImage',idTravel:'42',onUpload,onError}));
  await act(async()=>screen.result.current.handleUploadImage(new File(['jpeg'],'cover.jpg',{type:'image/jpeg'})));
  expect(onUpload).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalledWith('Ошибка при загрузке');
  expect(screen.result.current.currentDisplayUrl).toBe('blob:point-preview');
  expect(screen.result.current.uploadMessage).toBeNull();
});
