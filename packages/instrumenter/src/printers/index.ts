import path from 'path';

import generate from '@babel/generator';

import { Ast, AstFormat, ScriptAst } from '../syntax/index.js';
import { appendInlineSourceMap } from '../util/index.js';

import { print as htmlPrint } from './html-printer.js';
import { print as jsPrint } from './js-printer.js';
import { print as tsPrint } from './ts-printer.js';
import { print as sveltePrint } from './svelte-printer.js';

export type Printer<T extends Ast> = (
  file: T,
  context: PrinterContext,
) => string;

export interface PrinterContext {
  print: Printer<Ast>;
}

/**
 * Prints the file. A JS or TS file ends with an inline source map to its original content.
 */
export function print(file: Ast): string {
  switch (file.format) {
    case AstFormat.JS:
    case AstFormat.TS:
    case AstFormat.Tsx:
      return printWithSourceMap(file);
    default:
      return printWithoutSourceMap(file);
  }
}

function printWithoutSourceMap(file: Ast): string {
  const context: PrinterContext = {
    print: printWithoutSourceMap,
  };
  switch (file.format) {
    case AstFormat.JS:
      return jsPrint(file, context);
    case AstFormat.TS:
      return tsPrint(file, context);
    case AstFormat.Tsx:
      return tsPrint(file, context);
    case AstFormat.Html:
      return htmlPrint(file, context);
    case AstFormat.Svelte:
      return sveltePrint(file, context);
  }
}

function printWithSourceMap(file: ScriptAst): string {
  const { code, map } = generate(
    file.root,
    { sourceMaps: true },
    { [path.basename(file.originFileName)]: file.rawContent },
  );
  return appendInlineSourceMap(code, map!);
}
