import {basename} from "node:path";
import {globbySync} from "globby";
import {readFileSync} from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

function findPackages() {
  const patterns = pkg.workspaces.packages.map((pkgPattern) => {
    return `${pkgPattern}/package.json`;
  });

  let pkgs = globbySync(patterns, {
    cwd: process.cwd()
  });

  return pkgs.map((pkg) => {
    return basename(pkg.replace("/package.json", ""));
  });
}

// Rule severity: 0 = disabled, 1 = warning, 2 = error (`@commitlint/types` is not a direct dependency).
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", findPackages()],
    "header-max-length": [0, "always", 120],
    "footer-max-line-length": [0, "always", 200],
    "body-max-line-length": [0, "always", 300]
  },
  ignores: [
    (message) =>
      message.includes("[skip ci]") ||
      !!message.match(
        /^((feat|fix|hotfix|tech|bugfix)\/(([0-9]+)\.?)+(\.[a-zA-Z]+)+) \(#+([0-9]+)\)/g // merge commits (matching a branch name, eg. 'feat/999.bla.bla (#123)')
      )
  ]
};
