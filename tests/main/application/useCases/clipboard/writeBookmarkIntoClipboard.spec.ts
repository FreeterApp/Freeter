/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';
import { createWriteBookmarkIntoClipboardUseCase } from '@/application/useCases/clipboard/writeBookmarkIntoClipboard';

function setup() {
  const clipboardProviderMock: ClipboardProvider = {
    writeBookmark: jest.fn(),
    writeText: jest.fn()
  }
  const useCase = createWriteBookmarkIntoClipboardUseCase({
    clipboardProvider: clipboardProviderMock
  });
  return {
    clipboardProviderMock: clipboardProviderMock,
    useCase
  }
}

describe('writeBookmarkIntoClipboardUseCase()', () => {
  it('should call writeBookmark() of clipboardProvider with right params', () => {
    const testTitle = 'test title';
    const testUrl = 'test://url';
    const { useCase, clipboardProviderMock } = setup()

    useCase(testTitle, testUrl);

    expect(clipboardProviderMock.writeBookmark).toHaveBeenCalledTimes(1);
    expect(clipboardProviderMock.writeBookmark).toHaveBeenCalledWith(testTitle, testUrl);
  });

  it('should reject when writeBookmark() of clipboardProvider rejects', async () => {
    const err = new Error('clipboard error');
    const { useCase, clipboardProviderMock } = setup();
    jest.mocked(clipboardProviderMock.writeBookmark).mockRejectedValue(err);

    await expect(useCase('test title', 'test://url')).rejects.toBe(err);
  });
})
