import './settings-panel.css';
import { useSettings } from '@get-bb/plugin-sdk/app';
import { SourcePicker } from './SourcePicker';

export function BoardSettings() {
  const {values} = useSettings();
  return <div className="sdp sdp-settings"><SourcePicker settingsOnly showRussian={values?.showRussian === true} /></div>;
}
