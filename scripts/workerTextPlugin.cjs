/* eslint-disable @typescript-eslint/no-var-requires */
const path = require('path');

const esbuild = require('esbuild');

/**
 * Makes `import text from './worker.js?text'` the text of that file, bundled by itself. VS Code's
 * webviews start a Web Worker only from a `blob:` or a `data:` URI, so the page carries its own.
 *
 * @type {import('esbuild').Plugin}
 */
module.exports.workerTextPlugin = {
    name: 'worker-text',
    setup(build) {
        build.onResolve({ filter: /\?text$/ }, ({ path: file, resolveDir }) => ({
            path: path.resolve(resolveDir, file.slice(0, -'?text'.length)),
            namespace: 'worker-text',
        }));
        build.onLoad({ filter: /.*/, namespace: 'worker-text' }, async ({ path: file }) => {
            const { outputFiles, metafile } = await esbuild.build({
                entryPoints: [file],
                absWorkingDir: path.resolve(__dirname, '..'),
                bundle: true,
                format: 'iife',
                legalComments: 'eof',
                metafile: true,
                minify: build.initialOptions.minify,
                platform: 'browser',
                write: false,
            });
            return {
                contents: outputFiles[0].text,
                loader: 'text',
                watchFiles: Object.keys(metafile.inputs).map((input) =>
                    path.resolve(__dirname, '..', input)
                ),
            };
        });
    },
};
