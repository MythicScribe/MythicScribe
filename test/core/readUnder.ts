import * as assert from 'assert';

import { datasetsInUse } from '../../src/core/datasets/datasetsInUse';
import { type FileText, fileTextOf } from '../../src/core/mechanicLine';
import { NodeStore } from '../../src/core/mythicnodes/nodeStore';
import { setSettings } from '../../src/core/settings';
import { defaultSettings } from './defaultSettings';
import { useDatasets } from './useDatasets';

export const skillsFile = 'file:///w/MythicMobs/Skills/a.yml';

/** Call it in a suite: puts the shipped Datasets in use, with each Check as a warning. */
export function useShippedWithChecks() {
    suiteSetup(() => {
        setSettings(defaultSettings({ checkLevel: () => 'warning' }));
        useDatasets({}, { shipped: 'all' });
    });
    suiteTeardown(() => {
        useDatasets();
        setSettings(defaultSettings());
    });
}

/** What the file of {@link readUnder} says. */
interface ReadFile {
    text: string;
    file: FileText;
    /** Each Finding, with the text of its range, which is on one row. */
    findings: { check: string; on: string; message: string }[];
    /** The names of the Links of the metaskill. */
    links: string[];
}

/** Reads a file with one metaskill, `a`, that has these rows under the key. */
export function readUnder(key: string, ...lines: string[]): ReadFile {
    const rows = ['a:', `  ${key}:`, ...lines.map((line) => `  ${line}`)];
    const text = rows.join('\n');
    const store = new NodeStore();
    const fileType = datasetsInUse().fileTypes.getNodeFileType(skillsFile)!;
    store.replaceDocument(skillsFile, fileType, text);
    const findings = store
        .findingsOf(skillsFile)
        .map(({ check, message, range: { start, end } }) => {
            assert.strictEqual(start.line, end.line);
            const on = rows[start.line].substring(start.character, end.character);
            return { check, on, message };
        });
    const links = store.getNode('metaskill', 'a')!.links.map(({ link }) => link.name);
    return { text, file: fileTextOf(text, fileType, store), findings, links };
}
