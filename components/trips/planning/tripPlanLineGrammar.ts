/** Line prefix grammar shared by formatting actions and display/print parsing. */
export type TripPlanLineAction = 'heading' | 'bullet' | 'ordered';

const LINE_PREFIX: readonly [TripPlanLineAction, RegExp][] = [
  ['heading', /^(#{1,3})\s+/],
  ['bullet', /^([-•*])\s+/],
  ['ordered', /^(\d{1,3}[.)])\s+/],
];

export const matchTripPlanLinePrefix = (body: string) => {
  for (const [kind, pattern] of LINE_PREFIX) {
    const match = pattern.exec(body);
    if (match) return { kind, prefix: match[0], marker: match[1] };
  }
  return null;
};

export interface ParsedTripPlanLine {
  indent: string;
  kind: TripPlanLineAction | null;
  prefix: string;
  marker: string;
  content: string;
}

export const tokenizeTripPlanLine = (line: string): ParsedTripPlanLine => {
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const body = line.slice(indent.length);
  const match = matchTripPlanLinePrefix(body);
  return match
    ? { indent, ...match, content: body.slice(match.prefix.length) }
    : { indent, kind: null, prefix: '', marker: '', content: body };
};
