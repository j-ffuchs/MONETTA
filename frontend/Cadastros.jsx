import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useState} from 'react';
import {MenuItem,Stack,TextField,Typography} from '@mui/material';
import catalogs from '../shared/cadastros.json';
import {catalogSearchFields,catalogPageSizes} from '../shared/catalog-grid.mjs';
import {serverTagLimits} from '../shared/grid-search-values.mjs';
import {ColorSwatch} from './ui/ColorPicker.jsx';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {Status} from './ui/Status.jsx';
import {ConfirmDialog,DeleteDialog,Feedback,Page,RecordDialog} from './ui/Page.jsx';
import {FilterDialog} from './ui/FilterDialog.jsx';
import {useCatalogGrid} from './useCatalogGrid.js';

import CatalogEditor from './CatalogEditor.jsx';
import {useLookupManager} from './ui/LookupModalProvider.jsx';

const brl=value=>'R$ '+String(value??'0.00').replace(/\B(?=(\d{3})+\.)/g,'.').replace(/\.(\d{2})$/,',$1');
const details = {
  bancos: {key:'codigo',label:'Código bancário'},
  tipos_conta: {key:'classificacao',label:'Classificação',render:row=>row.beneficio?'Benefício de utilização restrita':row.classificacao},
  contas_financeiras: {key:'saldo_atual',label:'Saldo atual',align:'right',render:row=>brl(row.saldo_atual)},
  categorias: {key:'natureza',label:'Natureza',render:row=>[row.natureza,row.superior_nome].filter(Boolean).join(' · ')},
  tipos_pagamento: {key:'exige_cartao',label:'Exige cartão',render:row=>row.exige_cartao?'Sim':'Não'},
  cartoes_credito: {key:'final',label:'Final'},
  contrapartes: {key:'papel',label:'Papel financeiro'},
};

export function CadastroPage({api,type,user}) {
  const lookupManager=useLookupManager();
  const [notice,message]=useState('');
  const [editor,edit]=useState(null),[detail,consult]=useState(null),[confirmation,confirm]=useState(null),[confirmError,failConfirm]=useState('');
  const {busy:saving,begin,end}=useMonettaActionState();
  const [deletion,requestDeletion]=useState(null);
  const canWrite=user.perfil!=='Consulta', {label,fields}=catalogs[type];
  const {status,onStatus,onSearch,reload,loadAll,...grid}=useCatalogGrid(api,type);
  const [recordChange,reportChange]=useMonettaGridChange();

  async function confirmAction(){
    if(!begin())return;
    failConfirm('');
    try {
      if(deletion){
        await api('cadastros/'+type+'/'+deletion.id,'DELETE',{versao:deletion.versao});
        reportChange('delete',deletion.id);
        message('Cadastro excluído definitivamente.');
        requestDeletion(null);
      }else{
        await api('cadastros/'+type+'/'+confirmation.id,'PUT',{versao:confirmation.versao,ativo:!confirmation.ativo});
        message(confirmation.ativo?'Cadastro inativado.':'Cadastro reativado.');
        confirm(null);
      }
      lookupManager?.invalidate(type);
      reload();
    }catch(ex){failConfirm(ex.message);}
    finally{end();}
  }
  const columns=[
    {key:'nome',label:'Nome',compact:true,sortable:true,render:row=><strong>{row.nome}</strong>},
    {key:'cor',label:'Cor',width:92,sortable:false,searchable:false,groupable:false,render:row=><ColorSwatch value={row.cor}/>},
    ...(details[type]?[details[type]]:[]),
    {key:'ativo',label:'Situação',width:124,accessor:row=>row.ativo?'Ativo':'Inativo',render:row=><Status label={row.ativo?'Ativo':'Inativo'}/>},
  ];
  const actions=row=>[
    {id:'view',label:'Consultar',run:()=>consult(row)},
    ...(canWrite?[{id:'edit',label:'Editar',run:()=>edit(row)},{label:row.ativo?'Inativar':'Reativar',run:()=>{failConfirm('');confirm(row);}}]:[]),
    ...(user.perfil==='Administrador'?[{id:'delete',label:'Excluir definitivamente',run:()=>{failConfirm('');requestDeletion(row);}}]:[]),
  ];
  return <Page title={label}>
    <Feedback error={grid.error} notice={notice} clear={()=>message('')}/>
    <MonettaGrid gridId={'cadastros-'+type} label={label} columns={columns} {...grid}
      recordChange={recordChange} onAdd={canWrite?()=>edit({}):undefined}
      recordActions={{edit:canWrite,delete:user.perfil==='Administrador',defaultAction:canWrite?undefined:'view',
        addLabel:type==='contas_financeiras'?'Abrir conta':type==='contrapartes'?'Nova contraparte':'Incluir'}}
      actions={actions} onRefresh={reload} onRetry={reload} dataMode="server" searchTagsMode="server" multiSort={false}
      pageResetKey={status}
      pageSizeOptions={catalogPageSizes} confirmUnfilteredLoad={false}
      searchFields={catalogSearchFields(type)} search={{onChange:onSearch,limits:serverTagLimits}}
      loadAllRowsForExport={loadAll} loadAllRowsForGrouping={loadAll} toolbar={
        <FilterDialog values={{status}} defaults={{status:'todos'}} onApply={next=>onStatus(next.status)}>
          {(draft,change)=><TextField select label="Situação" value={draft.status} onChange={e=>change('status',e.target.value)}>
            <MenuItem value="todos">Todos</MenuItem><MenuItem value="ativo">Ativos</MenuItem><MenuItem value="inativo">Inativos</MenuItem>
          </TextField>}
        </FilterDialog>
      }/>
    {editor&&<CatalogEditor api={api} type={type} row={editor} close={()=>edit(null)}
      saved={result=>{lookupManager?.invalidate(type);reportChange(editor.id?'edit':'insert',result?.id);edit(null);message('Cadastro salvo.');reload();}}/>}
    {detail&&<RecordDialog title={detail.nome} onClose={()=>consult(null)}>
      <Stack gap={2}>{Object.entries(fields).map(([key,field])=><Typography key={key} component="div" variant="body2">
        {field.label}{' · '}{field.type==='color'?<ColorSwatch value={detail[key]}/>:typeof detail[key]==='boolean'?(detail[key]?'Sim':'Não'):detail[key]??'—'}
      </Typography>)}
      {type==='contas_financeiras'&&<Typography>Saldo inicial {brl(detail.saldo_inicial)} · Atual {brl(detail.saldo_atual)}</Typography>}
</Stack>
    </RecordDialog>}
    {confirmation&&<ConfirmDialog variant={confirmation.ativo?'attention':'confirmation'} title={(confirmation.ativo?'Inativar':'Reativar')+' cadastro?'} label={confirmation.ativo?'Inativar':'Reativar'}
      onCancel={()=>confirm(null)} onConfirm={confirmAction} busy={saving} error={confirmError}>{confirmation.nome}</ConfirmDialog>}
    {deletion&&<DeleteDialog record={deletion.nome} description="O cadastro será removido se estiver sem registros vinculados."
      onCancel={()=>requestDeletion(null)} onConfirm={confirmAction} busy={saving} error={confirmError}/>}
  </Page>;
}

export const BancosPage=props=><CadastroPage {...props} type="bancos"/>;
export const TiposContaPage=props=><CadastroPage {...props} type="tipos_conta"/>;
export const ContasFinanceirasPage=props=><CadastroPage {...props} type="contas_financeiras"/>;
export const CategoriasPage=props=><CadastroPage {...props} type="categorias"/>;
export const TiposPagamentoPage=props=><CadastroPage {...props} type="tipos_pagamento"/>;
export const CartoesCadastroPage=props=><CadastroPage {...props} type="cartoes_credito"/>;
export const ContrapartesPage=props=><CadastroPage {...props} type="contrapartes"/>;
export const CentrosCustoPage=props=><CadastroPage {...props} type="centros_custo"/>;
export const TagsPage=props=><CadastroPage {...props} type="tags"/>;
