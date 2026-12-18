import {useState} from 'react';
import {useLookupChanges} from './ui/LookupModalProvider.jsx';

export function useCategoriaCredor(refs,natureza,inicial='',sugerirNaEdicao=false){
  const [categoria,setCategoria]=useState(inicial);
  const [preservar,setPreservar]=useState(Boolean(inicial)&&!sugerirNaEdicao);
  function manual(valor){setCategoria(valor);setPreservar(Boolean(valor));}
  const parties=useLookupChanges('contrapartes'),categories=useLookupChanges('categorias');
  function escolher(id,record){
    if(preservar||!id) return;
    const padrao=(record??parties.get(id)??refs.contrapartes.find(p=>p.id===id))?.categoria_id;
    const related=categories.get(padrao)??refs.categorias.find(c=>c.id===padrao);
    const compativel=related?.ativo&&related.natureza===natureza?related:null;
    if(compativel||!sugerirNaEdicao) setCategoria(compativel?.id||'');
  }
  return {categoria,manual,escolher};
}
