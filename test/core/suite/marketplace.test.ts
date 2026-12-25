import * as assert from 'assert';

import {
    marketplaceHas,
    type VersionState,
    versionState,
    waitUntilLive,
} from '../../../scripts/marketplace';

/** An answer of the Marketplace, cut down to what a version's state is read from. */
const answer = (versions: unknown) => ({ results: [{ extensions: [{ versions }] }] });

const VERSIONS = [
    { version: '1.7.1050', flags: 'none', lastUpdated: '2026-12-25T06:00:00.000Z' },
    { version: '1.7.8', flags: 'validated', lastUpdated: '2025-07-01T17:40:33.017Z' },
];

/** A stand-in for `fetch` whose server gives this answer. */
const server =
    (body: unknown, status = 200): typeof fetch =>
    async () =>
        new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

// What the Marketplace says of a version of the extension, signed out. The answers have the shape
// of those it gave on 2026-12-25.
suite('The state of a version on the Marketplace', () => {
    test('is live when the Marketplace lists it as validated', async () => {
        assert.strictEqual(await versionState('1.7.8', server(answer(VERSIONS))), 'live');
    });

    test('is not validated when the Marketplace lists it without that mark', async () => {
        const state = await versionState('1.7.1050', server(answer(VERSIONS)));
        assert.strictEqual(state, 'not validated');
    });

    test('is missing when it is not listed, also when a listed one starts with it', async () => {
        assert.strictEqual(await versionState('1.8.0', server(answer(VERSIONS))), 'missing');
        assert.strictEqual(await versionState('1.7.1', server(answer(VERSIONS))), 'missing');
    });

    test('is asked for the extension of package.json, with all its versions', async () => {
        const requests: { url: unknown; body: unknown }[] = [];
        await versionState('1.7.8', async (url, init) => {
            requests.push({ url, body: JSON.parse(init?.body as string) });
            return new Response(JSON.stringify(answer(VERSIONS)));
        });
        assert.deepStrictEqual(requests, [
            {
                url: 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery',
                body: {
                    filters: [
                        {
                            criteria: [{ filterType: 7, value: 'Lxlp.mythicscribe' }],
                            pageNumber: 1,
                            pageSize: 1,
                        },
                    ],
                    flags: 1,
                },
            },
        ]);
    });

    const unreadable: Record<string, typeof fetch> = {
        'an error page': server('<html>Service Unavailable</html>', 503),
        'an error with a readable body': server(answer(VERSIONS), 500),
        'a page that is not JSON': server('<html></html>'),
        'the JSON null': server('null'),
        'no result, as for a malformed request': server({ results: [] }),
        'no extension, though the extension exists': server({ results: [{ extensions: [] }] }),
        'an extension with no versions': server(answer([])),
        'versions of another shape': server(answer([{ name: '1.7.8' }])),
        'no answer at all': async () => {
            throw new TypeError('fetch failed');
        },
    };
    for (const [name, answers] of Object.entries(unreadable)) {
        test(`cannot be read from ${name}`, async () => {
            for (const version of ['1.7.8', '1.8.0']) {
                await assert.rejects(versionState(version, answers), /Cannot read the Marketplace/);
            }
        });
    }
});

suite('Whether the Marketplace has a version', () => {
    /** Asks with these answers, one for each time, on a clock that only the pauses move. */
    async function has(answers: (VersionState | Error)[]) {
        let seconds = 0;
        const askedAt: number[] = [];
        const outcome = await marketplaceHas('1.8.1050', {
            ask: async () => {
                const state = answers[askedAt.length];
                askedAt.push(seconds);
                if (state instanceof Error) {
                    throw state;
                }
                return state;
            },
            pause: async (milliseconds) => {
                seconds += milliseconds / 1000;
            },
            print: () => {},
        }).catch((error: Error) => error.message);
        return { outcome, askedAt };
    }

    test('is yes at the first answer that lists it', async () => {
        assert.deepStrictEqual(await has(['live']), { outcome: true, askedAt: [0] });
    });

    test('is yes when it is not validated: vsce refuses to publish it again', async () => {
        assert.deepStrictEqual(await has(['not validated']), { outcome: true, askedAt: [0] });
    });

    test('is yes when the answers before were old ones', async () => {
        const { outcome } = await has(['missing', 'missing', 'missing', 'missing', 'live']);
        assert.strictEqual(outcome, true);
    });

    test('is no when five answers, a few seconds apart, do not list it', async () => {
        const { outcome, askedAt } = await has(Array(5).fill('missing'));
        assert.strictEqual(outcome, false);
        assert.deepStrictEqual(askedAt, [0, 5, 10, 15, 20]);
    });

    test('stops at an answer that cannot be read', async () => {
        const unread = new Error('Cannot read the Marketplace: the server answered 503');
        assert.strictEqual((await has([unread])).outcome, unread.message);
        assert.strictEqual((await has(['missing', unread])).outcome, unread.message);
    });
});

suite('Waiting until a version is live on the Marketplace', () => {
    const MINUTE = 60_000;

    /** Waits on a clock that only the pauses move, with an answer for each minute. */
    async function wait(answers: (minute: number) => VersionState | Error) {
        let now = 0;
        const asked: number[] = [];
        const lines: string[] = [];
        const outcome = await waitUntilLive('1.8.0', {
            ask: async () => {
                asked.push(now / MINUTE);
                const state = answers(now / MINUTE);
                if (state instanceof Error) {
                    throw state;
                }
                return state;
            },
            now: () => now,
            pause: async (milliseconds) => {
                now += milliseconds;
            },
            print: (line) => lines.push(line),
        }).then(
            () => 'live',
            (error: Error) => error.message
        );
        return { outcome, lastAsked: asked.at(-1), lines };
    }

    test('ends at the first answer that says so', async () => {
        const { outcome, lastAsked } = await wait((minute) =>
            minute < 7 ? 'not validated' : 'live'
        );
        assert.strictEqual(outcome, 'live');
        assert.strictEqual(lastAsked, 7);
    });

    test('goes on after an answer that it cannot read, and after an old one', async () => {
        const answers = ['missing', 'not validated', new Error('503'), 'missing', 'live'] as const;
        const { outcome, lines } = await wait((minute) => answers[minute]);
        assert.strictEqual(outcome, 'live');
        assert.match(lines.join('\n'), /503/);
    });

    test('asks for 90 minutes, then gives up', async () => {
        const { outcome, lastAsked } = await wait(() => 'not validated');
        assert.match(outcome, /1\.8\.0 is not live after 90 minutes/);
        assert.strictEqual(lastAsked, 90);
    });

    test('takes the answer of the 90th minute', async () => {
        const { outcome } = await wait((minute) => (minute < 90 ? 'missing' : 'live'));
        assert.strictEqual(outcome, 'live');
    });

    test('says to wait again when the Marketplace has the version, not validated', async () => {
        const { outcome } = await wait(() => 'not validated');
        assert.match(outcome, /has it, but has not validated it.*"Re-run failed jobs"/);
        assert.doesNotMatch(outcome, /publish job/);
    });

    test('says so too when the last answer is an old one', async () => {
        const { outcome } = await wait((minute) => (minute < 90 ? 'not validated' : 'missing'));
        assert.match(outcome, /has it, but has not validated it/);
    });

    test('says to publish again when the Marketplace never listed the version', async () => {
        const { outcome } = await wait(() => 'missing');
        assert.match(outcome, /never listed it.*publish job/);
    });

    test('says why when no answer could be read', async () => {
        const { outcome } = await wait(() => new Error('the server answered 503'));
        assert.match(outcome, /the server answered 503.*"Re-run failed jobs"/);
    });
});
