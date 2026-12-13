import { ReactComponent, SettingsEditorReactComponentProps, WidgetReactComponentProps, WidgetType } from '@/widgets/appModules';
import { SecretSettings } from './settings';
import { SecretWidget } from './widget';
import icon from './lock.svg';

const widgetComp: ReactComponent<WidgetReactComponentProps> = {
  type: 'react',
  Comp: ({id, widgetApi, sharedState, env}: WidgetReactComponentProps) => env.isPreview ? null :
    <SecretWidget id={id} activeView={sharedState.activeView ?? ''} update={widgetApi.updateActionBar}/>
};

const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps> = {
  type: 'react',
  Comp: ({screen}: SettingsEditorReactComponentProps) => screen ? <SecretSettings {...screen}/> : null
};

const secret: WidgetType = {
  id: 'secret',
  name: 'Secret',
  icon,
  description: 'Store a password, token or API key locally and copy it with one click.',
  minSize: {w: 2, h: 2},
  createSettingsState: () => ({}),
  requiresState: ['activeView'],
  standaloneSettings: true,
  widgetComp,
  settingsEditorComp
};
export default secret;
