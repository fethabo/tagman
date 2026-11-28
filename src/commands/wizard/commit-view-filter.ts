/**
 * Set logic of the [f] "relevant only" view of the commit multiselect (#69),
 * kept pure so it is testable without a TTY.
 *
 * The prompt's `value` only ever holds selections among the VISIBLE options;
 * selected commits hidden by the filter live in `hiddenSelected`. That way the
 * bulk keys (`a`, `n`, and @clack/core's own `a`/`i`) act on visible commits
 * only, and the full selection is `value ∪ hiddenSelected`.
 */

/** Value of the disabled option shown when the filter leaves nothing visible. */
export const EMPTY_PLACEHOLDER = "__tagman_empty__";

export interface ViewFilterInput<T extends { value: string }> {
  all: T[];
  isRelevant: (value: string) => boolean;
  relevantOnly: boolean;
  /** Current prompt value (visible selections; may contain the placeholder). */
  value: string[];
  hiddenSelected: string[];
  /** Value of the option under the cursor, kept when it stays visible. */
  cursorValue?: string;
  /** Disabled option rendered as the empty-list notice. */
  placeholder: T;
}

export interface ViewFilterState<T> {
  options: T[];
  value: string[];
  hiddenSelected: string[];
  cursor: number;
  /** Options hidden by the filter. */
  hiddenCount: number;
}

/** Full selection: visible selections plus the ones the filter hides. */
export function fullSelection(value: string[], hiddenSelected: string[]): string[] {
  return [...new Set([...value, ...hiddenSelected])].filter(v => v !== EMPTY_PLACEHOLDER);
}

/**
 * Recomputes the visible options and splits the selection between the prompt
 * value and `hiddenSelected`. Idempotent: applying it with the same
 * `relevantOnly` changes nothing, and no selection is ever lost or added.
 */
export function applyViewFilter<T extends { value: string }>(input: ViewFilterInput<T>): ViewFilterState<T> {
  const { all, isRelevant, relevantOnly, placeholder } = input;
  const selection = new Set(fullSelection(input.value, input.hiddenSelected));
  const visible = relevantOnly ? all.filter(o => isRelevant(o.value)) : all;
  const visibleValues = new Set(visible.map(o => o.value));

  const value = all.filter(o => visibleValues.has(o.value) && selection.has(o.value)).map(o => o.value);
  const hiddenSelected = all.filter(o => !visibleValues.has(o.value) && selection.has(o.value)).map(o => o.value);
  const options = visible.length > 0 ? visible : [placeholder];
  const cursor = Math.max(options.findIndex(o => o.value === input.cursorValue), 0);

  return { options, value, hiddenSelected, cursor, hiddenCount: all.length - visible.length };
}
