/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppAInColl } from '@tests/base/state/fixtures/entitiesState';
import { fixtureApps } from '@tests/base/state/fixtures/apps';
import { SharedState, createSharedState } from '@/base/state/shared';
import { fixtureProjectA } from '@tests/base/fixtures/project';
import { fixtureProjectSwitcher } from '@tests/base/state/fixtures/projectSwitcher';

describe('Shared State', () => {
  describe('createSharedState', () => {
    it('should create an empty object, if availableSlices is empty', async () => {
      const state = fixtureAppState({
        entities: {
          apps: {
            ...fixtureAppAInColl()
          }
        },
        ui: {
          apps: fixtureApps({
            appIds: ['SOME-APP-ID']
          })
        }
      });
      const expectRes: Partial<SharedState> = {
      }

      const gotState = createSharedState(state, []);

      expect(gotState).toEqual(expectRes);
    })

    it('should add the apps state slice, if availableSlices has apps', async () => {
      const state = fixtureAppState({
        entities: {
          apps: {
            ...fixtureAppAInColl()
          }
        },
        ui: {
          apps: fixtureApps({
            appIds: ['SOME-APP-ID']
          })
        }
      });
      const expectRes: Partial<SharedState> = {
        apps: {
          appIds: state.ui.apps.appIds,
          apps: state.entities.apps
        }
      }

      const gotState = createSharedState(state, ['apps']);

      expect(gotState).toEqual(expectRes);
    })

    it('should change the activeView slice when the workflow, project, edit mode or open modals change', () => {
      const project = fixtureProjectA({ currentWorkflowId: 'WORKFLOW-1' });
      const state = fixtureAppState({
        entities: { projects: { [project.id]: project } },
        ui: { projectSwitcher: fixtureProjectSwitcher({ currentProjectId: project.id, projectIds: [project.id] }) }
      });
      const view = (s: typeof state) => createSharedState(s, ['activeView']).activeView;
      const base = view(state);
      const otherWorkflow = { ...project, currentWorkflowId: 'WORKFLOW-2' };
      expect(view({...state, entities: {...state.entities, projects: {[project.id]: otherWorkflow}}})).not.toBe(base);
      expect(view({...state, ui: {...state.ui, editMode: !state.ui.editMode}})).not.toBe(base);
      expect(view({...state, ui: {...state.ui, modalScreens: {...state.ui.modalScreens, order: ['widgetSettings']}}})).not.toBe(base);
      expect(view({...state, ui: {...state.ui, projectSwitcher: {...state.ui.projectSwitcher, currentProjectId: 'OTHER'}}})).not.toBe(base);
      expect(view(state)).toBe(base);
    })
  })
})
