import React, {useEffect, useState} from 'react';
import {AppBar, Box, Collapse, Divider, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Stack, Toolbar, Tooltip, Typography, useMediaQuery} from '@mui/material';
import {DarkModeOutlined, ExpandLess, ExpandMore, LightModeOutlined, Logout, Menu as MenuIcon, SavingsOutlined} from '@mui/icons-material';
import {Link} from 'react-router-dom';

const drawerWidth = 268;
const height = {xs: '56px', sm: '64px'};
function NavigationGroup({group, path, close}) {
  const active = group.items.some(item => item.path === path);
  const [expanded, setExpanded] = useState(active);
  useEffect(() => { if (active) setExpanded(true); }, [path, active]);
  return <>
    <ListItemButton onClick={() => setExpanded(value => !value)} aria-expanded={expanded} selected={active}>
      <ListItemIcon sx={{minWidth: 34, color: 'inherit'}}><group.icon fontSize="small"/></ListItemIcon>
      <ListItemText primary={group.label} slotProps={{primary: {variant:'body2', fontWeight: active ? 800 : 700}}}/>
      {expanded ? <ExpandLess fontSize="small"/> : <ExpandMore fontSize="small"/>}
    </ListItemButton>
    <Collapse in={expanded} unmountOnExit>
      <List disablePadding sx={{ml: 4, pl: 2, borderLeft: 1, borderColor: 'divider', mt: 1, mb: 2}}>
        {group.items.map(item => <ListItemButton key={item.path} component={Link} to={item.path}
          onClick={close} selected={path === item.path} aria-current={path === item.path ? 'page' : undefined}
          sx={{py: 1.25, minHeight: 34}}>
          {item.icon&&<ListItemIcon sx={{minWidth:28,color:'inherit'}}><item.icon fontSize="small"/></ListItemIcon>}
          <ListItemText primary={item.label} slotProps={{primary:{variant:'body2', fontWeight: path === item.path ? 800 : 600}}}/>
        </ListItemButton>)}
      </List>
    </Collapse>
  </>;
}
export function Workspace({groups, path, user, dark, toggleTheme, logout, children}) {
  const desktop = useMediaQuery(theme => theme.breakpoints.up('md'));
  const [wide, setWide] = useState(true);
  const [mobile, setMobile] = useState(false);
  const active = groups.find(group => group.items.some(item => item.path === path));
  const label = active?.items.find(item => item.path === path)?.label;
  const open = desktop ? wide : mobile;

  return <Box sx={{height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden'}}>
    <AppBar position="static" color="inherit" elevation={0} sx={{borderBottom: 1, borderColor:'divider', zIndex: theme => theme.zIndex.drawer + 1}}>
      <Toolbar sx={{height, minHeight: height, gap: 2}}>
        <Tooltip title={open ? 'Recolher menu' : 'Abrir menu'}><IconButton aria-label="Alternar menu" aria-expanded={open}
          onClick={() => desktop ? setWide(!wide) : setMobile(!mobile)}><MenuIcon/></IconButton></Tooltip>
        <Typography component="span" variant="h6" noWrap sx={{flex: 1}}>{label || 'Monetta'}</Typography>
        <Box sx={{display:{xs:'none',sm:'block'}, textAlign:'right', minWidth:0, maxWidth:'36%'}}>
          <Typography variant="body2" fontWeight={800} noWrap>{user.nome}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" noWrap>{user.familia} · {user.perfil}</Typography>
        </Box>
        <Tooltip title={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}><IconButton aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'} onClick={toggleTheme}>{dark ? <LightModeOutlined/> : <DarkModeOutlined/>}</IconButton></Tooltip>
        <Tooltip title="Sair"><IconButton aria-label="Sair" onClick={logout}><Logout/></IconButton></Tooltip>
      </Toolbar>
    </AppBar>
    <Box sx={{flex:1, minHeight:0, display:'flex'}}>
      <Drawer variant={desktop ? 'persistent' : 'temporary'} open={open} onClose={() => setMobile(false)}
        sx={{width: desktop && wide ? drawerWidth : 0, flexShrink: 0,
          transition: theme => theme.transitions.create('width'),
          '& .MuiDrawer-paper': {width: {xs: 'min(100%, 320px)', sm: drawerWidth}, top: height, height: 'auto', bottom: 0}}}>
        <Stack direction="row" alignItems="center" gap={3} sx={{p: 5}}>
          <Box sx={{p: 2, display:'flex', bgcolor:'primary.main', color:'primary.contrastText', borderRadius: 2}}><SavingsOutlined/></Box>
          <Box><Typography variant="h6" fontWeight={800}>Monetta</Typography><Typography variant="caption" color="text.secondary">Gestão financeira</Typography></Box>
        </Stack>
        <Divider/>
        <List component="nav" aria-label="Menu principal" sx={{px: 3, py: 3}}>
          {groups.map(group => <NavigationGroup group={group} path={path} key={group.label} close={() => setMobile(false)}/>)}
        </List>
      </Drawer>
      <Box component="main" key={path} sx={{flex:1,minWidth:0,minHeight:0,overflow:'auto',p:{xs:3,sm:5,lg:6}}}>
        <Stack sx={{minWidth:0, width:'100%', height:'100%'}} spacing={3}>
          {active && <Typography color="text.secondary" variant="caption" component="div" aria-label="Localização">{active.label} / {label}</Typography>}
          {children}
        </Stack>
      </Box>
    </Box>
  </Box>;
}
