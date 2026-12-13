import { clipboardClearDelayMs, createSecretController } from '@/controllers/secret';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';

const current = {isMinimized: () => false, isVisible: () => true, isFocused: () => true,
  focus: jest.fn(), hide: jest.fn(), restore: jest.fn(), show: jest.fn()};
const event: IpcMainEvent = {
  sender: {send: jest.fn()},
  senderFrame: {url: 'freeter-file://freeter-app/index.html'},
  isSenderFrameMain: true, getSenderBrowserWindow: () => current
};

function setup(clipboard = '', getWindow: () => typeof current | null = () => current) {
  let text = clipboard;
  const writeText = jest.fn((value: string) => { text = value; });
  const store = {
    read: jest.fn(async (id: string) => id === 'missing' ? undefined : 'example'),
    save: jest.fn(), has: jest.fn(), remove: jest.fn(), clone: jest.fn(),
    prune: jest.fn(), keyStatus: jest.fn(async () => 'ok' as const), reset: jest.fn()
  };
  let quit: (() => void) | undefined;
  const controller = createSecretController({getWindow, writeText, readText: () => text, store,
    onQuit: listener => { quit = listener; }});
  return {controller, store, writeText, setText: (value: string) => { text = value; }, quit: () => quit?.()};
}

beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it('copies without returning the plaintext and rejects foreign frames', async () => {
  const {controller, store, writeText} = setup();
  await expect(controller.handle(event, 'copy', 'id')).resolves.toBeUndefined();
  expect(writeText).toHaveBeenCalledWith('example');
  await expect(controller.handle({...event, isSenderFrameMain:false}, 'read', 'id')).rejects.toThrow();
  await expect(controller.handle({...event, getSenderBrowserWindow: () => null}, 'read', 'id')).rejects.toThrow();
  await expect(controller.handle({...event, senderFrame: {url: 'https://example.com/index.html'}}, 'read', 'id')).rejects.toThrow();
  expect(store.read).toHaveBeenCalledTimes(1);
});

it('clears the clipboard later only if it still holds the copied secret', async () => {
  jest.useFakeTimers();
  const {controller, writeText, setText} = setup();
  await controller.handle(event, 'copy', 'id');
  jest.advanceTimersByTime(clipboardClearDelayMs);
  expect(writeText).toHaveBeenLastCalledWith('');

  writeText.mockClear();
  await controller.handle(event, 'copy', 'id');
  setText('something the user copied later');
  jest.advanceTimersByTime(clipboardClearDelayMs);
  expect(writeText).toHaveBeenCalledTimes(1);
});

it('dispatches every operation and hides store errors behind a generic, logged one', async () => {
  const {controller, store} = setup();
  await controller.handle(event, 'save', 'id', 'value');
  await controller.handle(event, 'clone', 'from', 'to');
  await controller.handle(event, 'remove', 'id');
  await controller.handle(event, 'prune', ['id']);
  await expect(controller.handle(event, 'keyStatus')).resolves.toBe('ok');
  await controller.handle(event, 'reset');
  expect(store.save).toHaveBeenCalledWith('id', 'value');
  expect(store.clone).toHaveBeenCalledWith('from', 'to');
  expect(store.remove).toHaveBeenCalledWith('id');
  expect(store.prune).toHaveBeenCalledWith(['id']);
  expect(store.reset).toHaveBeenCalled();

  await expect(controller.handle(event, 'copy', 'missing')).rejects.toThrow('Secret operation failed');
  // @ts-expect-error an unknown operation from a compromised renderer
  await expect(controller.handle(event, 'unknown', 'id')).rejects.toThrow('Secret operation failed');
  expect(console.error).toHaveBeenCalledWith('Secret operation "copy" failed:', 'No secret');
});

it('rejects requests from another window or when the app window is gone', async () => {
  const other = {...current};
  await expect(setup().controller.handle({...event, getSenderBrowserWindow: () => other}, 'read', 'id')).rejects.toThrow();
  const {controller, store} = setup('', () => null);
  await expect(controller.handle(event, 'read', 'id')).rejects.toThrow();
  expect(store.read).not.toHaveBeenCalled();
});

it('clears the copied secret when the app quits before the delay ends', async () => {
  const {controller, writeText, quit} = setup();
  await controller.handle(event, 'copy', 'id');
  quit();
  expect(writeText).toHaveBeenLastCalledWith('');
  writeText.mockClear();
  quit();
  expect(writeText).not.toHaveBeenCalled();
});
