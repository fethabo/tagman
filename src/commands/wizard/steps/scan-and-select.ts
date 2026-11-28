import * as p from "@clack/prompts";
import * as ui from "../../../ui/prompts.js";
import { HeadlessError } from "../../../ui/mode.js";
import color from "picocolors";
import semver from "semver";
import {
  getCommitsForPath, getLastTagForPackage, getLastStableTagForPackage,
  getLatestRemoteStableVersion, getUnreleasedCommitsForPath, getUnreleasedRepoCommits,
  getRepoCommitsSince, getCurrentBranch, getNotPushedHashes, getLiftCommits, getGitHubRemoteInfo, git, type CommitInfo,
} from "../../../git/index.js";
import { suggestBump, defaultBumpFor } from "../../../core/commits.js";
import { excludeCommits, relevanceFilter } from "../../../core/commit-filter.js";
import { getRepositoryBaseUrl, formatCommitList } from "../../../core/updater.js";
import { getDependents, type WorkspacePackage } from "../../../core/workspace.js";
import type { ReleaseState } from "../../../core/checkpoint.js";
import type { TagmanConfig } from "../../../config.js";
import { formatTag } from "../../../core/tag-scheme.js";
import { commitMultiSelect, linkifyCommitMessage, COMMIT_BACK, type CommitViewFilter } from "../commit-multiselect.js";
import { wizardSelect, SELECT_BACK } from "../wizard-select.js";
import { resolveGithubToken } from "../../../core/token.js";
import { t } from "../../../i18n/index.js";

/**
 * Sanitizes a pre-release channel name so it only contains characters valid in
 * a semver pre-release identifier: `[A-Za-z0-9-]`.
 * Any other character (e.g. `/` from branch names) is replaced with `-`.
 * Leading/trailing hyphens are removed and consecutive hyphens are collapsed.
 * Falls back to `"channel"` if the result would otherwise be empty.
 */
function sanitizeChannelName(name: string): string {
  const sanitized = name
    .replace(/[^A-Za-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return sanitized.length > 0 ? sanitized : "channel";
}

export type PackageInfo = {
  pkg: WorkspacePackage;
  commits: CommitInfo[];
  extraCommits: CommitInfo[];
  lastTag: string | null;
  isGraduation?: boolean;
  isExtraOnly?: boolean;
  isNoCommits?: boolean;
};

export type ScanOptions = {
  packages?: string;
  bump?: "patch" | "minor" | "major";
  yes?: boolean;
};

export async function scanAndSelectPackages(
  allPackages: WorkspacePackage[],
  config: TagmanConfig,
  options: ScanOptions = {}
): Promise<Map<string, ReleaseState> | null | "back" | "no-commits"> {
  const { packages: pkgFilter, bump: globalBump, yes = false } = options;
  const packagesWithCommits: PackageInfo[] = [];
  const graduationCandidates: PackageInfo[] = [];
  const extraOnlyCandidates: PackageInfo[] = [];
  const noCommitsCandidates: PackageInfo[] = [];

  const currentBranch = await getCurrentBranch();
  const ghInfo = await getGitHubRemoteInfo();
  const repoBaseUrl = ghInfo ? `https://github.com/${ghInfo.owner}/${ghInfo.repo}` : null;
  // Resolve token once for GitHub API lookups used throughout this scan.
  const ghToken = ghInfo ? await resolveGithubToken(config.github?.token) : null;
  const ghContext = ghInfo
    ? { owner: ghInfo.owner, repo: ghInfo.repo, token: ghToken }
    : undefined;

  // Commit types dropped from every list, the CHANGELOG and the tag (#63, #69).
  const exclude = config.commits?.exclude ?? [];

  // [f] "relevant only" view of the commit lists (#69). The cascade
  // pseudo-commit always stays visible.
  const isRelevantCommit = relevanceFilter(config.commits?.relevant);
  const viewFilter = (commits: CommitInfo[]): CommitViewFilter => {
    const byHash = new Map(commits.map(c => [c.hash, c]));
    return {
      isRelevant: hash => {
        if (hash === "cascade") return true;
        const commit = byHash.get(hash);
        return commit !== undefined && isRelevantCommit(commit);
      },
    };
  };

  const spinner = p.spinner();
  spinner.start(t().scan.scanning);

  for (const pkg of allPackages) {
    const lastTag = await getLastTagForPackage(pkg.manifest.name, config.tagName);
    // "Unreleased" means not reachable from ANY tag of the package — a single
    // lastTag..HEAD range re-lists already-released commits when pre-release
    // channels run in parallel branches (#62).
    const commits = excludeCommits(await getUnreleasedCommitsForPath(pkg.dir, pkg.manifest.name, config.tagName), exclude);
    if (commits.length > 0) {
      const repoCommits = excludeCommits(await getUnreleasedRepoCommits(pkg.manifest.name, config.tagName), exclude);
      const pathHashes = new Set(commits.map(c => c.hash));
      const extraCommits = repoCommits.filter(c => !pathHashes.has(c.hash));
      packagesWithCommits.push({ pkg, commits, extraCommits, lastTag });
    } else if (semver.prerelease(pkg.manifest.version) !== null) {
      const lastStableTag = await getLastStableTagForPackage(pkg.manifest.name, config.tagName);
      // Graduation changelogs deliberately aggregate the whole cycle since the
      // last stable tag, so this keeps the single-tag range.
      const cycleCommits = excludeCommits(await getCommitsForPath(pkg.dir, lastStableTag), exclude);
      const extraCommits = excludeCommits(await getUnreleasedRepoCommits(pkg.manifest.name, config.tagName), exclude);
      graduationCandidates.push({
        pkg,
        commits: cycleCommits,
        extraCommits,
        lastTag,
        isGraduation: true,
      });
    } else {
      const repoCommits = excludeCommits(await getRepoCommitsSince(lastTag), exclude);
      if (repoCommits.length > 0) {
        extraOnlyCandidates.push({
          pkg,
          commits: [],
          extraCommits: repoCommits,
          lastTag,
          isExtraOnly: true,
        });
      } else {
        noCommitsCandidates.push({
          pkg,
          commits: [],
          extraCommits: [],
          lastTag,
          isExtraOnly: true,
          isNoCommits: true,
        });
      }
    }
  }

  spinner.stop(t().scan.scanDone(allPackages.length, packagesWithCommits.length));

  if (graduationCandidates.length > 0) {
    p.log.info(t().scan.graduationFound(graduationCandidates.length));
  }

  if (packagesWithCommits.length === 0 && graduationCandidates.length === 0 && extraOnlyCandidates.length === 0 && noCommitsCandidates.length === 0) {
    return "no-commits";
  }

  const allCandidates: PackageInfo[] = [...packagesWithCommits, ...graduationCandidates, ...extraOnlyCandidates, ...noCommitsCandidates];

  // Step 1: Select packages
  let selectedNames: string[];
  if (yes && !pkgFilter) {
    // Headless never picks packages on its own (#71): releasing "everything"
    // is too broad a default for an agent or CI job.
    const candidates = allCandidates.filter(info => !info.isNoCommits).map(info => info.pkg.manifest.name);
    throw new HeadlessError("packages-required", t().headless.packagesRequired(candidates), 1, { candidates });
  }
  if (pkgFilter) {
    const requested = pkgFilter.split(",").map(s => s.trim()).filter(Boolean);
    selectedNames = allCandidates
      .map(info => info.pkg.manifest.name)
      .filter(name => requested.includes(name));
    if (selectedNames.length === 0) {
      if (yes) {
        throw new HeadlessError("package-not-found", t().scan.noMatchingPackages(pkgFilter), 1, { requested });
      }
      p.log.error(t().scan.noMatchingPackages(pkgFilter));
      return null;
    }
    // Headless without an explicit --bump: a requested package with no commits
    // at all has nothing to release, so it is skipped instead of getting a
    // content-less patch. An explicit --bump still forces it.
    if (yes && !globalBump) {
      const empty = new Set(
        allCandidates.filter(info => info.isNoCommits).map(info => info.pkg.manifest.name),
      );
      const skipped = selectedNames.filter(name => empty.has(name));
      for (const name of skipped) p.log.warn(t().headless.skippedNoCommits(name));
      selectedNames = selectedNames.filter(name => !empty.has(name));
      if (selectedNames.length === 0) return "no-commits";
    }
  } else {
    const result = await ui.multiselect({
      message: `${t().scan.selectPackages} ${color.dim(`[${currentBranch}]`)}`,
      options: allCandidates.map(info => ({
        value: info.pkg.manifest.name,
        label: info.isExtraOnly || info.isGraduation
          ? `${info.pkg.manifest.name} (${info.pkg.manifest.version})`
          : `${info.pkg.manifest.name} (${info.pkg.manifest.version}) — ${info.commits.length} commits`,
        hint: info.isNoCommits
          ? t().scan.noCommitsHint
          : info.isExtraOnly
            ? t().scan.extraOnlyHint
            : info.isGraduation
              ? t().scan.graduationHint(info.pkg.manifest.version)
              : undefined,
      })),
      required: true,
    });

    if (p.isCancel(result)) {
      p.cancel(t().scan.cancelled);
      return null;
    }
    selectedNames = result as string[];
  }

  const state = new Map<string, ReleaseState>();
  const queue = [...selectedNames];
  const totalInQueue = queue.length;
  const processed = new Set<string>();
  let hasReorder = false;

  // Build a Map for O(1) lookups and mutations
  const candidateMap = new Map<string, PackageInfo>(
    allCandidates.map(info => [info.pkg.manifest.name, info])
  );

  while (queue.length > 0) {
    const pkgName = queue.shift()!;
    if (processed.has(pkgName)) continue;
    const progressCount = processed.size + 1;
    const progressLabel = totalInQueue > 1 ? color.dim(` ${t().scan.progress(progressCount, totalInQueue)}`) : "";

    const pkgInfo = candidateMap.get(pkgName);
    if (!pkgInfo) {
      processed.add(pkgName);
      continue;
    }

    const currentVersion = pkgInfo.pkg.manifest.version;
    const isCurrentPrerelease = semver.prerelease(currentVersion) !== null;
    const isCurrentHotfix = isCurrentPrerelease && String(semver.prerelease(currentVersion)![0]) === "hotfix";

    // Variables set by the inner loop; declared here so state.set() can read them after the outer loop
    let goBackToCommits = false;
    let chosenCommits: CommitInfo[] = [];
    let bump: string = "";
    let prereleaseChannel: string | undefined;
    let liftCommits: string[] | undefined = undefined;
    let isGraduationMode = false;
    let newVersion: string = "";
    let isPrereleaseBump = false;
    let goBackFromCascade = false;

    do {
      goBackFromCascade = false;

      // ── Inner loop: Steps 2 + 3 ──────────────────────────────────────────
      do {
        goBackToCommits = false;
        liftCommits = undefined;
        isGraduationMode = false;

        // Step 2: Path-specific commit selection
        if (globalBump !== undefined || yes) {
          if (pkgInfo.isGraduation) {
            isGraduationMode = true;
            chosenCommits = [];
          } else {
            chosenCommits = pkgInfo.isExtraOnly ? pkgInfo.extraCommits : pkgInfo.commits;
          }
        } else if (pkgInfo.isGraduation) {
          isGraduationMode = true;
          let graduationExtraCommits: CommitInfo[] = [];
          if (pkgInfo.extraCommits.length > 0) {
            const extraCountInfo = color.dim(`(${t().scan.selectExtraCommitsCount(pkgInfo.extraCommits.length, pkgInfo.lastTag)})`);
            const extraHashes = await commitMultiSelect(
              `${t().scan.selectExtraCommits(pkgName)} ${color.cyan(pkgName)}${progressLabel} ${extraCountInfo}`,
              pkgInfo.extraCommits.map(c => ({
                value: c.hash,
                label: linkifyCommitMessage(`${c.hash.substring(0, 7)} - ${c.message}`, repoBaseUrl),
                details: `${color.dim(c.date)} · ${color.cyan(c.author_name)}`,
              })),
              [],
              t().scan.goBackToPackages,
              true,
              viewFilter(pkgInfo.extraCommits),
            );
            if (extraHashes === COMMIT_BACK) return "back";
            if (p.isCancel(extraHashes)) {
              p.cancel(t().scan.cancelled);
              return null;
            }
            graduationExtraCommits = pkgInfo.extraCommits.filter(c =>
              (extraHashes as string[]).includes(c.hash)
            );
          }
          chosenCommits = graduationExtraCommits;
        } else {
          let selectedPathCommits: CommitInfo[] = [];

          if (!pkgInfo.isExtraOnly) {
            const selectedCommitHashes = await commitMultiSelect(
              `${t().scan.selectCommits(pkgName)} ${color.cyan(pkgName)}${progressLabel} ${color.dim(`[${currentBranch}]`)}`,
              pkgInfo.commits.map(c => ({
                value: c.hash,
                label: linkifyCommitMessage(`${c.hash.substring(0, 7)} - ${c.message}`, repoBaseUrl),
                details: `${color.dim(c.date)} · ${color.cyan(c.author_name)}`,
              })),
              pkgInfo.commits.map(c => c.hash),
              t().scan.goBackToPackages,
              true,
              viewFilter(pkgInfo.commits),
            );

            if (selectedCommitHashes === COMMIT_BACK) return "back";

            if (p.isCancel(selectedCommitHashes)) {
              p.cancel(t().scan.cancelled);
              return null;
            }

            selectedPathCommits = pkgInfo.commits.filter(c =>
              (selectedCommitHashes as string[]).includes(c.hash)
            );

            if (selectedPathCommits.length === 0 && isCurrentPrerelease) {
              // A pre-release manifest with no tags has no `lastTag..HEAD` range
              // to reorder: skip the lift computation (no reorder possible) and
              // go straight to the graduation question, avoiding a `null..HEAD`
              // invalid git range.
              let computedLiftCommits: string[] = [];
              if (pkgInfo.lastTag !== null) {
                const lift = await getLiftCommits(pkgInfo.lastTag);
                computedLiftCommits = lift.hashes;

                // A merge in the range cannot be lifted above the release commit.
                if (lift.hasMerges) {
                  p.log.warn(t().scan.graduationBlockedMerges);
                  goBackToCommits = true;
                  continue;
                }

                const notPushed = await getNotPushedHashes(currentBranch);
                const allLiftNotPushed = notPushed === null || computedLiftCommits.every(h => notPushed.has(h));

                if (!allLiftNotPushed) {
                  p.log.warn(t().scan.graduationBlockedPushed);
                  goBackToCommits = true;
                  continue;
                }
                if (hasReorder) {
                  p.log.warn(t().scan.graduationBlockedReorder);
                  goBackToCommits = true;
                  continue;
                }
              }

              const confirm = await ui.confirm({
                message: t().scan.zeroCommitsGraduate(pkgName, currentVersion),
                initialValue: true,
              });
              if (p.isCancel(confirm)) {
                p.cancel(t().scan.cancelled);
                return null;
              }

              if (confirm) {
                const lastStableTag = await getLastStableTagForPackage(pkgInfo.pkg.manifest.name, config.tagName);
                const cycleCommits = excludeCommits(await getCommitsForPath(pkgInfo.pkg.dir, lastStableTag), exclude);
                chosenCommits = cycleCommits;
                liftCommits = computedLiftCommits.length > 0 ? computedLiftCommits : undefined;
                hasReorder = true;
                isGraduationMode = true;
              }
            }
          }

          if (!isGraduationMode) {
            // Trailing commit detection
            if (selectedPathCommits.length > 0) {
              const selectedSet = new Set(selectedPathCommits.map(c => c.hash));
              const firstSelectedIdx = pkgInfo.commits.findIndex(c => selectedSet.has(c.hash));
              const trailingCommits = firstSelectedIdx > 0 ? pkgInfo.commits.slice(0, firstSelectedIdx) : [];

              if (trailingCommits.length > 0) {
                const mostRecentSelectedHash = pkgInfo.commits[firstSelectedIdx].hash;
                const lift = await getLiftCommits(mostRecentSelectedHash);
                const computedLiftCommits = lift.hashes;

                const notPushed = await getNotPushedHashes(currentBranch);
                const allLiftNotPushed = notPushed === null || computedLiftCommits.every(h => notPushed.has(h));
                // A merge in the range cannot be lifted above the release commit.
                const canReorder = !hasReorder && allLiftNotPushed && !lift.hasMerges && computedLiftCommits.length > 0;

                p.log.warn(t().scan.trailingCommitsWarning(trailingCommits.length));
                for (const c of trailingCommits) {
                  p.log.message(`  ${color.dim(c.hash.substring(0, 7))} ${c.message}`);
                }
                if (lift.hasMerges) {
                  p.log.warn(t().scan.trailingReorderBlockedMerges);
                }

                const trailingOptions: { value: string; label: string }[] = [
                  ...(canReorder ? [{ value: "reorder", label: t().scan.trailingReorder }] : []),
                  { value: "add",      label: t().scan.trailingAddAll },
                  { value: "continue", label: t().scan.trailingContinue },
                  { value: "back",     label: t().scan.trailingGoBack },
                ];

                const trailingAction = await wizardSelect(
                  t().scan.trailingCommitsQuestion,
                  trailingOptions,
                  canReorder ? "reorder" : "add",
                  undefined,
                );

                if (p.isCancel(trailingAction)) {
                  p.cancel(t().scan.cancelled);
                  return null;
                }
                if (trailingAction === "back") {
                  goBackToCommits = true;
                  continue;
                }
                if (trailingAction === "add") {
                  selectedPathCommits = [...trailingCommits, ...selectedPathCommits];
                }
                if (trailingAction === "reorder") {
                  liftCommits = computedLiftCommits;
                  hasReorder = true;
                }
              }
            }

            // Step 2b: Optional extra commits (#22 — better message with count/tag context)
            let chosenExtraCommits: CommitInfo[] = [];
            if (pkgInfo.extraCommits.length > 0) {
              const extraCountInfo = color.dim(`(${t().scan.selectExtraCommitsCount(pkgInfo.extraCommits.length, pkgInfo.lastTag)})`);
              const extraHashes = await commitMultiSelect(
                `${t().scan.selectExtraCommits(pkgName)} ${color.cyan(pkgName)}${progressLabel} ${extraCountInfo}`,
                pkgInfo.extraCommits.map(c => ({
                  value: c.hash,
                  label: linkifyCommitMessage(`${c.hash.substring(0, 7)} - ${c.message}`, repoBaseUrl),
                  details: `${color.dim(c.date)} · ${color.cyan(c.author_name)}`,
                })),
                pkgInfo.isExtraOnly ? pkgInfo.extraCommits.map(c => c.hash) : [],
                pkgInfo.isExtraOnly ? t().scan.goBackToPackages : t().scan.goBack,
                true,
                viewFilter(pkgInfo.extraCommits),
              );

              if (extraHashes === COMMIT_BACK) {
                if (pkgInfo.isExtraOnly) {
                  return "back";
                } else {
                  goBackToCommits = true;
                  continue;
                }
              }

              if (p.isCancel(extraHashes)) {
                p.cancel(t().scan.cancelled);
                return null;
              }

              chosenExtraCommits = pkgInfo.extraCommits.filter(c =>
                (extraHashes as string[]).includes(c.hash)
              );
            }

            chosenCommits = [...selectedPathCommits, ...chosenExtraCommits];
          }
        }

        // Step 3: Version Bump
        const suggested = suggestBump(chosenCommits.map(c => c.message));
        const existingChannel = isCurrentPrerelease
          ? String(semver.prerelease(currentVersion)![0])
          : undefined;

        const preselectedBump = defaultBumpFor({ isGraduation: isGraduationMode, currentVersion, suggested });

        if (globalBump) {
          bump = globalBump;
        } else if (yes) {
          // --yes without --bump: take what the bump prompt preselects (#71)
          bump = preselectedBump;
        } else {
          const mainBumpOptions: { value: string; label: string; hint?: string }[] = [];

          if (isCurrentPrerelease) {
            if (isCurrentHotfix) {
              const nextHotfix = semver.inc(currentVersion, "prerelease", "hotfix")!;
              const stableVer = `${semver.major(currentVersion)}.${semver.minor(currentVersion)}.${semver.patch(currentVersion)}`;
              mainBumpOptions.push(
                { value: "hotfix", label: t().scan.hotfixIncrement(nextHotfix), hint: !isGraduationMode ? "suggested" : undefined },
                { value: "graduate",   label: t().scan.preReleaseGraduate(stableVer), hint: isGraduationMode ? "suggested" : undefined },
              );
            } else {
              const nextPre = semver.inc(currentVersion, "prerelease", existingChannel!)!;
              const stableVer = `${semver.major(currentVersion)}.${semver.minor(currentVersion)}.${semver.patch(currentVersion)}`;
              mainBumpOptions.push(
                { value: "prerelease", label: t().scan.preReleaseIncrement(nextPre), hint: !isGraduationMode ? "suggested" : undefined },
                { value: "graduate",   label: t().scan.preReleaseGraduate(stableVer), hint: isGraduationMode ? "suggested" : undefined },
              );
            }
          }

          mainBumpOptions.push(
            { value: "patch",         label: `Patch (${semver.inc(currentVersion, "patch")})`,   hint: !isCurrentPrerelease && suggested === "patch" ? "suggested" : undefined },
            { value: "minor",         label: `Minor (${semver.inc(currentVersion, "minor")})`,   hint: !isCurrentPrerelease && suggested === "minor" ? "suggested" : undefined },
            { value: "major",         label: `Major (${semver.inc(currentVersion, "major")})`,   hint: !isCurrentPrerelease && suggested === "major" ? "suggested" : undefined },
            { value: "prerelease-new", label: t().scan.preRelease, hint: t().scan.preReleaseHint },
            { value: "hotfix-new",    label: t().scan.hotfix, hint: t().scan.hotfixHint },
            { value: "none",          label: `No incrementar (solo Git Tag: ${currentVersion})` },
            { value: "custom",        label: `Definir una versión específica...` },
          );

          const result = await wizardSelect(
            `${t().scan.selectBump(pkgName, currentVersion)} ${color.cyan(pkgName)}${progressLabel} (Current: ${currentVersion})`,
            mainBumpOptions,
            preselectedBump,
            t().scan.goBack,
          );

          if (result === SELECT_BACK) {
            goBackToCommits = true;
            continue;
          }

          if (p.isCancel(result)) {
            p.cancel(t().scan.cancelled);
            return null;
          }

          if (result === "prerelease-new") {
            let preBumpSettled = false;
            preReleaseLoop: while (!preBumpSettled) {
              // Step 3a: Pre-release base bump type
              // Preview versions use a "{channel}" placeholder — the real channel is chosen in step 3b (#56)
              const previewVersion = (type: semver.ReleaseType) =>
                semver.inc(currentVersion, type, "channel")!.replace("-channel.", "-{channel}.");
              const typeResult = await wizardSelect(
                `${t().scan.selectPreReleaseType(pkgName)}${progressLabel} ${color.dim(`(${t().scan.channelNextStepHint})`)}`,
                [
                  { value: "prepatch", label: t().scan.prepatch(previewVersion("prepatch")) },
                  { value: "preminor", label: t().scan.preminor(previewVersion("preminor")) },
                  { value: "premajor", label: t().scan.premajor(previewVersion("premajor")) },
                ],
                "preminor",
                t().scan.goBack,
              );

              if (typeResult === SELECT_BACK) {
                goBackToCommits = true;
                break preReleaseLoop;
              }
              if (p.isCancel(typeResult)) {
                p.cancel(t().scan.cancelled);
                return null;
              }
              const preType = typeResult as string;

              // Step 3b: Pre-release channel
              const defaultBranches = ["main", "master", "develop", "development"];
              const isDefaultBranch = defaultBranches.includes(currentBranch);
              while (true) {
                const channelOptions: { value: string; label: string; hint?: string }[] = [];
                if (!isDefaultBranch) {
                  channelOptions.push({ value: currentBranch, label: currentBranch, hint: t().scan.channelBranchHint });
                }
                channelOptions.push(
                  { value: "alpha",  label: "alpha" },
                  { value: "beta",   label: "beta" },
                  { value: "rc",     label: "rc" },
                  { value: "custom", label: t().scan.channelCustom },
                );
                const channelResult = await wizardSelect(
                  `${t().scan.selectChannel}${progressLabel}`,
                  channelOptions,
                  isDefaultBranch ? "alpha" : currentBranch,
                  t().scan.goBack,
                );

                if (channelResult === SELECT_BACK) {
                  continue preReleaseLoop;
                }
                if (p.isCancel(channelResult)) {
                  p.cancel(t().scan.cancelled);
                  return null;
                }

                let channelName: string;
                if (channelResult === "custom") {
                  const customChannel = await ui.text({ message: t().scan.channelCustomInput });
                  if (p.isCancel(customChannel)) {
                    p.cancel(t().scan.cancelled);
                    return null;
                  }
                  channelName = (customChannel as string).trim();
                } else {
                  channelName = channelResult as string;
                }

                const sanitizedChannel = sanitizeChannelName(channelName);
                if (sanitizedChannel !== channelName) {
                  p.log.warn(t().scan.channelSanitized(channelName, sanitizedChannel));
                }
                prereleaseChannel = sanitizedChannel;
                bump = preType;
                preBumpSettled = true;
                break;
              }
            }

            if (goBackToCommits) continue;
          } else {
            bump = result as string;
          }
        }
      } while (goBackToCommits);

      // ── newVersion calculation (inside outer loop so it re-runs on cascade back) ──
      isPrereleaseBump = ["premajor", "preminor", "prepatch", "prerelease"].includes(bump);

      if (bump === "none") {
        newVersion = currentVersion;
      } else if (bump === "graduate") {
        const parsed = semver.parse(currentVersion)!;
        newVersion = `${parsed.major}.${parsed.minor}.${parsed.patch}`;

        const remoteSpinner = p.spinner();
        remoteSpinner.start(t().scan.graduationCheckingRemote);
        const latestRemoteStable = await getLatestRemoteStableVersion(pkgName, config.tagName, ghToken);
        remoteSpinner.stop("");

        if (latestRemoteStable && semver.gte(latestRemoteStable, newVersion)) {
          const suggestedNext = semver.inc(latestRemoteStable, "patch")!;
          p.log.warn(t().scan.graduationConflictWarning(newVersion, latestRemoteStable));

          // --yes accepts the preselected answer (upgrade to the next patch) (#71)
          const upgrade = yes ? true : await ui.confirm({
            message: t().scan.graduationConflictQuestion(suggestedNext),
            initialValue: true,
          });
          if (p.isCancel(upgrade)) {
            p.cancel(t().scan.cancelled);
            return null;
          }
          if (upgrade) newVersion = suggestedNext;
        }
      } else if (bump === "custom") {
        const customV = await ui.text({
          message: t().scan.customVersion(pkgName),
          validate: (val) => {
            if (!semver.valid(val)) return t().scan.customVersionError;
          },
        });
        if (p.isCancel(customV)) {
          p.cancel(t().scan.cancelled);
          return null;
        }
        newVersion = semver.clean(customV as string)!;
      } else if (bump === "hotfix") {
        newVersion = semver.inc(currentVersion, "prerelease", "hotfix")!;
      } else if (bump === "hotfix-new") {
        newVersion = semver.inc(currentVersion, "prepatch", "hotfix")!;
      } else if (bump === "prerelease") {
        const existingCh = semver.prerelease(currentVersion)?.[0] as string | undefined;
        newVersion = semver.inc(currentVersion, "prerelease", (prereleaseChannel ?? existingCh)!)!;
      } else if (isPrereleaseBump) {
        newVersion = semver.inc(currentVersion, bump as semver.ReleaseType, prereleaseChannel!)!;
      } else {
        newVersion = semver.inc(currentVersion, bump as semver.ReleaseType)!;
      }

      // ── Step 4: Cascade analysis with back navigation (#23) ──────────────
      const cascadeAddedToQueue: string[] = [];
      const cascadeAddedNewEntry: string[] = [];
      const cascadeModifiedEntry: string[] = [];

      const dependents = getDependents(pkgName, allPackages);
      for (const dep of dependents) {
        let cascade: boolean;
        if (yes) {
          cascade = true;
        } else {
          const cascadeResult = await wizardSelect(
            t().scan.cascadeQuestion(color.cyan(pkgName), color.yellow(dep.manifest.name)),
            [
              { value: "yes", label: t().scan.cascadeYes },
              { value: "no",  label: t().scan.cascadeNo },
            ],
            "yes",
            t().scan.cascadeGoBack,
          );

          if (cascadeResult === SELECT_BACK) {
            goBackFromCascade = true;
            break;
          }
          if (p.isCancel(cascadeResult)) {
            p.cancel(t().scan.cancelled);
            return null;
          }
          cascade = cascadeResult === "yes";
        }

        if (cascade) {
          if (!processed.has(dep.manifest.name) && !queue.includes(dep.manifest.name)) {
            queue.push(dep.manifest.name);
            cascadeAddedToQueue.push(dep.manifest.name);

            const existing = candidateMap.get(dep.manifest.name);
            if (!existing) {
              const cascadeEntry: PackageInfo = {
                pkg: dep,
                commits: [{ hash: "cascade", date: "", message: `chore: update dependency ${pkgName} to ${newVersion}`, body: "", author_name: "tagman", author_email: "tagman" }],
                extraCommits: [],
                lastTag: null,
              };
              candidateMap.set(dep.manifest.name, cascadeEntry);
              allCandidates.push(cascadeEntry);
              cascadeAddedNewEntry.push(dep.manifest.name);
            } else {
              const cascadeCommit: CommitInfo = { hash: "cascade", date: "", message: `chore: update dependency ${pkgName} to ${newVersion}`, body: "", author_name: "tagman", author_email: "tagman" };
              if (existing.isGraduation) {
                // Graduation step 2 only offers extraCommits, so the pseudo-commit goes there (#58)
                existing.extraCommits.unshift(cascadeCommit);
              } else {
                existing.commits.unshift(cascadeCommit);
                // The entry now has a selectable path commit, so step 2 must not be skipped (#58)
                existing.isExtraOnly = false;
              }
              cascadeModifiedEntry.push(dep.manifest.name);
            }
          }
        }
      }

      // Rollback cascade additions if user pressed back
      if (goBackFromCascade) {
        for (const name of cascadeAddedToQueue) {
          const idx = queue.indexOf(name);
          if (idx !== -1) queue.splice(idx, 1);
        }
        for (const name of cascadeAddedNewEntry) {
          candidateMap.delete(name);
          const i = allCandidates.findIndex(info => info.pkg.manifest.name === name);
          if (i !== -1) allCandidates.splice(i, 1);
        }
        for (const name of cascadeModifiedEntry) {
          const existing = candidateMap.get(name);
          if (existing) {
            existing.commits = existing.commits.filter(c => c.hash !== "cascade");
            existing.extraCommits = existing.extraCommits.filter(c => c.hash !== "cascade");
            // An entry left without path commits was an extra-only candidate before the cascade (#58)
            if (!existing.isGraduation && existing.commits.length === 0 && existing.extraCommits.length > 0) {
              existing.isExtraOnly = true;
            }
          }
        }
      }

    } while (goBackFromCascade);

    processed.add(pkgName);

    const baseUrl = await getRepositoryBaseUrl();
    const sortedForAnnotation = [...chosenCommits].sort((a, b) => {
      if (!a.date) return 1;
      if (!b.date) return -1;
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
    const { items } = await formatCommitList(sortedForAnnotation, baseUrl, ghContext);

    const tagHeader = formatTag(pkgName, newVersion, config.tagName);

    const annotationPrefix = config.annotationMessage
      ? `${config.annotationMessage}\n\n`
      : "";

    const defaultTagMsg = `${tagHeader}\n\n${annotationPrefix}` + items.join("\n");

    state.set(pkgName, {
      pkg: pkgInfo.pkg,
      commits: chosenCommits,
      changelogCommits: pkgInfo.isGraduation
        ? [...chosenCommits, ...pkgInfo.commits]
        : undefined,
      bump: (bump === "hotfix-new" ? "hotfix" : bump) as ReleaseState["bump"],
      prereleaseChannel,
      githubPrerelease: isPrereleaseBump || undefined,
      liftCommits,
      newVersion,
      tagMessage: defaultTagMsg,
    });
  }

  return state;
}
