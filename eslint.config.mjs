import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "apps/web/**",
      "**/.next/**",
      "**/coverage/**",
      "**/.local-data/**",
      "**/.localdata/**",
      "**/.local-storage/**",
      "**/.shared-local-data/**",
      "**/.shared-local-storage/**",
      "**/.worktrees/**",
      "**/.dsh-ops/**",
    ],
  },
  ...tseslint.configs.recommended,
);
