/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { IdGenerator } from '@/application/interfaces/idGenerator';
import { CloneWidgetLayoutItemSubCase } from '@/application/useCases/workflow/subs/cloneWidgetLayoutItem';
import { WorkflowEntityDeps } from '@/base/state/entities';
import { Widget } from '@/base/widget';
import { WidgetLayoutItem } from '@/base/widgetLayout';
import { Workflow } from '@/base/workflow';

type Deps = {
  cloneWidgetLayoutItemSubCase: CloneWidgetLayoutItemSubCase;
  idGenerator: IdGenerator;
  removeSecret?: (id: string) => Promise<void>;
}
export function createCloneWorkflowSubCase({
  cloneWidgetLayoutItemSubCase,
  idGenerator,
  removeSecret,
}: Deps) {
  async function subCase(
    workflow: Workflow,
    deps: WorkflowEntityDeps,
    copiedSecrets: string[] = []
  ): Promise<[newWorkflow: Workflow, newWidgets: Widget[]]> {
    const newWidgets: Widget[] = [];
    const newWgtLayout: WidgetLayoutItem[] = [];
    try {
      for (const item of workflow.layout) {
        const [layoutItem, widget] = await cloneWidgetLayoutItemSubCase(item, deps);
        if (!layoutItem || !widget) {
          continue;
        }
        if (widget.type === 'secret') {
          copiedSecrets.push(widget.id);
        }
        newWidgets.push(widget);
        newWgtLayout.push(layoutItem);
      }
    } catch (error) {
      if (removeSecret) {
        const results = await Promise.allSettled(copiedSecrets.map(id => removeSecret(id)));
        if (results.some(result => result.status === 'rejected')) {
          console.warn('Could not remove all incomplete secret copies.');
        }
      }
      throw error;
    }
    const newWorkflow: Workflow = {
      ...workflow,
      id: idGenerator(),
      layout: newWgtLayout
    }

    return [newWorkflow, newWidgets];
  }

  return subCase;
}

export type CloneWorkflowSubCase = ReturnType<typeof createCloneWorkflowSubCase>;
