import { hrefOf } from "./routes.js";

/** Where the code is, and the project's own pages. Linked from the bar and the footer of every page. */
export const REPOSITORY = "https://github.com/teradata-labs/surfaces-ui";
const NPM = "https://www.npmjs.com/org/surfaces-ui";

/** GitHub's mark, drawn in the text colour. */
export function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  );
}

/** The bar's link to the repository: the mark and the word, so it is named the same for everyone. */
export function GitHubLink() {
  return (
    <a className="shell-github" href={REPOSITORY} target="_blank" rel="noreferrer noopener">
      <GitHubMark />
      <span>GitHub</span>
    </a>
  );
}

const guide = (page: string) => hrefOf(`docs?page=${page}`);
const outside = { target: "_blank", rel: "noreferrer noopener" } as const;

/** The footer of every page: where to start, where the code and packages are, and the project. */
export function SiteFooter() {
  return (
    <footer className="shell-footer">
      <nav aria-label="Site">
        <section>
          <h2>Start</h2>
          <ul>
            <li><a href={guide("getting-started")}>Getting started</a></li>
            <li><a href={guide("build-an-app")}>Build an app</a></li>
            <li><a href={guide("recipes/README")}>Recipes</a></li>
            <li><a href={guide("agent-integration")}>Agent integration</a></li>
          </ul>
        </section>
        <section>
          <h2>Code</h2>
          <ul>
            <li><a href={REPOSITORY} {...outside}>GitHub</a></li>
            <li><a href={NPM} {...outside}>Packages on npm</a></li>
            <li><a href={guide("packages")}>Which packages to install</a></li>
            <li><a href={`${REPOSITORY}/blob/main/llms.txt`} {...outside}>llms.txt, for agents</a></li>
          </ul>
        </section>
        <section>
          <h2>Project</h2>
          <ul>
            <li><a href={guide("status")}>What is built</a></li>
            <li><a href={guide("accessibility")}>Accessibility</a></li>
            <li><a href={`${REPOSITORY}/issues`} {...outside}>Report a problem</a></li>
            <li><a href={`${REPOSITORY}/blob/main/LICENSE`} {...outside}>Apache 2.0 license</a></li>
          </ul>
        </section>
      </nav>
      <p className="hint">
        Start an app with <code>npx create-surfaces my-app</code>, or install <code>@surfaces-ui/components</code>.
      </p>
    </footer>
  );
}
