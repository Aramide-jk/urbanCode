import { createGlobalStyle } from "styled-components";

export const GlobalStyle = createGlobalStyle`
  *, ::before, ::after {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  /* ============================================================
     URBANCODE — Architectural & Engineering Design Tokens
     Aesthetic: Warm cream, deep structural navy, wine accent, crisp slate
     ============================================================ */
  :root {
    /* Surfaces */
    --uc-cream:          #F5F1E9;
    --uc-paper:          #FFFDF9;
    --uc-surface-subtle: #EFECE4;
    --uc-navy:           #10263F;
    --uc-navy-deep:      #0B1D30;
    --uc-navy-soft:      #183955;
    --uc-wine:           #7D263B;
    --uc-wine-hover:     #671E2F;
    --uc-wine-wash:      rgba(125, 38, 59, 0.10);

    /* Ink & Typography */
    --uc-ink:            #182737;
    --uc-grey:           #6D7781;
    --uc-grey-light:     #8C96A0;
    --uc-ink-faint:      #A3ACB5;

    /* Dividers & Borders */
    --uc-line:           #D8D4CC;
    --uc-line-light:     #E8E5DD;
    --uc-line-dark:      rgba(16, 38, 63, 0.12);

    /* Operational Status Colors */
    --uc-green:          #2C6B48;
    --uc-green-bg:       #E5F1E9;
    --uc-amber:          #945D12;
    --uc-amber-bg:       #FDF3E2;
    --uc-blue-badge:     #1A4F7A;
    --uc-blue-bg:        #E6F0FA;
    --uc-danger:         #A82A2A;
    --uc-danger-bg:      #FBEBEB;

    /* Typography stacks */
    --font-serif:        Georgia, "Instrument Serif", "Times New Roman", serif;
    --font-sans:         Arial, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --font-mono:         ui-monospace, "SF Mono", Menlo, Consolas, monospace;

    /* Radii */
    --r-xs:              3px;
    --r-sm:              6px;
    --r-md:              10px;
    --r-lg:              14px;
    --r-pill:            999px;

    /* Shadows */
    --shadow-sm:         0 2px 6px rgba(16, 38, 63, 0.05);
    --shadow-md:         0 4px 16px rgba(16, 38, 63, 0.08);
    --shadow-lg:         0 16px 40px rgba(16, 38, 63, 0.12);
  }

  html {
    min-height: 100vh;
    scroll-behavior: smooth;
  }

  body {
    font-family: var(--font-sans);
    background: var(--uc-cream);
    color: var(--uc-ink);
    font-size: 14px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    overflow-x: hidden;
  }

  h1, h2, h3, h4, h5, h6 {
    font-family: var(--font-serif);
    font-weight: 400;
    color: var(--uc-navy);
  }

  a {
    color: inherit;
    text-decoration: none;
  }

  button, input, select, textarea {
    font-family: inherit;
  }

  /* Custom subtle scrollbar */
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-track {
    background: #EDEAE2;
  }
  ::-webkit-scrollbar-thumb {
    background: #C4C0B6;
    border-radius: 3px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: #9D998F;
  }
`;
