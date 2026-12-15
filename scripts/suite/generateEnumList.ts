import * as fs from 'fs';
import * as path from 'path';

import { formatEnums } from '../../src/core/datasets/enumSources';
import { type Enum } from '../../src/core/datasets/types/Enum';
import { readBundledCopy } from './publishedDatasets';

interface enumInfo {
    id: string;
    type: EnumType;
}

enum EnumType {
    /** The same values in every Minecraft version. */
    Static = 'Static',
    /** A value of it is not the same in every Minecraft version. */
    Volatile = 'Volatile',
    /** Made of parts. */
    Composed = 'Composed',
    /** Built in code to a format: `boolean`, `color`, `rgbcolor`. */
    Format = 'Format',
}

function typeOf({ parts, values }: Enum): EnumType {
    if (parts) {
        return EnumType.Composed;
    }
    const isVolatile = Object.values(values ?? {}).some(
        (value) => Array.isArray(value) || value.versions
    );
    return isVolatile ? EnumType.Volatile : EnumType.Static;
}

export function generateEnumList() {
    console.log('Generating enum list...');
    const ofDatasets = Object.entries(readBundledCopy().enums).map(([name, dataset]) => ({
        id: name,
        type: typeOf(dataset),
    }));
    const ofCode = Object.values(formatEnums).map((id) => ({ id, type: EnumType.Format }));
    const enums: enumInfo[] = Object.values(EnumType).flatMap((type) =>
        [...ofDatasets, ...ofCode].filter((value) => value.type === type)
    );

    const outputPath = path.join(__dirname, '../../generated/enumList/enumList');
    const outputPath_md = outputPath + '.md';
    const outputPath_json = outputPath + '.json';
    const outputPath_txt = outputPath + '.txt';

    const mdFileContent = enums
        .map((value) => `# \`${value.id}\`\n### Type: \`${value.type}\``)
        .join('\n\n');

    fs.mkdirSync(path.dirname(outputPath_md), { recursive: true });
    fs.writeFileSync(outputPath_md, mdFileContent, 'utf8');
    fs.writeFileSync(outputPath_json, JSON.stringify(enums, null, 2), 'utf8');
    fs.writeFileSync(outputPath_txt, enums.map((value) => value.id).join('\n'), 'utf8');

    console.log(`Generated a list containing ${enums.length} enums.`);
}
