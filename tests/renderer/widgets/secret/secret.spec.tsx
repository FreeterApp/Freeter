import { SecretWidget } from '@/widgets/secret/widget';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecretSettings } from '@/widgets/secret/settings';
import { SecretContext } from '@/widgets/secret/context';

const api = {
  read: jest.fn(async () => 'original'), save: jest.fn(async () => undefined),
  has: jest.fn(async () => true), copy: jest.fn(async () => undefined)
};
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
