import { MonettaActionBar } from '../../../ui/MonettaActionBar.jsx'
import React from 'react'
import { Dialog, DialogContent, DialogTitle, Typography } from '@mui/material'

interface HelpModalProps {
  open: boolean
  onClose: () => void
  /** Quando a pesquisa oferece a lista de colunas do grid (`=`). */
  columnFilter?: boolean
  singleExpression?: boolean
}

function HelpBlock({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <>
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.5 }}>
        {title}
      </Typography>
      <Typography variant="body2" component="ul" sx={{ pl: 2.5, m: 0 }}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Typography>
    </>
  )
}

export function HelpModal({ open, onClose, columnFilter = false, singleExpression = false }: HelpModalProps) {
  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="tag-search-help-title" maxWidth="sm" fullWidth>
      <DialogTitle id="tag-search-help-title">Ajuda da pesquisa</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2">
          Digite o que procura e pressione Enter para adicionar filtros. A lista mostra só o que
          atende a todas as etiquetas ao mesmo tempo.
        </Typography>
        <Typography variant="body2" sx={{ mt: 1 }}>
          A pesquisa olha o que está escrito na tela: texto, data (01/09/2026 ou 1/9/2026), mês e ano
          (09/2026), ano (2026) e valor (10,50 ou R$ 10,50). Maiúsculas, minúsculas e acentos valem do
          mesmo jeito. HOJE e ONTEM viram a data de hoje e a de ontem.
        </Typography>

        {columnFilter ? (
          <HelpBlock
            title="Filtrar uma coluna só"
            items={[
              'Digite =. A lista de colunas abre na hora.',
              'Digite parte do nome para achar a coluna. Escolha com Enter, com as setas ou com um clique.',
              'Digite o valor e pressione Enter de novo. A etiqueta fica no formato "Coluna: valor" e vale só para essa coluna.',
              'Esc, ou Backspace com o valor vazio, cancela a coluna escolhida.',
            ]}
          />
        ) : null}

        <HelpBlock
          title="Como escrever o termo"
          items={[
            ...(singleExpression
              ? ['Digite o nome completo e pressione Enter para criar uma etiqueta. Para acrescentar outra expressão, digite-a e pressione Enter novamente.']
              : ['Várias palavras separadas por espaço viram várias etiquetas.',
                 'Frase com espaço: use aspas, por exemplo "nome completo".']),
            '>10000 maior que o valor. <10000 menor que o valor.',
            '>=10000 maior ou igual. <=10000 menor ou igual.',
            columnFilter
              ? 'Nas colunas de dinheiro e decimais, > < >= e <= comparam o valor.'
              : '= no início significa igual. Exemplo: =1000.',
            '-10000 ou <>10000 significa diferente.',
          ]}
        />

        <HelpBlock
          title="Etiquetas"
          items={[
            'Clique na etiqueta para removê-la.',
            'Botão direito liga ou desliga. Desligada, ela fica de lado e deixa de filtrar.',
            'Backspace com o campo vazio remove a última etiqueta.',
            'Ctrl+Z desfaz a última alteração.',
            '* e Enter limpam todas as etiquetas.',
            '/? abre esta ajuda.',
          ]}
        />

        {columnFilter ? (
          <Typography variant="body2" sx={{ mt: 2 }}>
            Com o grid selecionado, a primeira letra que você digita já entra nesta barra. Ctrl+F também
            traz o cursor para cá. As demais funções da lista estão no botão de ajuda da barra de
            ferramentas ou em Ajuda do grid, no menu de opções.
          </Typography>
        ) : null}
      </DialogContent>
      <MonettaActionBar actions={[{ action: 'close', onClick: onClose, autoFocus: true }]} />
    </Dialog>
  )
}
