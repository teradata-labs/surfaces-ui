import { REPOSITORY } from "./guides.js";
import { hrefOf } from "./routes.js";

const NPM = "https://www.npmjs.com/org/surfaces-ui";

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
