import * as assert from 'assert';

import { getFileRegex } from '../../../src/core/fileTypes';
import { setLogger } from '../../../src/core/log';
import { setSettings } from '../../../src/core/settings';
import { defaultSettings } from '../defaultSettings';
import { quiet } from '../quietLogger';
import { shippedFileTypes } from '../shippedDatasets';
import { useDatasets } from '../useDatasets';
import { datasetsInUse } from '../../../src/core/datasets/datasetsInUse';

suite('File types', () => {
    /** The types whose regex a path matches. */
    function typesOf(path: string): string[] {
        return Object.entries(shippedFileTypes())
            .filter(([, type]) => new RegExp(getFileRegex(type)).test(path))
            .map(([name]) => name);
    }

    test('a file in the folder of a type', () => {
        assert.deepStrictEqual(typesOf('/MythicMobs/Mobs/boss.yml'), ['mob']);
        assert.deepStrictEqual(typesOf('/MythicMobs/packs/x/droptables/a.yml'), ['droptable']);
        assert.deepStrictEqual(typesOf('C:\\MythicMobs\\RandomSpawns\\a.yml'), ['randomspawn']);
    });

    test('the one file of a type', () => {
        assert.deepStrictEqual(typesOf('/MythicMobs/stats.yml'), ['stat']);
        assert.deepStrictEqual(typesOf('/MythicMobs/config/config-mobs.yml'), ['config-mobs']);
        assert.deepStrictEqual(typesOf('C:\\MythicMobs\\config\\config-rpg.yml'), ['config-rpg']);
        assert.deepStrictEqual(typesOf('/MythicMobs/mystats.yml'), []);
        assert.deepStrictEqual(typesOf('/MythicMobs/stats.yml.bak'), []);
    });

    test('a file that says its type in its name', () => {
        assert.deepStrictEqual(typesOf('/MythicMobs/Files/boss.mob.yml'), ['mob']);
        assert.deepStrictEqual(typesOf('/MythicMobs/files/boss.Mob.yml'), ['mob']);
        assert.deepStrictEqual(typesOf('/MythicMobs/Files/boss.yml'), []);
        assert.deepStrictEqual(typesOf('/MythicMobs/boss.mob.yml'), []);
    });

    test('a folder, a file and an identifier are names, whatever characters they have', () => {
        const about = { title: 'Zzz', plugin: 'Zzz' };
        const matches = (type: object, path: string) =>
            new RegExp(getFileRegex({ ...about, ...type })).test(path);
        assert.ok(matches({ folder: 'Q(1)' }, '/MythicMobs/q(1)/a.yml'));
        assert.ok(matches({ folder: 'My.Quests+' }, '/MythicMobs/My.Quests+/a.yml'));
        assert.ok(!matches({ folder: 'My.Quests' }, '/MythicMobs/MyxQuests/a.yml'));
        assert.ok(matches({ file: 'con[fig]/a.b.yml' }, '/MythicMobs/con[fig]/a.b.yml'));
        assert.ok(!matches({ file: 'a.b.yml' }, '/MythicMobs/axb.yml'));
        assert.ok(matches({ identifiers: ['c++'] }, '/MythicMobs/Files/x.C++.yml'));
    });

    test('a nested folder, with the separators of any platform and its words in either case', () => {
        const regex = new RegExp(
            getFileRegex({ title: 'Zzz', plugin: 'Zzz', folder: 'Scripts/triggers' })
        );
        assert.match('C:\\MythicMobs\\Scripts\\triggers\\x.yml', regex);
        assert.match('/MythicMobs/Scripts/triggers/x.yml', regex);
        assert.match('/MythicMobs/Scripts/Triggers/x.yml', regex);
        assert.match('/MythicMobs/scripts/triggers/x.yml', regex);
        assert.doesNotMatch('/MythicMobs/Scripts/x.yml', regex);
        assert.doesNotMatch('/MythicMobs/Scripts/old/triggers/x.yml', regex);
    });

    suite('with a pattern of the settings that is no regex', () => {
        const mobs = 'file:///w/MythicMobs/Mobs/a.yml';
        const skills = 'file:///w/MythicMobs/Skills/a.yml';
        let warnings: string[] = [];

        /** Uses the settings with this pattern in place of the one of the name. */
        function usePattern(of: string, pattern: string): void {
            const settings = defaultSettings();
            warnings = [];
            setLogger({ ...quiet, warn: (message) => warnings.push(message) });
            setSettings({
                ...settings,
                fileRegex: (name) => (name === of ? pattern : settings.fileRegex(name)),
            });
        }

        suiteSetup(() => useDatasets({}, { shipped: ['fileTypes'] }));
        teardown(() => {
            setLogger(quiet);
            setSettings(defaultSettings());
        });

        test('a file type has the pattern of the data, and the others theirs, and the log names it once', () => {
            usePattern('Mob', 'Mobs(');

            assert.strictEqual(datasetsInUse().fileTypes.getFileType(mobs)?.key, 'mob');
            assert.strictEqual(datasetsInUse().fileTypes.getFileType(skills)?.key, 'metaskill');
            assert.strictEqual(warnings.length, 1, warnings.join('\n'));
            assert.ok(warnings[0].includes('`Mob`'), warnings[0]);
            assert.ok(warnings[0].includes('Mobs('), warnings[0]);
        });

        test('no folder is the MythicMobs folder, and the log says so', () => {
            usePattern('MythicMobs', 'Mythic(');

            assert.strictEqual(datasetsInUse().fileTypes.isMythicFile(mobs), false);
            assert.strictEqual(datasetsInUse().fileTypes.isMythicFile(skills), false);
            assert.strictEqual(warnings.length, 1, warnings.join('\n'));
        });
    });

    test('no two types share a name', () => {
        const titles = Object.values(shippedFileTypes()).map(({ title }) => title);
        assert.strictEqual(new Set(titles).size, titles.length);
    });
});
