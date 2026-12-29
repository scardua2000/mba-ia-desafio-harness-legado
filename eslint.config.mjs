import tseslint from 'typescript-eslint'

export default [
  {
    files: ['api/**/*.ts', 'api/**/*.mts', 'web/**/*.ts', 'web/**/*.tsx'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
]
