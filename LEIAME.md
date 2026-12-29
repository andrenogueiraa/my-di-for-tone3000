# My DI for TONE3000

Extensão do Chrome que toca os **seus** DIs de guitarra no preview do TONE3000, no lugar
dos DIs da lista "Input" do site. Os arquivos ficam no seu navegador: nada é enviado.

Projeto independente, sem vínculo com o TONE3000. [README in English](README.md).

## Instalar

1. Baixe ou clone este repositório.
2. `chrome://extensions` → ligue o **Modo do desenvolvedor** (canto superior direito).
3. **Carregar sem compactação** → escolha a pasta do repositório.
4. Clique no ícone da extensão → **+ Adicionar DIs**. Escreva na nota a guitarra, o captador e a intenção.
   Aceita wav, flac e mp3 (AIFF não: o Chrome não decodifica).

## Usar

Abra qualquer tom e aperte Play. O seu DI ativo toca no lugar do DI que o site escolheu.
A pílula **DI** no canto inferior esquerdo troca de DI na hora, inclusive tocando, e volta
para "Os do site". Com um DI seu ativo, o rótulo "Input: …" do site continua mostrando o
nome do DI dele: quem manda é a pílula.

Na pílula também ficam dois knobs, que valem para todos os DIs, os seus e os do site:

- **INPUT** (−24…+24 dB): ganho **antes** do NAM, o quanto o DI bate no amp. Muda a saturação, não só o volume.
- **OUTPUT** (−40…+12 dB): volume **depois** de tudo (amp, IR, reverb).

Arraste na vertical, use a roda do mouse ou as setas. Shift deixa o ajuste fino e o duplo clique volta a 0 dB.
Os valores ficam salvos entre as páginas.

Os knobs são `GainNode`s da extensão encaixados nas pontas do grafo do site, trocando o
`AudioNode.prototype.connect`: entre a fonte do `<audio>` e o que o site liga nela (INPUT),
e entre qualquer nó e o `destination` (OUTPUT). Os AudioParams do NAM ficam intocados.

## Como funciona

O motor do player do site é o [`nam-wasm`](https://github.com/tone-3000/nam-wasm) (MIT): o NAM em
WebAssembly num AudioWorklet, alimentado por um `HTMLMediaElement` cujo `src` aponta para
`raw.githubusercontent.com/tone-3000/neural-amp-modeler-wasm/.../library/inputs/*.wav`.
`principal.js` roda no mundo da página e troca esse `src` pelo `blob:` do seu DI. O getter
devolve a URL que o site pediu, para o React não recarregar. `ponte.js` lê os DIs do
`chrome.storage` e os entrega por `postMessage`. Os DIs viram 48 kHz mono 24 bits na
entrada (`wav.js`), a mesma especificação dos DIs do site.

Se o site mudar de onde vêm os DIs, o lugar a consertar é a regex `DI_DO_SITE` em `principal.js`.
