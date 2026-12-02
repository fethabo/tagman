import path from "node:path";
import * as p from "@clack/prompts";
import * as ui from "../../../ui/prompts.js";
import color from "picocolors";
import {
  updatePackageVersion,
  updateConsumerDependencies,
  appendToChangelog,
  logRelease,
} from "../../../core/updater.js";
import { createReleaseCommit, createAnnotatedTag, deleteLocalTag, resetLastCommit, pushRelease, getGitHubRemoteInfo, tagExists, findMergeCommits, getHeadHash, getHeadInfo, getCurrentBranch, getGitIdentity, git } from "../../../git/index.js";
import { formatIdent, isPlaceholderEmail } from "../../../core/identity.js";
import { resolveGithubToken } from "../../../core/token.js";
import { createGithubRelease, interactiveGithubLogin } from "../../../integrations/github.js";
import { publishPackage } from "../../../integrations/npm.js";
import { runAfterRelease, type ReleaseResult } from "../../../plugins/index.js";
import { saveCheckpoint, clearCheckpoint, loadCheckpoint, buildReleaseCommitMessage, classifyReleaseCommit, type ReleaseState } from "../../../core/checkpoint.js";
import { getDependents, type WorkspacePackage } from "../../../core/workspace.js";
import type { TagmanConfig } from "../../../config.js";
import { formatTag } from "../../../core/tag-scheme.js";
import { t } from "../../../i18n/index.js";
import { wizardSelect, SELECT_BACK } from "../wizard-select.js";
import { ReportedError, HeadlessError } from "../../../ui/mode.js";
import type { ReleaseOutcome, ReleasedPackage } from "../../../ui/run.js";

export type ExecuteOptions = {
  dryRun?: boolean;
  json?: boolean;
  push?: boolean;
  yes?: boolean;
};

function releasedPackages(state: Map<string, ReleaseState>, config: TagmanConfig): ReleasedPackage[] {
  return Array.from(state.entries()).map(([name, d]) => ({
    name,
    previousVersion: d.pkg.manifest.version,
    newVersion: d.newVersion,
    tag: formatTag(name, d.newVersion, config.tagName),
  }));
}

function previewRelease(state: Map<string, ReleaseState>, config: TagmanConfig): void {
  p.log.info(t().execute.dryRunHeader);
  for (const [pkgName, details] of state.entries()) {
    const tagName = formatTag(pkgName, details.newVersion, config.tagName);
    p.log.info(`  ${pkgName}: ${details.pkg.manifest.version} → ${details.newVersion}  (tag: ${tagName})`);
  }
  p.outro(t().execute.dryRunDone);
}

export async function executeRelease(
  state: Map<string, ReleaseState>,
  allPackages: WorkspacePackage[],
  config: TagmanConfig,
  isRecovered: boolean,
  recoveredStep: "writing" | "committing" | null,
  options: ExecuteOptions = {}
): Promise<"back" | ReleaseOutcome> {
  const { dryRun = false, json = false, push = false, yes = false } = options;

  if (dryRun) {
    previewRelease(state, config);
    return { success: true, dryRun: true, packages: releasedPackages(state, config) };
  }

  // Resolve GitHub context once for use in changelog generation and GitHub Releases.
  const ghInfo = await getGitHubRemoteInfo();
  let ghToken = ghInfo ? await resolveGithubToken(config.github?.token) : null;
  let ghContext = ghInfo
    ? { owner: ghInfo.owner, repo: ghInfo.repo, token: ghToken }
    : undefined;

  // Collect lift commits from all packages (only one package can have them per plan)
  const seen = new Set<string>();
  const dedupedLift = Array.from(state.values())
    .flatMap(d => d.liftCommits ?? [])
    .filter(h => !seen.has(h) && seen.add(h) as unknown as boolean);

  let origHead: string | null = null;
  // HEAD right before the release commit. The release commit is identified as
  // its direct child: the commit message alone repeats across releases of the
  // same packages (see classifyReleaseCommit).
  let headBeforeCommit: string | undefined;

  // Show who will sign the release commit and tags before anything is written,
  // on resume too (#79). Without an identity the commit would fail after the
  // files were written, so stop here; the checkpoint (if any) is kept.
  const identity = await getGitIdentity();
  if (!identity) {
    throw new HeadlessError("git-identity-unknown", t().execute.identityUnknown, 1);
  }
  const { author, committer } = identity;
  const sameIdentity = author.name === committer.name && author.email === committer.email;
  if (sameIdentity) {
    p.log.info(t().execute.identityBoth(formatIdent(author)));
  } else {
    p.log.info(t().execute.identityCommit(formatIdent(author)));
    p.log.info(t().execute.identityTags(formatIdent(committer)));
  }
  if (isPlaceholderEmail(author.email) || isPlaceholderEmail(committer.email)) {
    p.log.warn(t().execute.identitySuspicious);
  }

  // On the recovery path the `reset --hard` already ran before the crash; the
  // reorder's original HEAD lives in the checkpoint. Rehydrate it so a failed
  // cherry-pick during resume can still roll back to it.
  if (isRecovered) {
    const cp = await loadCheckpoint();
    if (cp?.origHead) origHead = cp.origHead;
    headBeforeCommit = cp?.headBeforeCommit;
  }

  if (!isRecovered) {
    // A merge in the reorder plan would make `reset --hard HEAD~N` overshoot the
    // base (it walks first parents only) and cannot be cherry-picked without
    // `-m`. The wizard never plans one; this catches plans saved by older
    // versions (drafts). Checked before asking, so nothing is touched.
    const liftMerges = await findMergeCommits(dedupedLift);
    if (liftMerges.length > 0) {
      const message = t().execute.reorderBlockedMerges(liftMerges.map(h => h.substring(0, 7)).join(", "));
      p.log.error(message);
      throw new ReportedError(message);
    }

    // A new release never reuses a tag: an existing one points to another
    // commit, and pushing it would publish the wrong code. Checked before
    // asking, so nothing is touched. (On resume, existing tags are this
    // release's own, created before the crash, and are skipped below.)
    const plannedTags = Array.from(state.entries())
      .filter(([, d]) => d.tagMessage)
      .map(([name, d]) => formatTag(name, d.newVersion, config.tagName));
    const existingTags: string[] = [];
    for (const tag of plannedTags) {
      if (await tagExists(tag)) existingTags.push(tag);
    }
    if (existingTags.length > 0) {
      throw new HeadlessError("tag-exists", t().execute.tagsAlreadyExist(existingTags.join(", ")), 1, { tags: existingTags });
    }

    if (!yes) {
      const execute = await wizardSelect(
        t().execute.confirmProceed,
        [
          { value: "yes", label: t().execute.confirmYes },
          { value: "no",  label: t().execute.confirmNo },
        ],
        "yes",
        t().execute.goBack,
      );

      if (execute === SELECT_BACK) return "back";
      if (p.isCancel(execute) || execute === "no") {
        p.cancel(t().execute.cancelled);
        return { success: false, reason: "cancelled", message: t().execute.cancelled };
      }
    }

    // If reorder was requested, reset HEAD to remove trailing commits before writing
    if (dedupedLift.length > 0) {
      origHead = (await git.raw(["rev-parse", "HEAD"])).trim();
      await git.raw(["reset", "--hard", `HEAD~${dedupedLift.length}`]);
    }

    await saveCheckpoint("writing", state, { origHead: origHead ?? undefined });
  }

  if (!isRecovered || recoveredStep === "writing") {
    const writingSpinner = p.spinner();
    writingSpinner.start(t().execute.writing);

    const releasedLog: Record<string, string> = {};

    for (const [pkgName, details] of state.entries()) {
      try {
        await updatePackageVersion(details.pkg.dir, details.newVersion);
        await appendToChangelog(pkgName, details.pkg.dir, details.newVersion, details.pkg.manifest.version, details.changelogCommits ?? details.commits, config.tagName, ghContext);
        releasedLog[pkgName] = details.newVersion;

        const dependents = getDependents(pkgName, allPackages);
        for (const dep of dependents) {
          if (state.has(dep.manifest.name)) {
            await updateConsumerDependencies(dep.dir, pkgName, details.newVersion);
          }
        }
      } catch (e) {
        writingSpinner.stop(t().execute.writingError);
        console.error(e);
        throw new ReportedError(`${t().execute.writingError}: ${(e as Error)?.message ?? e}`);
      }
    }

    await logRelease(releasedLog);
    writingSpinner.stop(t().execute.writingDone);
    headBeforeCommit = await getHeadHash();
    await saveCheckpoint("committing", state, { origHead: origHead ?? undefined, headBeforeCommit });
  }

  const commitSpinner = p.spinner();
  commitSpinner.start(t().execute.committing);

  const commitMsg = buildReleaseCommitMessage(state);

  const filesToCommit = Array.from(state.values()).flatMap(d => [
    path.join(d.pkg.dir, "package.json"),
    path.join(d.pkg.dir, "CHANGELOG.md"),
  ]);

  const readCommitState = async () => {
    const head = await getHeadInfo();
    return classifyReleaseCommit({
      head: head.hash,
      headParent: head.parent,
      headMessage: head.subject,
      expectedMessage: commitMsg,
      headBeforeCommit,
    });
  };

  const failBeforeTags = (message: string): never => {
    commitSpinner.stop(t().execute.commitSpinnerError);
    p.log.error(message);
    throw new ReportedError(message);
  };

  if (isRecovered) {
    // Idempotent resume: the crash may have happened before or after the
    // commit. Skip re-committing only when HEAD is provably this release's
    // commit; if HEAD moved outside tagman, stop and keep the checkpoint.
    const commitState = await readCommitState();
    if (commitState === "unexpected") failBeforeTags(t().execute.resumeHeadMoved);
    if (commitState === "missing") await createReleaseCommit(filesToCommit, commitMsg);
  } else {
    // A new release always commits. Comparing HEAD's message here skipped the
    // commit whenever the previous release had the same packages, and the
    // tags landed on the previous release commit.
    await createReleaseCommit(filesToCommit, commitMsg);
  }

  // Tags go only on this run's release commit. This also guarantees that the
  // revert below (resetLastCommit) can only undo this release's commit.
  if ((await readCommitState()) !== "present") failBeforeTags(t().execute.releaseCommitNotAtHead);

  const createdTags: string[] = [];
  try {
    for (const [pkgName, details] of state.entries()) {
      if (details.tagMessage) {
        const tagName = formatTag(pkgName, details.newVersion, config.tagName);
        // Idempotent resume: skip tags already created before the crash. A new
        // release never gets here with an existing tag (checked before writing).
        if (!(await tagExists(tagName))) {
          await createAnnotatedTag(tagName, details.tagMessage);
        }
        createdTags.push(tagName);
      }
    }
  } catch (e: any) {
    commitSpinner.stop(t().execute.tagsSpinnerError);
    p.log.error(t().execute.tagsError(e.message));
    p.log.warn(t().execute.reverting);
    for (const tag of createdTags) {
      try { await deleteLocalTag(tag); } catch { /* ignorar */ }
    }
    try { await resetLastCommit(); } catch { /* ignorar */ }
    p.log.error(t().execute.revertedGit);
    throw new ReportedError(t().execute.tagsError(e.message));
  }

  commitSpinner.stop(t().execute.commitDone);
  await clearCheckpoint();

  // Reorder: cherry-pick the lifted commits back on top of the release commit
  if (dedupedLift.length > 0) {
    const liftSpinner = p.spinner();
    liftSpinner.start(t().execute.reorderLifting);
    try {
      await git.raw(["cherry-pick", ...dedupedLift]);
      liftSpinner.stop(t().execute.reorderDone);
    } catch (e: any) {
      await git.raw(["cherry-pick", "--abort"]).catch(() => {});
      liftSpinner.stop(t().execute.reorderFailed(e.message));
      // Roll back: restore original HEAD (trailing commits + no release commit)
      if (origHead) {
        await git.raw(["reset", "--hard", origHead]);
        for (const tag of createdTags) {
          try { await deleteLocalTag(tag); } catch { /* ignore */ }
        }
      }
      throw new ReportedError(t().execute.reorderFailed(e.message));
    }
  }

  // Only offer to push if at least one tag was actually created (#25)
  let doPush = false;
  if (createdTags.length > 0) {
    doPush = push;
    if (!push && !yes) {
      const shouldPush = await ui.confirm({
        message: t().execute.pushQuestion,
        initialValue: true,
      });
      doPush = !p.isCancel(shouldPush) && shouldPush;
    }

    if (doPush) {
      const warnPushFallback = async () => {
        p.log.warn(t().execute.pushFallback(await getCurrentBranch(), createdTags));
      };
      const pushSpinner = p.spinner();
      pushSpinner.start(t().execute.pushing);
      try {
        await pushRelease(createdTags, ghToken);
        pushSpinner.stop(t().execute.pushDone);
      } catch (e: any) {
        pushSpinner.stop(t().execute.pushSpinnerError);

        // HTTPS+GitHub without credentials: offer interactive login and retry
        // the push with the freshly obtained token (write-path auth).
        let retried = false;
        if (ghInfo?.protocol === "https" && !ghToken && !yes) {
          const login = await ui.confirm({
            message: t().execute.pushHttpsLoginPrompt,
            initialValue: true,
          });
          if (!p.isCancel(login) && login) {
            const loginToken = await interactiveGithubLogin();
            if (loginToken) {
              ghToken = loginToken;
              ghContext = { owner: ghInfo.owner, repo: ghInfo.repo, token: ghToken };
              const retrySpinner = p.spinner();
              retrySpinner.start(t().execute.pushRetrying);
              try {
                await pushRelease(createdTags, ghToken);
                retrySpinner.stop(t().execute.pushDone);
              } catch (e2: any) {
                retrySpinner.stop(t().execute.pushSpinnerError);
                p.log.error(t().execute.pushError(e2.message));
                await warnPushFallback();
              }
              retried = true;
            }
          }
        }

        if (!retried) {
          p.log.error(t().execute.pushError(e.message));
          await warnPushFallback();
        }
      }
    }
  }

  // GitHub Releases
  if (config.github?.createRelease) {
    if (!ghInfo) {
      p.log.warn(t().execute.githubNoRemote);
    } else {
      if (!ghToken) {
        p.log.warn(t().execute.githubNoToken);
        if (!yes) {
          const login = await ui.confirm({
            message: t().execute.githubDeviceLoginPrompt,
            initialValue: true,
          });
          if (!p.isCancel(login) && login) {
            ghToken = await interactiveGithubLogin();
            if (ghToken) {
              ghContext = { owner: ghInfo.owner, repo: ghInfo.repo, token: ghToken };
            }
          }
        }
      }

      if (ghToken) {
        const ghSpinner = p.spinner();
        ghSpinner.start(t().execute.githubCreating);
        const urls: string[] = [];
        let skippedPrerelease = 0;
        for (const [pkgName, details] of state.entries()) {
          if (!details.tagMessage) continue; // skip packages where user declined tag creation (#25)
          // Skip GitHub Release for pre-release versions when config.github.prerelease is false
          if (details.githubPrerelease && !config.github?.prerelease) {
            skippedPrerelease++;
            continue;
          }
          try {
            const tagName = formatTag(pkgName, details.newVersion, config.tagName);
            const isPrerelease = details.githubPrerelease ?? config.github.prerelease ?? false;
            const url = await createGithubRelease({
              token: ghToken,
              owner: ghInfo.owner,
              repo: ghInfo.repo,
              tagName,
              body: details.tagMessage ?? "",
              prerelease: isPrerelease,
            });
            urls.push(url);
          } catch (e: any) {
            p.log.warn(t().execute.githubFailed(pkgName, e.message));
          }
        }
        ghSpinner.stop(t().execute.githubDone(urls.length));
        for (const url of urls) p.log.info(`  ${url}`);
        if (skippedPrerelease > 0) {
          p.log.warn(t().execute.githubSkippedPrerelease);
        }
      }
    }
  }

  // NPM Publishing
  if (config.npm?.publish) {
    const npmSpinner = p.spinner();
    npmSpinner.start(t().execute.npmPublishing);
    for (const [pkgName, details] of state.entries()) {
      try {
        await publishPackage(details.pkg.dir, config.npm.access ?? "public");
        p.log.info(t().execute.npmPublished(pkgName, details.newVersion));
      } catch (e: any) {
        p.log.warn(t().execute.npmFailed(pkgName, e.message));
      }
    }
    npmSpinner.stop(t().execute.npmDone);
  }

  const packages = releasedPackages(state, config);

  // Plugins
  if (config.plugins?.length) {
    const pluginResult: ReleaseResult = { packages };
    await runAfterRelease(config.plugins, pluginResult);
  }

  // The JSON document (when --json) is emitted by runCommand from this outcome
  p.outro(color.green(t().execute.done));
  return { success: true, packages };
}
