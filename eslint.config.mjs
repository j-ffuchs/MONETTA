import globals from 'globals';
import react from 'eslint-plugin-react';

export default [
  {ignores:['**/node_modules/**','**/dist/**']},
  {
    files:['frontend/**/*.{js,jsx}'],
    languageOptions:{globals:globals.browser,parserOptions:{ecmaFeatures:{jsx:true}}},
    plugins:{react},
    rules:{
      'no-undef':'error',
      'no-unused-vars':['error',{args:'after-used'}],
      'no-dupe-keys':'error',
      'no-unreachable':'error',
      'react/jsx-uses-vars':'error',
      'react/jsx-uses-react':'error',
    },
  },
];
