/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { clipboard, ClipboardItem } from 'electron';
import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';

export function createClipboardProvider(): ClipboardProvider {
  return {
    writeBookmark: (title, url) => (process.platform === 'darwin' || process.platform === 'win32')
      ? clipboard.write([new ClipboardItem({ 'electron application/bookmark': { title, url } })])
      : clipboard.writeText(url),
    writeText: (text) => clipboard.writeText(text)
  }
}
