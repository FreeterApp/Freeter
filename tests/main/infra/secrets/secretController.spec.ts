import { createSecretController } from '@/controllers/secret';
import { IpcMainEvent } from '@/controllers/interfaces/ipcMain';

const current = {isMinimized: () => false, isVisible: () => true, isFocused: () => true,
  focus: jest.fn(), hide: jest.fn(), restore: jest.fn(), show: jest.fn()};
const event: IpcMainEvent = {
  sender: {send: jest.fn()},
  senderFrame: {url: 'freeter-file://freeter-app/index.html'},
  isSenderFrameMain: true, getSenderBrowserWindow: () => current
};
const writeText = jest.fn();
const read = jest.fn(async () => 'example');
const controller = createSecretController({
  getWindow: () => current, writeText,
  store: {read, save: jest.fn(), has: jest.fn(), remove: jest.fn(), clone: jest.fn()}
});

it('copies without returning the plaintext and rejects foreign frames', async () => {
  await expect(controller.handle(event, 'copy', 'id')).resolves.toBeUndefined();
  expect(writeText).toHaveBeenCalledWith('example');
  await expect(controller.handle({...event, isSenderFrameMain:false}, 'read', 'id')).rejects.toThrow();
  await expect(controller.handle({...event, getSenderBrowserWindow: () => null}, 'read', 'id')).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});
