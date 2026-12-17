/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { clipboard, ClipboardItem } from 'electron';
import { createClipboardProvider } from '@/infra/clipboardProvider/clipboardProvider';

jest.mock('electron', () => ({
  clipboard: {
    write: jest.fn(async () => undefined),
    writeText: jest.fn(async () => undefined)
  },
  ClipboardItem: jest.fn(function (this: { items: unknown }, items: unknown) {
    this.items = items;
  })
}));

const origPlatform = process.platform;

function setup(platform: NodeJS.Platform) {
  jest.clearAllMocks();
  Object.defineProperty(process, 'platform', { value: platform });
  return createClipboardProvider();
}

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: origPlatform });
});

describe('ClipboardProvider', () => {
  describe('writeBookmark()', () => {
    it.each<NodeJS.Platform>(['darwin', 'win32'])('should write a bookmark item on %s', async (platform) => {
      const clipboardProvider = setup(platform);

      await clipboardProvider.writeBookmark('Title', 'https://example.com/');

      expect(ClipboardItem).toHaveBeenCalledWith({ 'electron application/bookmark': { title: 'Title', url: 'https://example.com/' } });
      expect(clipboard.write).toHaveBeenCalledTimes(1);
      expect(clipboard.write).toHaveBeenCalledWith([jest.mocked(ClipboardItem).mock.instances[0]]);
      expect(clipboard.writeText).not.toHaveBeenCalled();
    })

    it('should write the url as text on linux', async () => {
      const clipboardProvider = setup('linux');

      await clipboardProvider.writeBookmark('Title', 'https://example.com/');

      expect(clipboard.writeText).toHaveBeenCalledWith('https://example.com/');
      expect(clipboard.write).not.toHaveBeenCalled();
    })
  })

  describe('writeText()', () => {
    it('should write the text', async () => {
      const clipboardProvider = setup('darwin');

      await clipboardProvider.writeText('some text');

      expect(clipboard.writeText).toHaveBeenCalledWith('some text');
    })
  })
})
