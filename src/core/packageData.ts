export const DatasetSource = ['Local', 'GitHub'] as const;
export type DatasetSource = (typeof DatasetSource)[number];

export const attributeAliasUsedInCompletions = ['main', 'shorter', 'longer'] as const;
export type attributeAliasUsedInCompletions = (typeof attributeAliasUsedInCompletions)[number];

export const CustomDatasetElementType = [
    'Bundle',
    'Enum',
    'Mechanic',
    'Condition',
    'Trigger',
    'Targeter',
    'AIGoal',
    'AITarget',
    'ConsumeEffect',
] as const;
export type CustomDatasetElementType = (typeof CustomDatasetElementType)[number];

export const CustomDatasetSource = ['File', 'Link'] as const;
export type CustomDatasetSource = (typeof CustomDatasetSource)[number];

export const LogLevel = ['error', 'warn', 'info', 'debug', 'trace'] as const;
export type LogLevel = (typeof LogLevel)[number];

/** The Checks: each kind of Finding that the user can set a level for (`checks.ts`). */
export const Check = [
    'duplicate-template',
    'duplicate-entry',
    'duplicate-key',
    'missing-node',
    'name-case',
    'unknown-name',
    'disabled-plugin-name',
    'duplicate-attribute',
    'dropped-text',
    'style',
] as const;
export type Check = (typeof Check)[number];

/** What each Check reports, as the `MythicScribe.checks` setting and the completions of a line comment say it. */
export const checkDescriptions: Record<Check, string> = {
    'duplicate-template': 'A template given twice in one config.',
    'duplicate-entry':
        "The same name twice in a list that must be unique, such as a stat's `TriggerStats`.",
    'duplicate-key':
        'A key written twice in the same section, such as two `Options` in one mob, or two mobs of one name in a file. Also one that differs from another only in capital letters and is not read, such as `skills` beside `Skills`.',
    'missing-node': 'A name of a mob, item, metaskill, template or the like that no file defines.',
    'name-case':
        'A name written with other capital letters than where it is defined, of a kind whose plugin ignores them, such as a reagent. `information` is suggested: the name works.',
    'unknown-name':
        'A name on a mechanic line that no dataset knows. `warning` is suggested: MythicMobs rejects an unknown mechanic.',
    'disabled-plugin-name':
        'A name on a mechanic line that only a plugin disabled in `MythicScribe.enabledPlugins` knows. `information` is suggested: you chose to disable the plugin.',
    'duplicate-attribute':
        'An attribute written twice in the same braces on a mechanic line, by one name or by two of its aliases, such as `m` in `message{m=a;m=b}`. `warning` is suggested: MythicMobs uses only one of them.',
    'dropped-text':
        'A part of a line that MythicMobs drops with no error, such as the targeter after a `(` with no `)` or after a quote with no partner. `warning` is suggested: the line does less than it says.',
    style: 'A spelling that MythicMobs accepts but that is bad practice, such as a `-` with no space after it. `information` is suggested: the line works.',
};

/** The levels of a Check, from none to the highest. */
export const CheckLevel = ['off', 'information', 'warning', 'error'] as const;
export type CheckLevel = (typeof CheckLevel)[number];

/** The level of each Check when the user sets none: every Check is on. */
export const defaultCheckLevels: Record<Check, CheckLevel> = {
    'duplicate-template': 'warning',
    'duplicate-entry': 'warning',
    'duplicate-key': 'warning',
    'missing-node': 'warning',
    'name-case': 'information',
    'unknown-name': 'warning',
    'disabled-plugin-name': 'information',
    'duplicate-attribute': 'warning',
    'dropped-text': 'warning',
    style: 'information',
};

/** A kind of mark that `MythicScribe.decorationOptions` turns on, by its name there. */
export type DecorationKind = 'delayTracking' | 'createMetaskillDocumentation';

/**
 * The endings of the files that VS Code checks against the schemas for authors, by `jsonValidation`
 * in package.json: a Custom dataset's and a Bundle's.
 */
export const CUSTOM_DATASET_ENDING = '.mythicdatasets.json';
export const BUNDLE_ENDING = '.mythicbundle.json';
