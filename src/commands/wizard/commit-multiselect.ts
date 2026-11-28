import * as p from "@clack/prompts";
import { MultiSelectPrompt, wrapTextWithPrefix } from "@clack/core";
import color from "picocolors";
import { t } from "../../i18n/index.js";
import { assertInteractive } from "../../ui/prompts.js";
import { applyViewFilter, fullSelection, EMPTY_PLACEHOLDER } from "./commit-view-filter.js";

export type CommitOpt = { value: string; label: string; details?: string };

export const COMMIT_BACK = Symbol('commitSelectBack');

/** [f] view filter of a commit list (#69). */
export type CommitViewFilter = { isRelevant: (value: string) => boolean };

/**
 * Whether the [f] "relevant only" view is on. Module state on purpose: it
 * carries over to every commit list of the same wizard run and is never saved.
 */
let relevantOnly = false;

/**
 * Wraps GitHub issue references in OSC 8 hyperlinks for supporting terminals.
 * Falls back gracefully (no visible change) in terminals that don't support OSC 8.
 */
export function linkifyCommitMessage(msg: string, repoUrl: string | null): string {
  if (!repoUrl) return msg;
  // Linkify cross-repo references first (owner/repo#N) to avoid double-processing
  const linked = msg.replace(/([\w.-]+\/[\w.-]+)#(\d+)/g, (_match, repo, num) => {
    const url = `https://github.com/${repo}/issues/${num}`;
    return `\x1b]8;;${url}\x1b\\${repo}#${num}\x1b]8;;\x1b\\`;
  });
  // Then linkify same-repo references (#N) not preceded by a slash or word char
  return linked.replace(/(^|[^/\w])#(\d+)/g, (match, prefix, num) => {
    const url = `${repoUrl}/issues/${num}`;
    return `${prefix}\x1b]8;;${url}\x1b\\#${num}\x1b]8;;\x1b\\`;
  });
}

/**
 * Interactive multiselect for commits.
 *
 * Keyboard shortcuts shown in the hint line:
 *   ↑↓        — navigate
 *   space      — select/deselect item
 *   enter      — confirm selection
 *   a          — select all commits
 *   n          — deselect all commits
 *   d          — toggle date & author inline
 *   f          — toggle the "relevant only" view (only when filter is provided)
 *   b          — go back (only when goBackLabel is provided)
 *
 * With the [f] view on, `a` and `n` act on the visible commits only; selected
 * commits hidden by the view stay selected and are part of the result.
 *
 * Parameters:
 *   goBackLabel  — when set, enables the [b] shortcut and shows it in the hint line
 *   allowEmpty   — when true, skips the "select at least one" validation
 *   filter       — when set, enables the [f] shortcut and shows it in the hint line
 */
export async function commitMultiSelect(
  message: string,
  options: CommitOpt[],
  initialValues: string[],
  goBackLabel?: string,
  allowEmpty?: boolean,
  filter?: CommitViewFilter,
): Promise<string[] | symbol | typeof COMMIT_BACK> {
  assertInteractive(message);
  const GO_BACK      = '__tagman_go_back__';
  const allOptions   = [...options];
  const placeholder: CommitOpt = { value: EMPTY_PLACEHOLDER, label: '' };

  let showDetails = false;
  // Selected commits the [f] view hides; the prompt value holds visible ones only.
  let hiddenSelected: string[] = [];
  let hiddenCount = 0;

  const styleOpt = (opt: CommitOpt, isActive: boolean, val: string[]) => {
    if (opt.value === EMPTY_PLACEHOLDER) {
      return color.yellow(t().scan.filterNoRelevant(hiddenCount));
    }
    const baseLabel = opt.label;
    // Details are pre-colored; don't wrap in dim here — state drives dimming below
    const label = showDetails && opt.details
      ? `${baseLabel}  ${opt.details}`
      : baseLabel;
    const selected = val.includes(opt.value);
    if (isActive && selected) return `${color.green(p.S_CHECKBOX_SELECTED)} ${label}`;
    if (selected)             return `${color.dim(p.S_CHECKBOX_SELECTED)} ${color.dim(label)}`;
    if (isActive)             return `${color.cyan(p.S_CHECKBOX_ACTIVE)} ${label}`;
    return                        `${color.dim(p.S_CHECKBOX_INACTIVE)} ${color.dim(label)}`;
  };

  const prompt = new MultiSelectPrompt<CommitOpt>({
    options: allOptions,
    initialValues,
    validate(value) {
      if (allowEmpty) return;
      if (fullSelection(value ?? [], hiddenSelected).length === 0) return 'Select at least one commit.';
    },
    render() {
      const val: string[]  = (this as any).value ?? [];
      const cursor: number = (this as any).cursor;
      const shown: CommitOpt[] = (this as any).options;
      const bar    = `${color.cyan(p.S_BAR)}  `;
      const msgLine = wrapTextWithPrefix(
        process.stdout,
        message,
        `${p.symbolBar(this.state)}  `,
        `${p.symbol(this.state)}  `
      );
      const counter = filter && relevantOnly && hiddenCount > 0 && this.state !== 'submit'
        ? `${color.gray(p.S_BAR)}  ${color.dim(t().scan.filterHiddenCount(hiddenCount, hiddenSelected.length))}\n`
        : '';
      const header   = `${color.gray(p.S_BAR)}  ${msgLine}\n${counter}`;
      const style    = (opt: CommitOpt, active: boolean) => styleOpt(opt, active, val);
      const rowCount = header.split('\n').length;

      switch (this.state) {
        case 'submit': {
          const chosen = allOptions
            .filter(o => val.includes(o.value))
            .map(o => color.dim(o.label))
            .join(color.dim(', ')) || color.dim('none');
          return `${header}${color.gray(p.S_BAR)}  ${chosen}\n`;
        }
        case 'cancel':
          return `${header}${color.gray(p.S_BAR)}\n`;
        case 'error': {
          const eBar  = `${color.yellow(p.S_BAR)}  `;
          const items = p.limitOptions({ cursor, options: shown, columnPadding: eBar.length, rowPadding: rowCount + 3, style });
          return `${header}${eBar}${items.join(`\n${eBar}`)}\n${color.yellow(p.S_BAR_END)}  ${color.yellow(this.error)}\n`;
        }
        default: {
          const sep = `  ${color.dim('·')}  `;
          const hintParts: string[] = [
            `${color.dim('[↑↓]')} ${color.dim(t().scan.navUpDown)}`,
            `${color.dim('[space]')} ${color.dim(t().scan.navSelect)}`,
            `${color.dim('[enter]')} ${color.dim(t().scan.navConfirm)}`,
            `${color.dim('[a]')} ${color.dim(t().scan.selectAll)}`,
            `${color.dim('[n]')} ${color.dim(t().scan.deselectAll)}`,
            `${color.dim('[d]')} ${color.dim(showDetails ? t().scan.hideDetails : t().scan.showDetails)}`,
          ];
          if (filter) {
            hintParts.push(`${color.dim('[f]')} ${color.dim(relevantOnly ? t().scan.filterShowAll : t().scan.filterRelevantOnly)}`);
          }
          if (goBackLabel !== undefined) {
            hintParts.push(`${color.dim('[b]')} ${color.dim(goBackLabel)}`);
          }
          const hint = hintParts.join(sep);
          const items = p.limitOptions({ cursor, options: shown, columnPadding: bar.length, rowPadding: rowCount + 3, style });
          return `${header}${bar}${items.join(`\n${bar}`)}\n${bar}${hint}\n${color.cyan(p.S_BAR_END)}\n`;
        }
      }
    },
  });

  // Re-splits the selection between the prompt value and hiddenSelected for
  // the current view, keeping the cursor on its commit when it stays visible.
  const refreshView = () => {
    if (!filter) return;
    const pr = prompt as any;
    const state = applyViewFilter({
      all: allOptions,
      isRelevant: filter.isRelevant,
      relevantOnly,
      value: pr.value ?? [],
      hiddenSelected,
      cursorValue: pr.options[pr.cursor]?.value,
      placeholder,
    });
    pr.options = state.options;
    pr.value = state.value;
    pr.cursor = state.cursor;
    hiddenSelected = state.hiddenSelected;
    hiddenCount = state.hiddenCount;
  };
  refreshView(); // the view may already be on from a previous list of this run

  // The resolved value is the full selection, hidden commits included.
  (prompt as any).on('finalize', () => {
    const pr = prompt as any;
    if (pr.state === 'submit' && Array.isArray(pr.value)) {
      pr.value = fullSelection(pr.value, hiddenSelected);
    }
  });

  // Key event: all shortcuts handled here. @clack/core has already applied
  // space/arrows (and its own `a`/`i`) to the visible options at this point.
  (prompt as any).on('key', (char: string, key: { name?: string }) => {
    const pr = prompt as any;
    // Space on the empty-list placeholder adds it to the value; drop it.
    if (Array.isArray(pr.value) && pr.value.includes(EMPTY_PLACEHOLDER)) {
      pr.value = pr.value.filter((v: string) => v !== EMPTY_PLACEHOLDER);
    }
    if (char === 'a') {
      pr.value = (pr.options as CommitOpt[]).map(o => o.value).filter(v => v !== EMPTY_PLACEHOLDER);
      return;
    }
    if (char === 'f' && filter) {
      relevantOnly = !relevantOnly;
      refreshView();
      return;
    }
    if (char === 'n') {
      (prompt as any).value = [];
      return;
    }
    if (char === 'd') {
      showDetails = !showDetails;
      return;
    }
    if (char === 'b' && goBackLabel !== undefined) {
      (prompt as any).value = [GO_BACK];
      (prompt as any).state = 'submit';
      (prompt as any).close();
    }
  });

  const result = await (prompt as any).prompt();
  if (Array.isArray(result) && result.includes(GO_BACK)) return COMMIT_BACK;
  if (p.isCancel(result)) return result;
  return result as string[];
}
