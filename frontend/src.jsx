import {Planejamento} from './Planejamento.jsx';
import React,{Suspense,lazy,useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Alert,Box,Button,Card,CircularProgress,CssBaseline,Stack,ThemeProvider,Typography} from '@mui/material';
import {SavingsOutlined} from '@mui/icons-material';
import {createBrowserRouter,Link,Route,RouterProvider,Routes,useLocation,useNavigate} from 'react-router-dom';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import {Field,Form,PreferenciasPage,UsuariosPage} from './Configuracoes.jsx';
import {Dashboard} from './Dashboard.jsx';
import {DecisionCompare,DecisionPower,DecisionPreferences} from './DecisionPanels.jsx';
import {catalogRoutes,cardRoutes,movementRoutes,planningRoutes,decisionRoutes,visibleNavigation} from './navigation.js';
import {Page} from './ui/Page.jsx';
import {MonettaActionBar} from './ui/MonettaActionBar.jsx';
import {monettaTheme} from './ui/theme.js';
import {MonettaNavigationGuard,useMonettaNavigation} from './ui/useMonettaDirtyState.jsx';
import {Workspace} from './ui/Workspace.jsx';
import {createLocalStorageGridPreferences,GridPreferencesEnvironmentProvider} from './shared/components/3TonDataGrid';
import {LookupModalProvider} from './ui/LookupModalProvider.jsx';
import {api} from './monettaApi.js';
const Inteligencia=lazy(()=>import('./Inteligencia.jsx'));

const catalogPages={
  bancos:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.BancosPage}))),
  tipos_conta:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.TiposContaPage}))),
  contas_financeiras:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.ContasFinanceirasPage}))),
  categorias:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.CategoriasPage}))),
  tipos_pagamento:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.TiposPagamentoPage}))),
  cartoes_credito:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.CartoesCadastroPage}))),
  contrapartes:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.ContrapartesPage}))),
  centros_custo:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.CentrosCustoPage}))),
  tags:lazy(()=>import('./Cadastros.jsx').then(m=>({default:m.TagsPage}))),
};
const movementPages={
  Receita:lazy(()=>import('./Financeiro.jsx').then(m=>({default:m.ReceitasPage}))),
  vista:lazy(()=>import('./ComprasVista.jsx')),
  Despesa:lazy(()=>import('./Financeiro.jsx').then(m=>({default:m.DespesasPage}))),
  pagar:lazy(()=>import('./Titulos.jsx').then(m=>({default:m.ContasPagarPage}))),
  central:lazy(()=>import('./CentralFinanceira.jsx')),
  faturas_cartoes:lazy(()=>import('./FaturasCartoes.jsx')),
  receber:lazy(()=>import('./Titulos.jsx').then(m=>({default:m.ContasReceberPage}))),
  recorrencias:lazy(()=>import('./Recorrencias.jsx')),
  receitas_recorrentes:lazy(()=>import('./Recorrencias.jsx').then(m=>({default:m.ReceitasRecorrentesPage}))),
  transferencias:lazy(()=>import('./Financeiro.jsx').then(m=>({default:m.TransferenciasPage}))),
  extrato:lazy(()=>import('./Financeiro.jsx').then(m=>({default:m.ExtratoPage}))),
  conciliacao:lazy(()=>import('./Financeiro.jsx').then(m=>({default:m.ConciliacaoPage}))),
};
const cardPages={
  cartoes:lazy(()=>import('./Cartoes.jsx').then(m=>({default:m.MeusCartoesPage}))),
  faturas:lazy(()=>import('./Cartoes.jsx').then(m=>({default:m.FaturasPage}))),
  compras:lazy(()=>import('./Cartoes.jsx').then(m=>({default:m.ComprasParceladasPage}))),
  futuro:lazy(()=>import('./Cartoes.jsx').then(m=>({default:m.CompromissosFuturosPage}))),
};

const gridPreferences=createLocalStorageGridPreferences(undefined,'monetta:grid-prefs');
const createGridRepository=()=>gridPreferences;

function App(){
  const [user,setUser]=useState(null);
  const dark=user?.tema==='dark',theme=useMemo(()=>monettaTheme(dark?'dark':'light'),[dark]);
  return <ThemeProvider theme={theme}><CssBaseline/>
    <MonettaNavigationGuard><Session {...{user,setUser,dark}}/></MonettaNavigationGuard>
  </ThemeProvider>;
}
function Session({user,setUser,dark}){
  const location=useLocation(),navigate=useNavigate(),requestNavigation=useMonettaNavigation();
  const [loading,setLoading]=useState(true),[groups,setGroups]=useState([]),[error,setError]=useState('');
  async function reload(){setUser(await api('me'));}
  useEffect(()=>{
    const clear=()=>{setUser(null);setGroups([]);};
    window.addEventListener('sessao-encerrada',clear);
    reload().catch(ex=>{if(ex.message!=='Sessão encerrada. Entre novamente.')setError(ex.message);}).finally(()=>setLoading(false));
    return()=>window.removeEventListener('sessao-encerrada',clear);
  },[]);
  const userId=user?.id,groupId=user?.grupo_id,changeRequired=user?.trocar_senha;
  const gridEnvironment=useMemo(()=>userId?{
    userId,screen:location.pathname.replace(/\/+$/,'')||'/',createRepository:createGridRepository,
  }:null,[userId,location.pathname]);
  useEffect(()=>{
    let active=true;
    if(userId&&!changeRequired)api('grupos').then(data=>{if(active)setGroups(data);}).catch(ex=>{if(active)setError(ex.message);});
    return()=>{active=false;};
  },[userId,groupId,changeRequired]);
  const run=async task=>{try{setError('');await task();}catch(ex){setError(ex.message);}};
  const logout=()=>requestNavigation(()=>run(async()=>{await api('logout','POST');setUser(null);setGroups([]);navigate('/',{replace:true});}));
  const changeGroup=id=>requestNavigation(()=>run(async()=>{await api('grupo','PUT',{id});await reload();navigate('/');}));
  const toggleTheme=()=>run(async()=>{await api('tema','PUT',{tema:dark?'light':'dark'});await reload();});
  const password=<Form protectChanges submit={async v=>{if(v.nova!==v.repetir)throw Error('As senhas precisam coincidir.');await api('senha','POST',v);await reload();}}>
    <Field name="atual" type="password" label="Senha atual" autoComplete="current-password"/>
    <Field name="nova" type="password" label="Nova senha (mínimo de 12 caracteres)" autoComplete="new-password"/>
    <Field name="repetir" type="password" label="Confirmar nova senha" autoComplete="new-password"/>
  </Form>;
  const movementParams=new URLSearchParams(location.search);
  const openNew=movementParams.get('novo')==='1';
  movementParams.delete('recorrencia');
  return <>
    {loading?<Box sx={{display:'grid',minHeight:'100dvh',placeItems:'center'}}><CircularProgress aria-label="Carregando sessão"/></Box>:
      !user||changeRequired?<Box sx={{display:'grid',minHeight:'100dvh',placeItems:'center',p:4}}>
        <Card variant="outlined" sx={{width:'min(100%,420px)',p:{xs:5,sm:8}}}><Stack spacing={4}>
          <Stack direction="row" gap={2} alignItems="center" color="primary.main"><SavingsOutlined/><Typography variant="h6" fontWeight={800}>Monetta</Typography></Stack>
          <Typography variant="h1">{user?'Altere sua senha inicial':'Acesse sua conta'}</Typography>
          {error&&<Alert severity="error">{error}</Alert>}
          {user?<>{password}<Button onClick={logout}>Sair</Button></>:<Form submit={async values=>{setError('');setUser(await api('login','POST',values));}}>
            <Field name="login" label="Login" autoComplete="username"/><Field name="senha" label="Senha" type="password" autoComplete="current-password"/>
          </Form>}
        </Stack></Card>
      </Box>:<Workspace groups={visibleNavigation(user)} path={location.pathname.replace(/\/+$/,'')||'/'} user={user} dark={dark} toggleTheme={toggleTheme} logout={logout}>
        {error&&<Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}
        <LookupModalProvider key={userId+':'+groupId+':'+location.pathname} {...{api,user}}>
        <GridPreferencesEnvironmentProvider value={gridEnvironment}><Suspense fallback={<CircularProgress aria-label="Carregando página"/>}><Routes key={groupId}>
          <Route path="/" element={<Dashboard api={api} user={user}/>}/>
          {planningRoutes.map(([slug,title,tipo])=><Route key={slug} path={'/planejamento/'+slug} element={<Planejamento key={slug} api={api} user={user} tipo={tipo} title={title}/>}/>)}
          {decisionRoutes.map(([slug,title,tipo])=><Route key={slug} path={'/planejamento/'+slug} element={tipo==='poder'?<DecisionPower api={api} title={title}/>:tipo==='comparacao'?<DecisionCompare api={api} title={title}/>:<Inteligencia key={slug} api={api} user={user} tipo={tipo==='historico'?'simulacao':tipo} title={title} historyOnly={tipo==='historico'}/>}/>)}
          {catalogRoutes.map(([slug,,type])=>{const Screen=catalogPages[type];return <Route key={slug} path={'/cadastros/'+slug} element={<Screen api={api} user={user}/>}/>;})}
          {movementRoutes.map(([slug,,type])=>{
            const Screen=movementPages[type];
            const screenKey=['pagar','receber','faturas_cartoes','central'].includes(type)?slug:
              ['Receita','Despesa'].includes(type)?movementParams.toString():location.search;
            return <Route key={slug} path={'/movimentacoes/'+slug} element={<Screen key={screenKey} api={api} user={user} openNew={openNew}/>}/>;
          })}
          {cardRoutes.map(([slug,,type])=>{const Screen=cardPages[type];return <Route key={slug} path={'/cartoes/'+slug} element={<Screen api={api} user={user}/>}/>;})}
          <Route path="/configuracoes/monetta-decision" element={<DecisionPreferences api={api} title="Preferências do Monetta Decision"/>}/>
          <Route path="/configuracoes/usuarios" element={user.perfil==='Administrador'?<UsuariosPage api={api} user={user}/>:<Page title="Acesso restrito"><Alert severity="warning">Esta página é exclusiva para administradores da família.</Alert><MonettaActionBar actions={[{action:'back',label:'Voltar à visão geral',component:Link,to:'/'}]}/></Page>}/>
          <Route path="/configuracoes/preferencias" element={<PreferenciasPage user={user} groups={groups} toggleTheme={toggleTheme} changeGroup={changeGroup} passwordForm={password}/>}/>
          <Route path="*" element={<Page title="Página não encontrada"><MonettaActionBar actions={[{action:'back',label:'Voltar à visão geral',component:Link,to:'/'}]}/></Page>}/>
        </Routes></Suspense></GridPreferencesEnvironmentProvider></LookupModalProvider>
      </Workspace>}
  </>;
}
const router=createBrowserRouter([{path:'*',element:<App/>}]);
createRoot(document.getElementById('root')).render(<RouterProvider router={router}/>);



