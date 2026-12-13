import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { memo } from 'react';
import { createOpenWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/openWidgetSettings';
import { createCloseWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/closeWidgetSettings';
import { createSaveWidgetSettingsUseCase } from '@/application/useCases/widgetSettings/saveWidgetSettings';
import { createUpdateWidgetCoreSettingsUseCase } from '@/application/useCases/widgetSettings/updateWidgetCoreSettings';
import { createAppState, createPersistentAppState, mergeAppStateWithPersistentAppState } from '@/base/state/app';
import { createWidget } from '@/base/widget';
import { createWidgetSettingsComponent, createWidgetSettingsViewModelHook } from '@/ui/components/widgetSettings';
import { createAppStateHook } from '@/ui/hooks/appState';
import secret from '@/widgets/secret';
import { SecretContext } from '@/widgets/secret/context';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

it('opens standalone settings and persists only the name in Freeter state', async () => {
  const state = createAppState();
  const widget = createWidget(secret, 'demo', 'Secret');
  state.entities.widgetTypes.secret = secret;
  state.entities.widgets.demo = widget;
  const [appStore, ui] = await fixtureAppStore(state);
  const WidgetSettings = createWidgetSettingsComponent({
    Widget: memo(() => <div>Preview</div>),
    useWidgetSettingsViewModel: createWidgetSettingsViewModelHook({
      useAppState: createAppStateHook(ui),
      closeWidgetSettingsUseCase: createCloseWidgetSettingsUseCase({appStore}),
      getWidgetSettingsApiUseCase: jest.fn(),
      saveWidgetSettingsUseCase: createSaveWidgetSettingsUseCase({appStore}),
      updateWidgetCoreSettingsUseCase: createUpdateWidgetCoreSettingsUseCase({appStore})
    })
  });
  const api = {has: jest.fn(), read: jest.fn(async () => undefined), save: jest.fn(), copy: jest.fn(),
    remove: jest.fn(), keyStatus: jest.fn(), reset: jest.fn()};
  createOpenWidgetSettingsUseCase({appStore})('demo', {area: 'shelf'});
  render(<SecretContext.Provider value={api}><WidgetSettings /></SecretContext.Provider>);
  expect(screen.queryByText('Preview')).not.toBeInTheDocument();
  const input = screen.getByLabelText('Secret');
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Name'), {target: {value:'Example'}});
  fireEvent.change(input, {target: {value:'fake-test-token'}});
  expect(JSON.stringify(appStore.get())).not.toContain('fake-test-token');
  fireEvent.click(screen.getByText('Ok'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.save).toHaveBeenCalledWith('demo', 'fake-test-token');
  const persisted = createPersistentAppState(appStore.get());
  expect(persisted.entities.widgets.demo?.coreSettings.name).toBe('Example');
  expect(JSON.stringify(persisted)).not.toContain('fake-test-token');
  expect(mergeAppStateWithPersistentAppState(createAppState(), persisted).ui.palette.widgetTypeIds).toContain('secret');
});
