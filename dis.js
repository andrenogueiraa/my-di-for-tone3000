import { prepararDI } from './wav.js';

// chrome.storage.local:
//   dis   = [{ id, nome, nota, duracao, picoDb, rmsDb, ganhoDb }]   (a lista, leve)
//   di:ID = o WAV em base64                                         (um por chave)
//   ativo = ID | null                                               (null = os do site)

const $ = (s) => document.querySelector(s);
const lista = $('#lista');
const estado = $('#estado');

const bytesParaB64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000)
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ParaBytes = (b64) => {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
};

const ler = () => chrome.storage.local.get(['dis', 'ativo']).then(({ dis = [], ativo = null }) => ({ dis, ativo }));

function avisar(texto, erro = false) {
  estado.textContent = texto;
  estado.classList.toggle('erro', erro);
}

// ── a lista ───────────────────────────────────────────────────────────────
let tocando = null; // { audio, url, botao }

function pararPreview() {
  if (!tocando) return;
  tocando.audio.pause();
  URL.revokeObjectURL(tocando.url);
  tocando.botao.textContent = '▶';
  tocando = null;
}

async function desenhar() {
  const { dis, ativo } = await ler();
  for (const li of [...lista.querySelectorAll('.item:not(.site)')]) li.remove();

  const site = lista.querySelector('.site');
  site.querySelector('input').checked = !ativo;
  site.classList.toggle('on', !ativo);

  for (const d of dis) {
    const li = document.createElement('li');
    li.className = 'item' + (d.id === ativo ? ' on' : '');

    const esc = document.createElement('label');
    esc.className = 'esc';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'ativo';
    radio.value = d.id;
    radio.checked = d.id === ativo;
    esc.append(radio);

    const campos = document.createElement('div');
    campos.className = 'campos';
    const nome = document.createElement('input');
    nome.className = 'nome';
    nome.value = d.nome;
    nome.placeholder = 'Nome';
    const nota = document.createElement('input');
    nota.className = 'nota';
    nota.value = d.nota || '';
    nota.placeholder = 'Guitarra, captador, intenção — ex.: Strato, ponte, base limpa com dinâmica';
    const medidas = document.createElement('div');
    medidas.className = 'medidas';
    medidas.textContent =
      `${d.duracao.toFixed(1)} s · pico ${d.picoDb.toFixed(1)} dBFS · RMS ${d.rmsDb.toFixed(1)} dBFS` +
      (Math.abs(d.ganhoDb) >= 0.05 ? ` · ganho ${d.ganhoDb > 0 ? '+' : ''}${d.ganhoDb.toFixed(1)} dB` : '');
    campos.append(nome, nota, medidas);

    const ouvir = document.createElement('button');
    ouvir.textContent = '▶';
    ouvir.title = 'Ouvir o DI seco';
    const apagar = document.createElement('button');
    apagar.className = 'apagar';
    apagar.textContent = 'Apagar';

    li.append(esc, campos, ouvir, apagar);
    lista.append(li);

    const salvarCampo = async () => {
      const atual = await ler();
      const alvo = atual.dis.find((x) => x.id === d.id);
      if (!alvo) return;
      const n = nome.value.trim() || alvo.nome;
      const t = nota.value.trim();
      if (n === alvo.nome && t === (alvo.nota || '')) return;
      alvo.nome = n;
      alvo.nota = t;
      await chrome.storage.local.set({ dis: atual.dis });
    };
    nome.addEventListener('change', salvarCampo);
    nota.addEventListener('change', salvarCampo);

    ouvir.addEventListener('click', async () => {
      const eraEste = tocando && tocando.botao === ouvir;
      pararPreview();
      if (eraEste) return;
      const chave = 'di:' + d.id;
      const { [chave]: b64 } = await chrome.storage.local.get(chave);
      const url = URL.createObjectURL(new Blob([b64ParaBytes(b64)], { type: 'audio/wav' }));
      const audio = new Audio(url);
      audio.addEventListener('ended', pararPreview);
      tocando = { audio, url, botao: ouvir };
      ouvir.textContent = '■';
      audio.play();
    });

    // Dois cliques para apagar: o 1º arma, o 2º (em até 3 s) apaga.
    let armado = null;
    apagar.addEventListener('click', async () => {
      if (!armado) {
        apagar.textContent = 'Confirmar?';
        armado = setTimeout(() => {
          apagar.textContent = 'Apagar';
          armado = null;
        }, 3000);
        return;
      }
      clearTimeout(armado);
      pararPreview();
      const atual = await ler();
      await chrome.storage.local.remove('di:' + d.id);
      await chrome.storage.local.set({
        dis: atual.dis.filter((x) => x.id !== d.id),
        ativo: atual.ativo === d.id ? null : atual.ativo,
      });
      avisar(`"${d.nome}" apagado.`);
    });
  }
}

lista.addEventListener('change', (e) => {
  if (e.target.name === 'ativo') chrome.storage.local.set({ ativo: e.target.value || null });
});

// ── o envio ───────────────────────────────────────────────────────────────
async function adicionar(arquivos) {
  const novos = [];
  const falhas = [];
  for (const arq of arquivos) {
    avisar(`Preparando "${arq.name}"…`);
    try {
      const r = await prepararDI(arq);
      const id = crypto.randomUUID();
      await chrome.storage.local.set({ ['di:' + id]: bytesParaB64(r.wav) });
      novos.push({
        id,
        nome: arq.name.replace(/\.[^.]+$/, ''),
        nota: '',
        duracao: r.duracao,
        picoDb: r.picoDb,
        rmsDb: r.rmsDb,
        ganhoDb: r.ganhoDb,
      });
    } catch (err) {
      console.warn('t3k-meu-di:', arq.name, err);
      falhas.push(arq.name); // os outros arquivos do envio continuam
    }
  }
  if (novos.length) {
    const { dis, ativo } = await ler();
    await chrome.storage.local.set({
      dis: [...dis, ...novos],
      ativo: ativo ?? novos[0].id, // o 1º DI que você manda já fica ativo
    });
  }
  const partes = [];
  if (novos.length === 1) partes.push(`"${novos[0].nome}" adicionado.`);
  else if (novos.length) partes.push(`${novos.length} DIs adicionados.`);
  if (falhas.length) partes.push(`Não consegui ler: ${falhas.join(', ')}.`);
  if (partes.length) avisar(partes.join(' '), falhas.length > 0);
}

$('#arquivos').addEventListener('change', (e) => {
  adicionar([...e.target.files]);
  e.target.value = '';
});

const envio = $('#envio');
envio.addEventListener('dragover', (e) => {
  e.preventDefault();
  envio.classList.add('arrastando');
});
envio.addEventListener('dragleave', () => envio.classList.remove('arrastando'));
envio.addEventListener('drop', (e) => {
  e.preventDefault();
  envio.classList.remove('arrastando');
  adicionar([...e.dataTransfer.files]);
});

chrome.storage.onChanged.addListener((mudou, area) => {
  if (area === 'local' && (mudou.dis || mudou.ativo)) desenhar();
});

desenhar();
