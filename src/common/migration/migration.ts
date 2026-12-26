import * as vscode from 'vscode';

import { Check, type CheckLevel } from '../../core/packageData';
import { getLogger } from '../providers/loggerProvider';

export async function migrateConfiguration(
    oldKey: string,
    newkey: string,
    newProperty: string,
    scope: vscode.ConfigurationTarget
) {
    const config = vscode.workspace.getConfiguration('MythicScribe');
    const inspected = config.inspect(oldKey);

    if (!inspected) {
        return;
    }
    const inspectTarget =
        scope === vscode.ConfigurationTarget.Global ? 'globalValue' : 'workspaceValue';
    await updateScope(inspected[inspectTarget], scope);

    async function updateScope(value: unknown, target: vscode.ConfigurationTarget) {
        if (value !== undefined) {
            const fileRegex: { [key: string]: unknown } = config.get(newkey) || {};

            fileRegex[newProperty] = value;

            await config.update(newkey, fileRegex, target);
            await config.update(oldKey, undefined, target);

            getLogger().info(`Migrated ${oldKey} to ${newkey}`);
        }
    }
}

export async function changeCustomDatasetsSource(
    key: string = 'customDatasets',
    old: RegExp | string,
    replacement: string
) {
    const config = vscode.workspace.getConfiguration('MythicScribe');
    const inspected = config.inspect(key);

    if (!inspected) {
        return;
    }

    await updateScope(inspected.globalValue, vscode.ConfigurationTarget.Global);
    await updateScope(inspected.workspaceValue, vscode.ConfigurationTarget.Workspace);

    async function updateScope(value: unknown, target: vscode.ConfigurationTarget) {
        if (Array.isArray(value)) {
            const updatedValue = value.map((entry) => {
                if (entry && typeof entry === 'object' && 'source' in entry) {
                    return { ...entry, source: (entry.source as string).replace(old, replacement) };
                }
                return entry;
            });

            await config.update(key, updatedValue, target);
        }
    }
}

/** The Checks that `diagnosticsPolicy.enabled` turned on, before each Check had a level. */
const checksOfDiagnosticsPolicy: Check[] = [
    'duplicate-template',
    'duplicate-entry',
    'missing-node',
];

/** The levels that stand for a value of `diagnosticsPolicy.enabled`: off is off for every Check. */
function levelsOfPolicy(enabled: unknown): Partial<Record<Check, CheckLevel>> | undefined {
    if (enabled === true) {
        return Object.fromEntries(checksOfDiagnosticsPolicy.map((check) => [check, 'warning']));
    }
    if (enabled === false) {
        return Object.fromEntries(Check.map((check) => [check, 'off']));
    }
    return undefined;
}

/**
 * Replaces `diagnosticsPolicy` in a scope that sets it: `enabled: true` sets the Checks it turned
 * on to `"warning"`, and `enabled: false` sets every Check to `"off"`, those made since too: who
 * wrote it wants no diagnostics, and each Check is on by default. A level that `checks` already
 * gives there stays. Then `diagnosticsPolicy` goes. Since 1.7.0 it was `{ enabled: false }` by
 * default, which sets nothing.
 */
export async function migrateDiagnosticsPolicy(scope: vscode.ConfigurationTarget) {
    const config = vscode.workspace.getConfiguration('MythicScribe');
    const valueIn = scope === vscode.ConfigurationTarget.Global ? 'globalValue' : 'workspaceValue';
    const policy = config.inspect<{ enabled?: unknown }>('diagnosticsPolicy')?.[valueIn];
    if (policy === undefined) {
        return;
    }
    const levels = levelsOfPolicy(policy?.enabled);
    if (levels) {
        const checks = config.inspect<Partial<Record<Check, CheckLevel>>>('checks')?.[valueIn];
        await config.update('checks', { ...levels, ...checks }, scope);
    }
    await config.update('diagnosticsPolicy', undefined, scope);
    // Written with a dot, it is a key of its own: left there, it would be migrated at every start.
    await config.update('diagnosticsPolicy.enabled', undefined, scope);
    getLogger().info('Migrated diagnosticsPolicy to checks');
}

async function doVersionSpecificMigrations(scope: vscode.ConfigurationTarget) {
    getLogger().debug('Running version specific migrations for', scope.toString());
    await migrateDiagnosticsPolicy(scope);
    // await Promise.all([
    //     migrateConfiguration('regexForMythicmobsFile', 'fileRegex', 'MythicMobs', scope),
    //     migrateConfiguration('regexForMobFile', 'fileRegex', 'Mob', scope),
    //     migrateConfiguration('regexForItemFile', 'fileRegex', 'Item', scope),
    //     migrateConfiguration('regexForMetaskillFile', 'fileRegex', 'Metaskill', scope),
    // ]);
}

/**
 * Migrates the user's settings, then the workspace's, at every start: with no old setting left, it
 * changes nothing. A scope whose settings cannot be written, as while its settings.json has unsaved
 * changes, is logged, and the next start tries it again.
 */
export async function runMigrations(): Promise<void> {
    const { Global, Workspace } = vscode.ConfigurationTarget;
    for (const scope of [Global, Workspace]) {
        try {
            await doVersionSpecificMigrations(scope);
        } catch (error) {
            getLogger().error(error, 'Error while migrating the settings');
        }
    }
}
