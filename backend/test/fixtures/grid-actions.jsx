import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button,TextField,ThemeProvider} from '@mui/material';
import {MonettaGrid,useMonettaGridChange} from '../../../frontend/shared/components/3TonDataGrid/MonettaGrid.jsx';
import {FilterDialog} from '../../../frontend/ui/FilterDialog.jsx';
import {DeleteDialog,RecordDialog} from '../../../frontend/ui/Page.jsx';
import {monettaTheme} from '../../../frontend/ui/theme.js';

const columns=[{key:'nome',label:'Nome'},{key:'valor',label:'Valor',valueType:'text',editable:true}];
const readColumns=[columns[0],
  {key:'saldo',label:'Saldo',aggregate:'sum',render:row=><strong>{row.saldo}</strong>},
  {key:'variacao',label:'Variação',valueType:'decimal'},
  {key:'codigo',label:'Código',valueType:'text'},
];
const readRows=[
  {id:'x',nome:'Somente consulta',saldo:'-10.25',variacao:'-1,25',codigo:'-12'},
  {id:'y',nome:'Valor positivo',saldo:'2.25',variacao:'0,00'},
  {id:'z',nome:'Valor vazio',saldo:null},
];

function Fixture(){
  const [rows,setRows]=useState([{id:'a',nome:'Alfa',valor:'10'},{id:'b',nome:'Beta',valor:'20',locked:true},{id:'c',nome:'Gama',valor:'30'}]);
  const [change,changed]=useMonettaGridChange();
  const [editor,edit]=useState(null),[deleted,requestDelete]=useState(null),[view,show]=useState('');
  const [filters,setFilters]=useState({}),[dark,setDark]=useState(false);
  const [requests,count]=useState(0),[inline,commit]=useState(0);
  const [refreshes,countRefresh]=useState(0);
  async function run(){
    count(value=>value+1);
    await new Promise(resolve=>{window.finishGridAction=resolve;});
    throw new Error('Falha do serviço de teste.');
  }
  function save(){
    if(editor.id){
      setRows(current=>current.map(row=>row.id===editor.id?editor:row));
      changed('edit',editor.id);
    }else{
      const id='novo-'+rows.length;
      setRows(current=>[...current,{...editor,id,valor:'40'}]);
      changed('insert',id);
    }
    edit(null);
  }
  return <ThemeProvider theme={monettaTheme(dark?'dark':'light')}>
    <Button onClick={()=>setDark(value=>!value)}>Tema</Button>
    <output aria-label="Chamadas">{requests}</output>
    <output aria-label="Edições inline">{inline}</output>
    <output aria-label="Atualizações">{refreshes}</output>
    <MonettaGrid label="Lançamentos de teste" gridId="grid-actions-fixture" rows={rows}
      columns={columns} recordChange={change} fillHeight={false} persistPreferences={false}
      editMode="cell" onEditCommit={()=>commit(value=>value+1)} onRefresh={()=>{
        countRefresh(value=>value+1);setRows(current=>current.map(row=>({...row})));
      }}
      onAdd={()=>edit({nome:''})} recordActions={{edit:row=>row.locked?'Registro protegido.':'Alteração indisponível.',
        delete:row=>row.locked?'Registro protegido.':'Exclusão indisponível.'}}
      actions={row=>[
        ...(!row.locked?[{id:'edit',label:'Alterar',run:()=>edit(row)},{id:'delete',label:'Excluir definitivamente',run:()=>requestDelete(row)}]:[]),
        {id:'pay',label:'Ação assíncrona',toolbar:true,run},
      ]}
      toolbar={<FilterDialog values={filters} onApply={setFilters}>
        {(draft,update)=><TextField label="Busca do filtro" value={draft.busca??''} onChange={event=>update('busca',event.target.value)}/>}
      </FilterDialog>}/>
    <MonettaGrid label="Consulta de teste" gridId="grid-read-fixture" rows={readRows}
      columns={readColumns} fillHeight={false} persistPreferences={false} recordActions={{defaultAction:'view'}}
      actions={row=>[{id:'view',label:'Consultar',run:()=>show(row.nome)}]}/>
    {editor&&<RecordDialog title={editor.id?'Alterar '+editor.nome:'Incluir lançamento'} onClose={()=>edit(null)}
      actions={()=>[{action:'save',onClick:save},{action:'cancel',onClick:()=>edit(null)}]}>
      <TextField label="Descrição" value={editor.nome} onChange={event=>edit({...editor,nome:event.target.value})}/>
    </RecordDialog>}
    {view&&<RecordDialog title={view} onClose={()=>show('')}/>}
    {deleted&&<DeleteDialog record={deleted.nome} onCancel={()=>requestDelete(null)} onConfirm={()=>{
      setRows(current=>current.filter(row=>row.id!==deleted.id));
      changed('delete',deleted.id);
      requestDelete(null);
    }}/>}
  </ThemeProvider>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
