import {alpha, createTheme} from '@mui/material/styles';

export function monettaTheme(mode) {
  const dark = mode === 'dark';
  return createTheme({
    spacing: 4,
    shape: {borderRadius: 10},
    palette: {
      mode,
      primary: {main: dark ? '#5eead4' : '#0f766e', contrastText: dark ? '#052e2b' : '#fff'},
      success: {main: dark ? '#86efac' : '#166534', contrastText: dark ? '#052e16' : '#fff'},
      warning: {main: dark ? '#fbbf24' : '#a14b05', contrastText: dark ? '#351a04' : '#fff'},
      error: {main: dark ? '#fca5a5' : '#b91c1c', contrastText: dark ? '#450a0a' : '#fff'},
      background: {default: dark ? '#0d1522' : '#f1f5f4', paper: dark ? '#151e2e' : '#fff'},
      text: {primary: dark ? '#e2e8f0' : '#0f172a', secondary: dark ? '#a7b4c6' : '#475569'},
      divider: dark ? '#303e54' : '#d8e2df',
    },
    typography: {
      fontFamily: 'Manrope, "Segoe UI", sans-serif',
      h1: {fontSize: '1.75rem', fontWeight: 800, lineHeight: 1.25, letterSpacing: '-0.035em'},
      h2: {fontSize: '1.2rem', fontWeight: 800},
      h6: {fontSize: '1rem', fontWeight: 700},
      body2: {fontSize: '0.875rem'},
      button: {textTransform: 'none', fontWeight: 700},
    },
    components: {
      MuiButton: {
        defaultProps: {disableElevation: true},
        styleOverrides: {root: ({theme}) => ({
          minHeight: 38, paddingInline: 12,
          '&[data-monetta-button]': {
            maxWidth: '100%',
            overflowWrap: 'anywhere',
            [theme.breakpoints.down('sm')]: {minHeight: 44},
          },
          '&[data-monetta-exit]': {
            backgroundColor: dark ? '#37465c' : '#e2e8f0',
            color: dark ? '#f1f5f9' : '#1e293b',
            '&:hover': {backgroundColor: dark ? '#475970' : '#cbd5e1'},
            '&.Mui-disabled': {backgroundColor: dark ? '#273448' : '#eff3f7'},
          },
          '&.Mui-focusVisible': {outline: '2px solid currentColor', outlineOffset: 2},
        })},
      },
      MuiTextField: {defaultProps: {size: 'small'}},
      MuiPaper: {styleOverrides: {root: {backgroundImage: 'none'}}},
      MuiTableCell: {
        styleOverrides: {head: ({theme}) => ({
          background: theme.palette.background.paper,
          boxShadow: 'inset 0 -1px ' + theme.palette.divider,
          fontWeight: 800,
        })},
      },
      MuiListItemButton: {
        styleOverrides: {root: ({theme}) => ({
          borderRadius: 8,
          '&.Mui-selected': {backgroundColor: alpha(theme.palette.primary.main, 0.13), color: theme.palette.primary.main},
        })},
      },
      MuiCssBaseline: {styleOverrides: {
        ':focus-visible': {outline: '2px solid currentColor', outlineOffset: 2},
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important'},
        },
      }},
    },
  });
}




