const inlineSourceMapPrefix =
  '//# sourceMappingURL=data:application/json;charset=utf-8;base64,';
const base64Digits =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

interface RawSourceMap {
  mappings: string;
  [key: string]: unknown;
}

export function appendInlineSourceMap(code: string, map: object): string {
  return `${code}\n${inlineSourceMapPrefix}${Buffer.from(JSON.stringify(map)).toString('base64')}`;
}

const finalInlineSourceMap = new RegExp(
  `\n${inlineSourceMapPrefix}([A-Za-z0-9+/]*=*)\\s*$`,
);

function splitInlineSourceMap(
  content: string,
): { code: string; map: RawSourceMap } | undefined {
  const match = finalInlineSourceMap.exec(content);
  if (!match) {
    return undefined;
  }
  try {
    const map = JSON.parse(
      Buffer.from(match[1], 'base64').toString('utf8'),
    ) as Partial<RawSourceMap>;
    return typeof map.mappings === 'string'
      ? { code: content.slice(0, match.index), map: map as RawSourceMap }
      : undefined;
  } catch {
    return undefined;
  }
}

export function hasInlineSourceMap(content: string): boolean {
  return splitInlineSourceMap(content) !== undefined;
}

/**
 * Inserts text that ends with a line break into code that ends with an inline source map, and moves
 * the mappings after it.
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
  const insertedLineBreaks = text.split('\n').length - 1;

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
    moved[0] = `${encodeVlq(first.absoluteColumn - column)}${first.rest}`;
  }
  const newLines = [
    stay.map(({ segment }) => segment).join(','),
    ...Array.from({ length: insertedLineBreaks - 1 }, () => ''),
    moved.join(','),
  ];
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
  let rest = value << 1;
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
