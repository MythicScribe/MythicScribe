import ScriptComposer from './ScriptComposer';
import { generateDatasetTypes } from './suite/generateDatasetTypes';
import { writePackageData } from './suite/writePackageData';

const composer = new ScriptComposer({
    callbacks: [generateDatasetTypes, writePackageData],
    name: 'Run Scripts',
});

void composer.run();
