import { PLUGIN_ID } from './read'

// A starter panel reads the source it's offered on. The panel launcher moves only that source onto the
// workspace the person picked, so a starter that read another plugin's source would read the whole Node.

export type Column = { id: string; label: string; type: 'text' | 'enum' | 'number' | 'datetime'; unit?: string }

export function starterPlan(sourceId: string, label: string, title: string, columns: Column[], rest: Record<string, unknown>) {
  return {
    version: 2,
    title,
    time: { zone: 'UTC', mode: 'viewer', weekStart: 'monday' },
    sources: [
      {
        id: sourceId,
        label,
        role: 'primary',
        reference: {
          kind: 'inline',
          bindings: {},
          content: {
            name: label,
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            sourceParameters: {},
            query: { source: { pluginId: PLUGIN_ID, sourceId }, scope: { parameters: {} }, sort: [] },
          },
        },
      },
    ],
    columns: columns.map(({ id, label: columnLabel, type, unit }) => ({
      id,
      label: columnLabel,
      type,
      bind: { [sourceId]: { field: `/${id}` } },
      ...(unit ? { unit } : {}),
    })),
    ...rest,
  }
}
