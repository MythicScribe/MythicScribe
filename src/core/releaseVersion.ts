/** `major.minor.patch`, with no leading zero and a patch of at most three digits. */
const RELEASE_VERSION = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d{0,2})$/;

/**
 * Whether this is the version of a Release: `major.minor.patch`, with a patch below 1000. A Nightly
 * has its commit number there, which is 1000 or more, and a Dev build has a prerelease part
 * (docs/releasing.md, "The version of each build").
 */
export function isReleaseVersion(version: string): boolean {
    return RELEASE_VERSION.test(version);
}
