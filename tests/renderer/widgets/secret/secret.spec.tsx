import { SecretWidget } from '@/widgets/secret/widget';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecretSettings } from '@/widgets/secret/settings';
import { SecretContext } from '@/widgets/secret/context';

const api = {
  read: jest.fn(async () => 'original'), save: jest.fn(async () => undefined),
  has: jest.fn(async () => true), copy: jest.fn(async () => undefined),
  remove: jest.fn(async () => undefined), keyStatus: jest.fn(async (): Promise<'ok' | 'none' | 'locked' | 'unreadable'> => 'ok'),
  reset: jest.fn(async () => undefined)
};
beforeEach(() => { jest.clearAllMocks(); });
const onSave = jest.fn();
const onCancel = jest.fn();
const renderEditor = () => render(<SecretContext.Provider value={api}>
  <SecretSettings id="demo" name="Demo" onSave={onSave} onCancel={onCancel}/>
</SecretContext.Provider>);

it('keeps edits private until confirmation and masks on blur', async () => {
  renderEditor();
  const field = await screen.findByDisplayValue('original');
  fireEvent.change(field, {target: {value:'changed'}});
  fireEvent.click(screen.getByTitle('Show Secret'));
  expect(field).toHaveAttribute('type', 'text');
  act(() => {window.dispatchEvent(new Event('blur'));});
  expect(field).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByText('Cancel'));
  expect(api.save).not.toHaveBeenCalled();
  expect(onCancel).toHaveBeenCalled();
});

it('keeps the editor open after a failed save', async () => {
  renderEditor();
  fireEvent.change(await screen.findByDisplayValue('original'), {target:{value:'edited'}});
  api.save.mockRejectedValueOnce(new Error('unavailable'));
  fireEvent.click(screen.getByText('Ok'));
  await screen.findByRole('alert');
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Ok'));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('Demo'));
  expect(api.save).toHaveBeenCalledWith('demo', 'edited');
});

it('hides the value after ten seconds and discards late reads on tab change', async () => {

  const update = jest.fn();
  const view = (activeView:string) => <SecretContext.Provider value={api}>
    <SecretWidget id="demo" activeView={activeView} update={update} />
  </SecretContext.Provider>;
  const {rerender} = render(view('first'));
  await screen.findByText('••••••••');
  jest.useFakeTimers();
  try {
    const reveal = () => update.mock.calls.at(-1)?.[0][1].doAction();
    await act(async () => {await reveal();});
    expect(screen.getByText('original')).toBeInTheDocument();
    act(() => {jest.advanceTimersByTime(10000);});
    expect(screen.queryByText('original')).not.toBeInTheDocument();
    let resolveRead: (value: string) => void = () => { throw new Error('Missing read'); };
    api.read.mockReturnValueOnce(new Promise(resolve => {resolveRead = resolve;}));
    await act(async () => {await reveal();});
    rerender(view('second'));
    await act(async () => {resolveRead('late');});
    expect(screen.queryByText('late')).not.toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

it('clears the stored secret when the field is emptied', async () => {
  renderEditor();
  fireEvent.change(await screen.findByDisplayValue('original'), {target:{value:''}});
  fireEvent.click(screen.getByText('Ok'));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('Demo'));
  expect(api.remove).toHaveBeenCalledWith('demo');
  expect(api.save).not.toHaveBeenCalled();
});

it('still allows renaming when the stored secret cannot be read', async () => {
  api.read.mockRejectedValueOnce(new Error('locked'));
  renderEditor();
  await screen.findByRole('alert');
  fireEvent.change(screen.getByLabelText('Name'), {target:{value:'Renamed'}});
  fireEvent.click(screen.getByText('Ok'));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('Renamed'));
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
});

it('offers a confirmed reset when the local key is lost', async () => {
  api.read.mockRejectedValueOnce(new Error('locked'));
  api.keyStatus.mockResolvedValueOnce('unreadable');
  renderEditor();
  fireEvent.click(await screen.findByText('Reset Storage'));
  expect(api.reset).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm Reset'));
  await waitFor(() => expect(api.reset).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText('Reset Storage')).not.toBeInTheDocument());
  fireEvent.change(screen.getByLabelText('Secret'), {target:{value:'new'}});
  fireEvent.click(screen.getByText('Ok'));
  await waitFor(() => expect(api.save).toHaveBeenCalledWith('demo', 'new'));
});

it('shows an error instead of the mask when the record disappeared before reveal', async () => {
  const update = jest.fn();
  render(<SecretContext.Provider value={api}><SecretWidget id="demo" activeView="v" update={update} /></SecretContext.Provider>);
  await screen.findByText('••••••••');
  api.read.mockResolvedValueOnce(undefined as unknown as string);
  await act(async () => {await update.mock.calls.at(-1)?.[0][1].doAction();});
  expect(await screen.findByText('Cannot unlock secret')).toBeInTheDocument();
});

it('copies with the first action and reports success or failure', async () => {
  const update = jest.fn();
  render(<SecretContext.Provider value={api}><SecretWidget id="demo" activeView="v" update={update} /></SecretContext.Provider>);
  await screen.findByText('••••••••');
  const copy = () => update.mock.calls.at(-1)?.[0][0];
  expect(copy().id).toBe('COPY-SECRET');
  await act(async () => {await copy().doAction();});
  expect(api.copy).toHaveBeenCalledWith('demo');
  expect(screen.getByText('Copied')).toBeInTheDocument();
  api.copy.mockRejectedValueOnce(new Error('locked'));
  await act(async () => {await copy().doAction();});
  expect(screen.getByText('Cannot copy secret')).toBeInTheDocument();
});

it('offers no actions and a hint when no secret is set', async () => {
  api.has.mockResolvedValueOnce(false);
  const update = jest.fn();
  render(<SecretContext.Provider value={api}><SecretWidget id="demo" activeView="v" update={update} /></SecretContext.Provider>);
  expect(await screen.findByText('Set a secret in Widget Settings.')).toBeInTheDocument();
  expect(update).toHaveBeenLastCalledWith([]);
});

it('asks to unlock the keyring instead of offering a reset when it is locked', async () => {
  api.read.mockRejectedValueOnce(new Error('locked'));
  api.keyStatus.mockResolvedValueOnce('locked');
  renderEditor();
  expect(await screen.findByText(/keyring is locked/)).toBeInTheDocument();
  expect(screen.queryByText('Reset Storage')).not.toBeInTheDocument();
});

it('withdraws the reset option when the key is accessible again', async () => {
  api.read.mockRejectedValueOnce(new Error('missing'));
  api.keyStatus.mockResolvedValueOnce('unreadable').mockResolvedValueOnce('ok');
  api.reset.mockRejectedValueOnce(new Error('key restored'));
  renderEditor();
  fireEvent.click(await screen.findByText('Reset Storage'));
  fireEvent.click(screen.getByText('Confirm Reset'));
  await screen.findByText(/Reopen Widget Settings/);
  expect(screen.queryByText('Reset Storage')).not.toBeInTheDocument();
  expect(screen.queryByText('Confirm Reset')).not.toBeInTheDocument();
});
