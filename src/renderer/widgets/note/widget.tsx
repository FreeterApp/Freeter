/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { debounce } from '@/widgets/helpers';
import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import styles from './widget.module.scss';
import { Settings } from './settings';
import { ChangeEventHandler, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createContextMenuFactory, textAreaContextId } from '@/widgets/note/contextMenu';
import { createActionBarItems } from '@/widgets/note/actionBar';
import { Editor } from 'tiny-markdown-editor';

const keyNote = 'note';

interface TinyMDEChangeEvent {
  content: string;
}

function WidgetComp({widgetApi, settings}: WidgetReactComponentProps<Settings>) {
  const {updateActionBar, setContextMenuFactory, dataStorage} = widgetApi;
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const [loadedNote, setLoadedNote] = useState('');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    if (isLoaded) {
      updateActionBar(createActionBarItems(textAreaRef.current, widgetApi));
      setContextMenuFactory(createContextMenuFactory(textAreaRef.current, widgetApi));
    }
  }, [isLoaded, updateActionBar, setContextMenuFactory, widgetApi]);

  const saveNote = useMemo(() => debounce((note: string) => dataStorage.setText(keyNote, note), 3000), [dataStorage]);
  const updNote = useCallback((note: string) => {
    saveNote(note);
  }, [saveNote]);

  const handleChange = useCallback<ChangeEventHandler<HTMLTextAreaElement>>((e) => {
    const newNote = e.target.value;
    updNote(newNote);
  }, [updNote]);

  useEffect(() => {
    async function loadNote() {
      setLoadedNote(await dataStorage.getText(keyNote) || '');
      setIsLoaded(true);
    }
    loadNote();
  }, [dataStorage]);

  // Inicialização e Ciclo de Vida do Editor Markdown (TinyMDE)
  useEffect(() => {
    if (!isLoaded || !textAreaRef.current) {
      return undefined;
    }

    const currentTextArea = textAreaRef.current;

    const removeExistingEditorDOM = () => {
      Array.from(currentTextArea.parentElement?.children || [])
        .filter(child => child.classList.contains('TinyMDE'))
        .forEach(child => child.remove());
    };

    if (settings.markdown) {
      removeExistingEditorDOM();

      const tinyMDE = new Editor({textarea: currentTextArea});
      tinyMDE.addEventListener('change', (e: TinyMDEChangeEvent) => updNote(e.content));

      if (currentTextArea.nextSibling && 'spellcheck' in currentTextArea.nextSibling) {
        (currentTextArea.nextSibling as HTMLElement).spellcheck = settings.spellCheck;
      }
    } else {
      setLoadedNote(currentTextArea.value);
      removeExistingEditorDOM();
    }

    return () => {
      removeExistingEditorDOM();
    };
  }, [isLoaded, settings.markdown, settings.spellCheck, updNote]);

  return (
    isLoaded
    ? <textarea
        key={settings.markdown ? 'md' : 'raw'}
        ref={textAreaRef}
        className={styles['textarea']}
        defaultValue={loadedNote}
        onChange={handleChange}
        placeholder='Write a note here'
        data-widget-context={textAreaContextId}
        spellCheck={settings.spellCheck}
      ></textarea>
    : <>Loading Note...</>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
};
