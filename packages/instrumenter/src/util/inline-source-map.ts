const inlineSourceMapPrefix =
  '//# sourceMappingURL=data:application/json;charset=utf-8;base64,';
const base64Digits =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export interface RawSourceMap {
  mappings: string;
  [key: string]: unknown;
}

export function appendInlineSourceMap(code: string, map: object): string {
  return `${code}\n${inlineSourceMapPrefix}${Buffer.from(JSON.stringify(map)).toString('base64')}`;
}

function splitInlineSourceMap(
  content: string,
): { code: string; map: RawSourceMap } | undefined {
  const index = content.lastIndexOf(`\n${inlineSourceMapPrefix}`);
  if (index === -1) {
    return undefined;
  }
  return {
    code: content.slice(0, index),
    map: JSON.parse(
      Buffer.from(
        content.slice(index + 1 + inlineSourceMapPrefix.length),
        'base64',
      ).toString('utf8'),
    ) as RawSourceMap,
  };
}

export function hasInlineSourceMap(content: string): boolean {
  return splitInlineSourceMap(content) !== undefined;
}

/**
 * Inserts text into code that ends with an inline source map, and moves the mappings after it.
 */
export function insertIntoMappedCode(
  content: string,
  offset: number,
  text: string,
): string {
  const split = splitInlineSourceMap(content);
  if (!split) {
    return `${content.slice(0, offset)}${text}${content.slice(offset)}`;
  }
  const { code, map } = split;
  const before = code.slice(0, offset);
  const line = before.split('\n').length - 1;
  const column = offset - (before.lastIndexOf('\n') + 1);
  const insertedLines = text.split('\n');
  const lastLineLength = insertedLines.at(-1)!.length;

  const lines = map.mappings.split(';');
  let absoluteColumn = 0;
  const segments = (lines[line] ?? '')
    .split(',')
    .filter(Boolean)
    .map((segment) => {
      const [columnDelta, rest] = decodeFirstField(segment);
      absoluteColumn += columnDelta;
      return { segment, absoluteColumn, rest };
    });
  const stay = segments.filter((segment) => segment.absoluteColumn < column);
  const moved = segments.slice(stay.length).map(({ segment }) => segment);
  if (moved.length) {
    const first = segments[stay.length];
    const newColumn =
      first.absoluteColumn -
      column +
      (insertedLines.length > 1 ? 0 : column) +
      lastLineLength;
    const relativeTo =
      insertedLines.length > 1 ? 0 : (stay.at(-1)?.absoluteColumn ?? 0);
    moved[0] = `${encodeVlq(newColumn - relativeTo)}${first.rest}`;
  }
  const stayed = stay.map(({ segment }) => segment);
  const newLines =
    insertedLines.length > 1
      ? [
          stayed.join(','),
          ...insertedLines.slice(1, -1).map(() => ''),
          moved.join(','),
        ]
      : [[...stayed, ...moved].join(',')];
  lines.splice(line, 1, ...newLines);
  return appendInlineSourceMap(`${before}${text}${code.slice(offset)}`, {
    ...map,
    mappings: lines.join(';'),
  });
}

function decodeFirstField(segment: string): [value: number, rest: string] {
  let value = 0;
  let shift = 0;
  let index = 0;
  for (;;) {
    const digit = base64Digits.indexOf(segment[index++]);
    value += (digit & 31) << shift;
    if (!(digit & 32)) {
      break;
    }
    shift += 5;
  }
  return [value & 1 ? -(value >>> 1) : value >>> 1, segment.slice(index)];
}

function encodeVlq(value: number): string {
  let rest = value < 0 ? (-value << 1) | 1 : value << 1;
  let encoded = '';
  do {
    let digit = rest & 31;
    rest >>>= 5;
    if (rest) {
      digit |= 32;
    }
    encoded += base64Digits[digit];
  } while (rest);
  return encoded;
}
