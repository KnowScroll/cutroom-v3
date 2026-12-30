import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const doubleCast = {
  selector: "TSAsExpression > TSAsExpression[typeAnnotation.type='TSUnknownKeyword']",
  message: '`as unknown as` turns the type check off: read the value with zod.',
};

const shortComments = {
  create: ({ sourceCode, report }) => ({
    Program() {
      let block = [];
      for (const comment of sourceCode.getAllComments()) {
        const last = block.at(-1);
        const goesOn = last?.type === 'Line' && last.loc.end.line + 1 === comment.loc.start.line;
        block = goesOn && comment.type === 'Line' ? [...block, comment] : [comment];
        const text = block.flatMap(({ value }) => value.split('\n')).filter((l) => /\w/.test(l));
        if (text.length === 5 || (comment.type === 'Block' && text.length > 4)) {
          report({
            loc: block[0].loc,
            message: 'Four lines at most: keep only what the code cannot say.',
          });
        }
      }
    },
  }),
};

const inTests = [
  {
    selector: 'CallExpression[callee.name=/^(setTimeout|setInterval)$/]',
    message: 'No real timers in a test: wait for the event itself.',
  },
  {
    selector: "MemberExpression[object.name=/^(Date|performance)$/][property.name='now']",
    message: 'A test that measures time depends on how busy the computer is: count events.',
  },
  {
    selector:
      'MemberExpression[object.name=/^(test|it|describe)$/][property.name=/^(only|skip|todo)$/]',
    message: 'A test runs or is removed.',
  },
  {
    selector:
      'CallExpression[callee.name=/^(test|it|describe)$/] > ObjectExpression > Property[key.name=/^(only|skip|todo|timeout)$/]',
    message: 'A test runs or is removed, and none has a time limit of its own.',
  },
];

export default tseslint.config(
  {
    ignores: [
      'blocks/',
      'docs/research/',
      'src/inpage/',
      'var/',
      'node_modules/',
      '.claude/worktrees/',
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { cutroom: { rules: { 'short-comments': shortComments } } },
    rules: {
      'no-restricted-syntax': ['error', doubleCast],
      'cutroom/short-comments': 'error',
    },
  },
  {
    files: ['test/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', doubleCast, ...inTests],
      'no-restricted-imports': ['error', 'node:timers', 'node:timers/promises'],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
