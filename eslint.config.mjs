import stylistic from '@stylistic/eslint-plugin'
import tsParser from '@typescript-eslint/parser'

export default [
    {
        files: ['src/**/*.ts'],
        languageOptions: {
            parser: tsParser,
        },
        plugins: {
            '@stylistic': stylistic,
        },
        rules: {
            '@stylistic/newline-per-chained-call': ['error', { ignoreChainWithDepth: 1 }],
            '@stylistic/indent': ['error', 4],
        },
    },
]
