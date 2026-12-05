// The desk's look: custom properties every element reads (they reach inside shadow roots), and the layout of the
// page around the elements. Light and dark; text and controls read at 4.5:1 or more on their backgrounds.
export const deskTheme = `
  :host, :root {
    --desk-bg: #f6f7f9; --desk-surface: #ffffff; --desk-input: #ffffff; --desk-text: #1d2433; --desk-muted: #4a5468;
    --desk-border: #d5d9e0; --desk-border-strong: #6b7385; --desk-accent: #1f5fbf; --desk-accent-text: #1a52a6; --desk-on-accent: #ffffff;
    --desk-focus: #1f5fbf; --desk-error: #b3261e; --desk-on-error: #ffffff; --desk-error-bg: #fbeae9;
    --desk-warning: #8a5a00; --desk-warning-bg: #fdf3dc; --desk-info: #1f5fbf; --desk-info-bg: #e8f0fb; --desk-success: #1e6b3a; --desk-success-bg: #e6f4ea;
  }
  :host([mode="dark"]), :root[data-mode="dark"] {
    --desk-bg: #111418; --desk-surface: #1b1f26; --desk-input: #11151a; --desk-text: #e8ebf0; --desk-muted: #b4bccb;
    --desk-border: #323844; --desk-border-strong: #8790a0; --desk-accent: #8ab4f8; --desk-accent-text: #8ab4f8; --desk-on-accent: #0d1b33;
    --desk-focus: #8ab4f8; --desk-error: #f2b8b5; --desk-on-error: #3b0a07; --desk-error-bg: #3a1c1b;
    --desk-warning: #f0c060; --desk-warning-bg: #352a12; --desk-info: #8ab4f8; --desk-info-bg: #18243a; --desk-success: #8fd19e; --desk-success-bg: #15291b;
  }
  :host { display: block; min-height: 100vh; background: var(--desk-bg); color: var(--desk-text); font: 16px/1.5 system-ui, sans-serif; }
  .desk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; background: var(--desk-surface); border-bottom: 1px solid var(--desk-border); }
  .desk-bar p { margin: 0 16px 0 0; font-weight: 700; font-size: 1.125rem; }
  .desk-bar a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; border-radius: 6px; color: var(--desk-accent-text); font-weight: 600; text-decoration: none; }
  .desk-bar a[aria-current="page"] { outline: 2px solid var(--desk-accent); outline-offset: -2px; }
  .desk-bar a:focus-visible, .desk-link:focus-visible { outline: 3px solid var(--desk-focus); outline-offset: 2px; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px; }
  .desk-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .desk-stack.row { flex-direction: row; flex-wrap: wrap; }
  .desk-press { display: grid; gap: 8px; justify-items: start; }
  h1 { margin: 0; font-size: 2rem; line-height: 1.2; }
  h2.desk-h2 { margin: 0; font-size: 1.25rem; }
  p.desk-text { margin: 0; } p.desk-text.secondary { color: var(--desk-muted); }
  .desk-link { color: var(--desk-accent-text); }
  hr { width: 100%; border: 0; border-top: 1px solid var(--desk-border); }
  .sf-app-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;
