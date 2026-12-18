import React, {useState} from 'react';
import {Box, Button, IconButton, Popover, Stack, Tooltip, Typography} from '@mui/material';
import {Check, PaletteOutlined} from '@mui/icons-material';

const families=[
  ['Vermelho','#fecaca','#dc2626','#7f1d1d'],['Laranja','#fed7aa','#ea580c','#7c2d12'],
  ['Amarelo','#fef08a','#ca8a04','#713f12'],['Verde','#bbf7d0','#16a34a','#14532d'],
  ['Verde-água','#99f6e4','#0f766e','#134e4a'],['Azul','#bfdbfe','#2563eb','#1e3a8a'],
  ['Roxo','#ddd6fe','#7c3aed','#4c1d95'],['Rosa','#fbcfe8','#db2777','#831843'],
  ['Marrom','#e7c9ad','#9a613e','#513321'],['Cinza','#e2e8f0','#64748b','#334155'],
];
const isColor=value=>/^#[\da-f]{6}$/i.test(value??'');
export function ColorSwatch({value}) {
  if(!isColor(value))return <span aria-label="Sem cor">—</span>;
  return <Tooltip title={value}><Box role="img" aria-label={`Cor ${value}`} component="span" sx={{
    display:'inline-block',verticalAlign:'middle',width:18,height:18,borderRadius:1,border:1,borderColor:'text.secondary',bgcolor:value,
  }}/></Tooltip>;
}
export function ColorPicker({label='Cor',value,onChange,defaultColor='#0f766e',allowEmpty=true}) {
  const [anchor,open]=useState(null);
  const set=color=>{if(isColor(color)||(allowEmpty&&color===''))onChange(color);};
  return <Box>
    <Button variant="outlined" aria-label={`Selecionar ${label.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={!!anchor}
      onClick={e=>open(e.currentTarget)} startIcon={value?<ColorSwatch value={value}/>:<PaletteOutlined/>}>{label} · {value?'Selecionada':'Sem cor'}</Button>
    <Popover open={!!anchor} anchorEl={anchor} onClose={()=>open(null)} anchorOrigin={{vertical:'bottom',horizontal:'left'}}>
      <Stack role="dialog" aria-label="Paleta de cores" spacing={2} sx={{p:3,maxWidth:'min(360px, 90vw)'}}>
        <Typography variant="h6">Escolher cor</Typography>
        <Box sx={{display:'grid',gridTemplateColumns:'repeat(5, minmax(36px, 1fr))',gap:1}}>
          {families.flatMap(([name,...colors])=>colors.map((color,i)=>{
            const label=name+' '+['claro','médio','escuro'][i];
            const chosen=value?.toLowerCase()===color;
            return <Tooltip key={color} title={label}><IconButton size="small" aria-label={label} aria-pressed={chosen}
              onClick={()=>{set(color);open(null);}} sx={{color:'text.primary',border:1,borderColor:'divider',borderRadius:1}}>
              <Box component="span" sx={{width:22,height:22,bgcolor:color,border:1,borderColor:'text.secondary',
                borderRadius:1,display:'grid',placeItems:'center',color:theme=>theme.palette.getContrastText(color)}}>
                {chosen&&<Check sx={{fontSize:16}}/>}
              </Box>
            </IconButton></Tooltip>;
          }))}
        </Box>
        <Stack component="label" direction="row" alignItems="center" gap={2}>
          <input type="color" value={isColor(value)?value:defaultColor} onChange={e=>set(e.target.value)} aria-label="Cor personalizada"/>
          <Typography variant="body2">Cor personalizada</Typography>{value&&<ColorSwatch value={value}/>}
        </Stack>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button onClick={()=>{set(defaultColor);open(null);}}>Restaurar cor padrão</Button>
          {allowEmpty&&<Button onClick={()=>{set('');open(null);}}>Remover cor</Button>}
        </Stack>
      </Stack>
    </Popover>
  </Box>;
}
