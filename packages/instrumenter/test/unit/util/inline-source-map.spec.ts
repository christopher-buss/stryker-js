import { expect } from 'chai';

import {
  appendInlineSourceMap,
  hasInlineSourceMap,
  insertIntoMappedCode,
} from '../../../src/util/inline-source-map.js';

const prefix =
  '//# sourceMappingURL=data:application/json;charset=utf-8;base64,';

function mapOf(content: string) {
  return JSON.parse(
    Buffer.from(content.split(`\n${prefix}`)[1], 'base64').toString('utf8'),
  );
}

describe('inline-source-map', () => {
  describe(insertIntoMappedCode.name, () => {
    it('should move a mapping far past the inserted line break', () => {
      const content = appendInlineSourceMap('foo;                    bar;', {
        version: 3,
        sources: ['a.js'],
        names: [],
        mappings: 'AAAA,wBAAwB',
      });

      const actual = insertIntoMappedCode(content, 4, '\n');

      expect(actual.split(`\n${prefix}`)[0]).eq(
        'foo;\n                    bar;',
      );
      expect(mapOf(actual).mappings).eq('AAAA;oBAAwB');
    });

    it('should leave a source map comment alone that is not on the last line', () => {
      const content = `foo;\n${prefix}${Buffer.from('{"version":3,"mappings":"AAAA"}').toString('base64')}\n//# sourceURL=foo.js\n`;

      const actual = insertIntoMappedCode(content, 0, '// @ts-nocheck\n');

      expect(actual).eq(`// @ts-nocheck\n${content}`);
    });

    it('should leave a source map alone that has no mappings', () => {
      const content = `foo;\n${prefix}${Buffer.from('{"version":3,"sections":[]}').toString('base64')}`;

      const actual = insertIntoMappedCode(content, 0, '// @ts-nocheck\n');

      expect(actual).eq(`// @ts-nocheck\n${content}`);
    });

    it('should leave a source map comment alone that holds no JSON', () => {
      const content = `foo;\n${prefix}Zm9v`;

      const actual = insertIntoMappedCode(content, 0, '// @ts-nocheck\n');

      expect(actual).eq(`// @ts-nocheck\n${content}`);
    });
  });

  describe(hasInlineSourceMap.name, () => {
    it('should not find a source map comment inside the code', () => {
      expect(hasInlineSourceMap(`const text = \`\n${prefix}e30=\`;\nfoo();`))
        .false;
    });
  });
});
