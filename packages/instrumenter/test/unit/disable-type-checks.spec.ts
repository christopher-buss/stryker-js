import { SourceMap } from 'module';

import { assertions } from '@stryker-mutator/test-helpers';
import { expect } from 'chai';

import { disableTypeChecks, File } from '../../src/index.js';
import { createParser } from '../../src/parsers/index.js';
import { print } from '../../src/printers/index.js';

describe(disableTypeChecks.name, () => {
  describe('with TS or JS AST format', () => {
    it('should prefix the file with `// @ts-nocheck`', async () => {
      const inputFile = { name: 'foo.js', content: 'foo.bar();', mutate: true };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.js',
        content: '// @ts-nocheck\nfoo.bar();',
      });
    });

    describe('with shebang (`#!/usr/bin/env node`)', () => {
      it('should insert `// @ts-nocheck` after the new line', async () => {
        const inputFile = {
          name: 'foo.js',
          content: '#!/usr/bin/env node\nfoo.bar();',
          mutate: true,
        };
        const actual = await disableTypeChecks(inputFile, { plugins: null });
        assertions.expectTextFileEqual(actual, {
          name: 'foo.js',
          content: '#!/usr/bin/env node\n// @ts-nocheck\nfoo.bar();',
        });
      });
      it('should not insert if there is no code', async () => {
        const inputFile = {
          name: 'foo.js',
          content: '#!/usr/bin/env node',
          mutate: true,
        };
        const actual = await disableTypeChecks(inputFile, { plugins: null });
        assertions.expectTextFileEqual(actual, {
          name: 'foo.js',
          content: '#!/usr/bin/env node',
        });
      });
    });

    describe('with jest directive (`@jest-environment`)', () => {
      it('should insert `// @ts-nocheck` after the jest directive', async () => {
        const inputFile = {
          name: 'foo.js',
          content: '/**\n* @jest-environment jsdom\n*/\nfoo.bar();',
          mutate: true,
        };
        const actual = await disableTypeChecks(inputFile, { plugins: null });
        assertions.expectTextFileEqual(actual, {
          name: 'foo.js',
          content:
            '/**\n* @jest-environment jsdom\n*/\n// @ts-nocheck\n\nfoo.bar();',
        });
      });

      it('should insert `// @ts-nocheck` after the jest directive also for the second file (#3583)', async () => {
        const inputFile = {
          name: 'foo.js',
          content: '/**\n* @jest-environment jsdom\n*/\nfoo.bar();',
          mutate: true,
        };
        const inputFile2 = {
          name: 'foo.js',
          content: '/**\n* @jest-environment jsdom\n*/\nfoo.bar();',
          mutate: true,
        };
        await disableTypeChecks(inputFile, { plugins: null });
        const actual = await disableTypeChecks(inputFile2, { plugins: null });
        assertions.expectTextFileEqual(actual, {
          name: 'foo.js',
          content:
            '/**\n* @jest-environment jsdom\n*/\n// @ts-nocheck\n\nfoo.bar();',
        });
      });
    });

    it('should not even parse the file if "@ts-" can\'t be found anywhere in the file (performance optimization)', async () => {
      const inputFile = {
        name: 'foo.js',
        content: 'some garbage that cannot be parsed',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.js',
        content: '// @ts-nocheck\nsome garbage that cannot be parsed',
      });
    });

    it('should remove @ts directives from a JS file', async () => {
      const inputFile = {
        name: 'foo.js',
        content: '// @ts-check\nfoo.bar();',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.js',
        content: '// @ts-nocheck\n// \nfoo.bar();',
      });
    });

    it('should remove @ts directives from a TS file', async () => {
      const inputFile = {
        name: 'foo.ts',
        content: '// @ts-check\nfoo.bar();',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.ts',
        content: '// @ts-nocheck\n// \nfoo.bar();',
      });
    });

    it('should remove @ts directive from single line', async () => {
      await arrangeActAssert(
        'baz();// @ts-check\nfoo.bar();',
        'baz();// \nfoo.bar();',
      );
    });

    it('should not remove @ts comments which occur later on the comment line (since then they are not considered a directive)', async () => {
      await arrangeActAssert(
        '// this should be ignored: @ts-expect-error\nfoo.bar();',
      );
    });

    it('should remove @ts directive from multiline', async () => {
      await arrangeActAssert(
        'baz();/* @ts-expect-error */\nfoo.bar();',
        'baz();/*  */\nfoo.bar();',
      );
    });

    describe('with string', () => {
      it('should not remove @ts directive in double quoted string', async () => {
        await arrangeActAssert('foo.bar("/* @ts-expect-error */")');
      });

      it('should not remove @ts directive in double quoted string after escaped double quote', async () => {
        await arrangeActAssert('foo.bar("foo \\"/* @ts-expect-error */")');
      });

      it('should remove @ts directive after a string', async () => {
        await arrangeActAssert(
          'foo.bar("foo \\" bar "/* @ts-expect-error */,\nbaz.qux())',
          'foo.bar("foo \\" bar "/*  */,\nbaz.qux())',
        );
      });

      it('should not remove @ts directive in single quoted string', async () => {
        await arrangeActAssert("foo.bar('/* @ts-expect-error */')");
      });
    });

    describe('with regex literals', () => {
      it('should not remove @ts directive inside the regex', async () => {
        await arrangeActAssert('const regex = / \\/*@ts-check */');
      });

      it('should remove @ts directives just after a regex', async () => {
        await arrangeActAssert(
          'const regex = / \\/*@ts-check */// @ts-expect-error\nfoo.bar()',
          'const regex = / \\/*@ts-check */// \nfoo.bar()',
        );
      });

      it('should allow escape sequence inside the regex', async () => {
        await arrangeActAssert(
          'const regex = / \\/ /; // @ts-expect-error',
          'const regex = / \\/ /; // ',
        );
      });

      it('should allow `/` inside a character class', async () => {
        await arrangeActAssert(
          'const regex = / [/] /; // @ts-check',
          'const regex = / [/] /; // ',
        );
      });
    });

    describe('with template strings', () => {
      it('should not remove @ts directive inside the literal', async () => {
        await arrangeActAssert('const foo = `/*@ts-check */`');
      });
    });

    async function arrangeActAssert(input: string, expectedOutput = input) {
      const inputFile: File = { name: 'foo.tsx', content: input, mutate: true };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.tsx',
        content: `// @ts-nocheck\n${expectedOutput}`,
      });
    }
  });

  describe('with an inline source map', () => {
    it('should move the mappings after an inserted `// @ts-nocheck`', async () => {
      await arrangeActAssert('foo.bar();\nbaz.qux();', 'baz.qux', {
        line: 1,
        column: 0,
      });
    });

    it('should move the mappings after the shebang', async () => {
      await arrangeActAssert('#!/usr/bin/env node\nfoo.bar();', 'foo.bar', {
        line: 1,
        column: 0,
      });
    });

    it('should move the mappings on the line of a starting comment', async () => {
      await arrangeActAssert(
        '/* @jest-environment jsdom */ foo.bar();',
        'foo.bar',
        {
          line: 0,
          column: 30,
        },
      );
    });

    it('should keep the positions of code after a removed @ts directive', async () => {
      await arrangeActAssert(
        '// @ts-expect-error\nfoo.bar(); /* @ts-ignore */ baz.qux();',
        'baz.qux',
        { line: 1, column: 28 },
      );
    });

    it('should prefix an empty file', async () => {
      const ast = await createParser({ plugins: null })('', 'foo.ts');
      const inputFile: File = {
        name: 'foo.ts',
        content: print(ast),
        mutate: true,
      };

      const actual = await disableTypeChecks(inputFile, { plugins: null });

      expect(actual.content).match(
        /^\/\/ @ts-nocheck\n\n\/\/# sourceMappingURL=/,
      );
    });

    async function arrangeActAssert(
      original: string,
      search: string,
      expectedPosition: { line: number; column: number },
    ) {
      const ast = await createParser({ plugins: null })(original, 'foo.ts');
      const inputFile: File = {
        name: 'foo.ts',
        content: print(ast),
        mutate: true,
      };

      const actual = await disableTypeChecks(inputFile, { plugins: null });

      const [code, map] = actual.content.split(
        '\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,',
      );
      const lines = code.split('\n');
      const line = lines.findIndex((text) => text.includes(search));
      const entry = new SourceMap(
        JSON.parse(
          Buffer.from(map, 'base64').toString('utf8'),
        ) as ConstructorParameters<typeof SourceMap>[0],
      ).findEntry(line, lines[line].indexOf(search));
      expect(code).contains('// @ts-nocheck');
      expect(entry).include({
        originalLine: expectedPosition.line,
        originalColumn: expectedPosition.column,
      });
    }
  });

  describe('with HTML ast format', () => {
    it('should prefix the script tags with `// @ts-nocheck`', async () => {
      const inputFile = {
        name: 'foo.vue',
        content: '<template></template><script>foo.bar();</script>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.vue',
        content:
          '<template></template><script>\n// @ts-nocheck\nfoo.bar();\n</script>',
      });
    });

    it('should remove `// @ts` directives from script tags', async () => {
      const inputFile = {
        name: 'foo.html',
        content:
          '<template></template><script>// @ts-expect-error\nconst foo = "bar"-"baz";</script>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.html',
        content:
          '<template></template><script>\n// @ts-nocheck\n// \nconst foo = "bar"-"baz";\n</script>',
      });
    });

    it('should not remove `// @ts` from the html itself', async () => {
      const inputFile = {
        name: 'foo.vue',
        content: '<template>\n// @ts-expect-error\n</template>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.vue',
        content: '<template>\n// @ts-expect-error\n</template>',
      });
    });
  });

  describe('with Svelte ast format', () => {
    it('should prefix the script tags with `// @ts-nocheck`', async () => {
      const inputFile = {
        name: 'foo.svelte',
        content:
          '<script lang="ts">foo();</script><script context="module">bar();</script>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.svelte',
        content:
          '<script lang="ts">\n// @ts-nocheck\nfoo();\n</script><script context="module">\n// @ts-nocheck\nbar();\n</script>',
      });
    });

    it('should remove `// @ts` directives from script tags', async () => {
      const inputFile = {
        name: 'foo.svelte',
        content:
          '<script>// @ts-expect-error\nconst foo = "bar"-"baz";</script>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.svelte',
        content:
          '<script>\n// @ts-nocheck\n// \nconst foo = "bar"-"baz";\n</script>',
      });
    });

    it('should not remove `// @ts` from the html itself', async () => {
      const inputFile = {
        name: 'foo.svelte',
        content: '<template>\n// @ts-expect-error\n</template>',
        mutate: true,
      };
      const actual = await disableTypeChecks(inputFile, { plugins: null });
      assertions.expectTextFileEqual(actual, {
        name: 'foo.svelte',
        content: '<template>\n// @ts-expect-error\n</template>',
      });
    });
  });

  describe('with unsupported AST format', () => {
    it('should silently ignore the file', async () => {
      const expectedFile = {
        content: '# Readme',
        name: 'readme.md',
        mutate: true,
      };
      const actualFile = await disableTypeChecks(expectedFile, {
        plugins: null,
      });
      expect(actualFile).eq(expectedFile);
    });
  });
});
