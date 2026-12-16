// Runs on `git commit` through the Husky pre-commit hook: fix what can be fixed in the staged
// files, then type-check the whole project once (types can break files you didn't touch).
const config = {
  '*.{ts,tsx,mjs,js}': ['eslint --fix', 'prettier --write'],
  '*.{json,css,yml,yaml}': ['prettier --write'],
  '*.{ts,tsx}': () => 'npm run typecheck',
};

export default config;
