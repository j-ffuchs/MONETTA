import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button,CssBaseline,Dialog,DialogContent,DialogTitle,Stack,TextField,ThemeProvider} from '@mui/material';
import {MonettaLookup} from '../../../frontend/ui/MonettaLookup.jsx';
import {monettaTheme} from '../../../frontend/ui/theme.js';
import {LookupModalProvider} from '../../../frontend/ui/LookupModalProvider.jsx';
import {useCategoriaCredor} from '../../../frontend/useCategoriaCredor.js';
import {RecordDialog} from '../../../frontend/ui/Page.jsx';

const options=[
  {id:'cartao-a',nome:'Cartão de crédito Nubank'},
  {id:'cartao-b',nome:'Cartão de crédito Nubank'},
  {id:'conta',nome:'Conta financeira corrente'},
];

function Fixture(){
  const [value,setValue]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [submitted,setSubmitted]=useState(null);
  return <ThemeProvider theme={monettaTheme('dark')}><CssBaseline/>
    <Dialog open aria-labelledby="title"><DialogTitle id="title">Seleção de registros</DialogTitle>
      <DialogContent><Stack component="form" spacing={3} sx={{pt:2}} onSubmit={event=>{
        event.preventDefault();setSubmitted([...new FormData(event.currentTarget)]);
      }}>
        <MonettaLookup label="Registro" name="registro" required options={options} value={value} onChange={setValue}/>
        <MonettaLookup label="Registro opcional" name="opcional" options={loaded?options:undefined} loading={!loaded} defaultValue="conta"/>
        <MonettaLookup label="Registros múltiplos" name="tags" options={options} multiple defaultValue={['cartao-b']}/>
        <TextField label="Observação"/>
        <Button onClick={()=>setLoaded(true)}>Receber opções</Button>
        <Button onClick={()=>setValue('cartao-a')}>Preencher registro</Button>
        <Button type="submit">Salvar</Button>
        {submitted&&<output>{JSON.stringify(submitted)}</output>}
      </Stack></DialogContent>
    </Dialog>
  </ThemeProvider>;
}

const catalogs={categorias:[
  {id:'initial',nome:'Despesa existente',ativo:true,natureza:'Despesa',versao:1},
  {id:'parent-out',nome:'Grupo superior de despesa',ativo:true,natureza:'Despesa'},
  {id:'parent-in',nome:'Grupo superior de receita',ativo:true,natureza:'Receita'}
],contrapartes:[]};
const originOptions={categorias:[...catalogs.categorias],contrapartes:[]};
async function api(path,method='GET',body){
  const [,entity,target]=path.split('/');
  const rows=catalogs[entity];
  if(method==='GET')return target==='opcoes'?[...rows]:rows.find(row=>row.id===target);
  if(body.nome==='Falha simulada')throw Error('Cadastro temporariamente indisponível.');
  if(entity==='categorias'&&method==='POST'&&body.nome==='Despesa existente'){
    throw Object.assign(Error('Já existe uma categoria equivalente.'),{categoriaEquivalente:'initial'});
  }
  const id=target??String(rows.length+1);
  const record={...body,id,versao:1};
  const index=rows.findIndex(row=>row.id===id);
  if(index<0)rows.push(record);
  else rows[index]=record;
  return record;
}

function Movements(){
  const category=useCategoriaCredor(originOptions,'Despesa');
  const [origin,setOrigin]=useState(true);
  return origin?<RecordDialog title="Lançar despesa" onClose={()=>setOrigin(false)}>
    <Stack spacing={2} sx={{pt:2}}>
      <TextField label="Descrição da despesa"/>
      <MonettaLookup entity="contrapartes" label="Credor" allowCreate allowEdit options={originOptions.contrapartes}
        onChange={category.escolher}/>
      <MonettaLookup entity="categorias" label="Categoria da despesa" allowCreate allowEdit
        value={category.categoria} onChange={category.manual} options={originOptions.categorias}
        filters={row=>row.ativo&&row.natureza==='Despesa'}/>
      <MonettaLookup entity="categorias" label="Somente leitura" readOnly allowCreate allowEdit
        value="initial"/>
    </Stack>
  </RecordDialog>:<Button onClick={()=>setOrigin(true)}>Abrir lançamento</Button>;
}
function IntegratedFixture(){
  const params=new URLSearchParams(window.location.search);
  return <ThemeProvider theme={monettaTheme(params.get('theme')??'light')}><CssBaseline/>
    <LookupModalProvider api={api} user={{perfil:params.get('role')??'Financeiro'}}>
      <Movements/>
    </LookupModalProvider>
  </ThemeProvider>;
}

createRoot(document.getElementById('root')).render(window.location.hash==='#integrated'?<IntegratedFixture/>:<Fixture/>);
