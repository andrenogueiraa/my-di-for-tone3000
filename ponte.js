// Roda no mundo ISOLADO da extensão: lê os DIs e os knobs do chrome.storage e os
// entrega ao principal.js (mundo da página) por postMessage.
// No quadro de cima, mostra a pílula: o DI, o INPUT e o OUTPUT, sem sair do site.
//
// chrome.storage.local: dis, di:ID, ativo (ver dis.js) · entradaDb, saidaDb (os knobs)
(() => {
  const FONTE = 't3k-meu-di';
  const noTopo = window === window.top;

  const KNOBS = {
    entrada: { chave: 'entradaDb', rotulo: 'INPUT', min: -24, max: 24, titulo: 'Ganho antes do NAM: o quanto o DI bate no amp' },
    saida: { chave: 'saidaDb', rotulo: 'OUTPUT', min: -40, max: 12, titulo: 'Volume depois de tudo (amp, IR, reverb)' },
  };

  const b64ParaBytes = (b64) => {
    const s = atob(b64);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  };

  const postar = (msg, transfer) =>
    window.postMessage({ fonte: FONTE, de: 'ponte', ...msg }, location.origin, transfer || []);

  let enviadoId; // o id que o principal já tem (undefined = nada enviado)

  async function enviarAtivo(forcar) {
    const { ativo = null, dis = [] } = await chrome.storage.local.get(['ativo', 'dis']);
    const meta = dis.find((d) => d.id === ativo);
    const id = meta ? meta.id : null;
    if (!forcar && id === enviadoId) return;
    enviadoId = id;
    if (!meta) {
      postar({ tipo: 'di', bytes: null });
      return;
    }
    const chave = 'di:' + meta.id;
    const { [chave]: b64 } = await chrome.storage.local.get(chave);
    if (!b64) {
      postar({ tipo: 'di', bytes: null });
      return;
    }
    const bytes = b64ParaBytes(b64);
    postar({ tipo: 'di', bytes: bytes.buffer }, [bytes.buffer]);
  }

  async function enviarGanhos() {
    const { entradaDb = 0, saidaDb = 0 } = await chrome.storage.local.get(['entradaDb', 'saidaDb']);
    postar({ tipo: 'ganhos', entrada: entradaDb, saida: saidaDb });
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.fonte !== FONTE || d.de !== 'principal') return;
    if (d.tipo === 'pronto') {
      enviarAtivo(true);
      enviarGanhos();
    }
    if (d.tipo === 'uso' && noTopo) pilula.mostrar();
  });

  chrome.storage.onChanged.addListener((mudou, area) => {
    if (area !== 'local') return;
    if (mudou.ativo || mudou.dis) {
      enviarAtivo(false);
      if (noTopo) pilula.atualizar();
    }
    if (mudou.entradaDb || mudou.saidaDb) {
      enviarGanhos();
      if (noTopo) pilula.atualizar();
    }
  });

  enviarAtivo(true);
  enviarGanhos();

  // ── o knob ──────────────────────────────────────────────────────────────
  // Arrastar na vertical (Shift = fino), roda do mouse, setas; duplo clique = 0 dB.
  // Mexendo, manda ao principal na hora; grava no storage ao soltar.
  function criarKnob(def, aoMexer, aoSoltar) {
    const R = 13;
    const ANG = 135; // ±135°: 270° de curso
    const el = document.createElement('div');
    el.className = 'k';
    el.tabIndex = 0;
    el.title = `${def.titulo}\nArraste, role ou use as setas · Shift = fino · duplo clique = 0 dB`;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', def.rotulo);
    el.setAttribute('aria-valuemin', def.min);
    el.setAttribute('aria-valuemax', def.max);
    el.innerHTML = `
      <svg viewBox="-17 -17 34 34" width="34" height="34" aria-hidden="true">
        <path class="trilho"/><path class="arco"/><line class="ponteiro" x1="0" y1="-5" x2="0" y2="-11"/>
      </svg>
      <div class="r"><span class="n"></span><span class="v"></span></div>`;
    el.querySelector('.n').textContent = def.rotulo;
    const trilho = el.querySelector('.trilho');
    const arco = el.querySelector('.arco');
    const ponteiro = el.querySelector('.ponteiro');
    const rotuloValor = el.querySelector('.v');

    const pol = (graus) => {
      const r = ((graus - 90) * Math.PI) / 180;
      return [R * Math.cos(r), R * Math.sin(r)];
    };
    const caminho = (a, b) => {
      const [x0, y0] = pol(Math.min(a, b));
      const [x1, y1] = pol(Math.max(a, b));
      const grande = Math.abs(b - a) > 180 ? 1 : 0;
      return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${grande} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };
    const angulo = (v) => -ANG + ((v - def.min) / (def.max - def.min)) * 2 * ANG;
    trilho.setAttribute('d', caminho(-ANG, ANG));

    let valor = 0;
    const limitar = (v) => Math.round(Math.min(def.max, Math.max(def.min, v)) * 10) / 10;

    function desenhar() {
      const a = angulo(valor);
      arco.setAttribute('d', valor === 0 ? '' : caminho(angulo(0), a));
      ponteiro.setAttribute('transform', `rotate(${a.toFixed(1)})`);
      rotuloValor.textContent = (valor > 0 ? '+' : '') + valor.toFixed(1);
      el.setAttribute('aria-valuenow', valor);
      el.setAttribute('aria-valuetext', `${valor.toFixed(1)} dB`);
      el.classList.toggle('mexido', valor !== 0);
    }
    function mudar(v, soltar) {
      v = limitar(v);
      if (v !== valor) {
        valor = v;
        desenhar();
        aoMexer(valor);
      }
      if (soltar) aoSoltar(valor);
    }

    let arraste = null;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      arraste = { y: e.clientY, v: valor };
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!arraste) return;
      const porPx = (def.max - def.min) / (e.shiftKey ? 800 : 160);
      mudar(arraste.v + (arraste.y - e.clientY) * porPx, false);
    });
    const fim = () => {
      if (!arraste) return;
      arraste = null;
      aoSoltar(valor);
    };
    el.addEventListener('pointerup', fim);
    el.addEventListener('pointercancel', fim);
    el.addEventListener('dblclick', () => mudar(0, true));
    let rodaTimer = null;
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        mudar(valor + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.1 : 0.5), false);
        clearTimeout(rodaTimer);
        rodaTimer = setTimeout(() => aoSoltar(valor), 250);
      },
      { passive: false }
    );
    el.addEventListener('keydown', (e) => {
      const passo = e.shiftKey ? 0.1 : 0.5;
      const mapa = { ArrowUp: passo, ArrowRight: passo, ArrowDown: -passo, ArrowLeft: -passo, PageUp: 3, PageDown: -3 };
      if (e.key in mapa) mudar(valor + mapa[e.key], true);
      else if (e.key === 'Home' || e.key === '0') mudar(0, true);
      else return;
      e.preventDefault();
    });

    desenhar();
    return {
      el,
      definir(v) {
        if (arraste) return; // não briga com o dedo
        valor = limitar(v);
        desenhar();
      },
    };
  }

  // ── a pílula ────────────────────────────────────────────────────────────
  const pilula = (() => {
    let raiz = null;
    let sel = null;
    let usado = false;
    const knobs = {};

    function montar() {
      if (raiz || !document.body) return;
      const host = document.createElement('div');
      host.style.cssText = 'all:initial;position:fixed;left:16px;bottom:96px;z-index:2147483647';
      raiz = host.attachShadow({ mode: 'closed' });
      raiz.innerHTML = `
        <style>
          .p{display:flex;align-items:center;gap:10px;padding:6px 8px 6px 12px;border-radius:16px;
             background:rgba(12,12,14,.92);color:#eee;font:500 13px/1.2 system-ui,sans-serif;
             box-shadow:0 4px 24px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12)}
          .p.on{border-color:rgba(120,220,160,.55);box-shadow:0 0 18px rgba(120,220,160,.25),0 4px 24px rgba(0,0,0,.45)}
          .t{opacity:.7;letter-spacing:.04em}
          select{background:#1b1b1f;color:#fff;border:1px solid rgba(255,255,255,.18);border-radius:8px;
             padding:4px 6px;font:inherit;max-width:240px}
          button{background:none;border:0;color:#bbb;cursor:pointer;font-size:15px;padding:2px 6px}
          button:hover{color:#fff}
          .sep{width:1px;align-self:stretch;background:rgba(255,255,255,.1)}
          .k{display:flex;align-items:center;gap:6px;cursor:ns-resize;touch-action:none;user-select:none;
             border-radius:10px;padding:2px 4px;outline:none}
          .k:focus-visible{box-shadow:0 0 0 2px rgba(120,220,160,.6)}
          .k svg{display:block}
          .trilho{fill:none;stroke:#34343c;stroke-width:3;stroke-linecap:round}
          .arco{fill:none;stroke:#78dca0;stroke-width:3;stroke-linecap:round}
          .ponteiro{stroke:#fff;stroke-width:2;stroke-linecap:round}
          .r{display:grid;line-height:1.15}
          .n{font-size:10px;letter-spacing:.08em;opacity:.6}
          .v{font-variant-numeric:tabular-nums;min-width:3.6em}
          .v::after{content:' dB';opacity:.5;font-size:11px}
          .k:not(.mexido) .v{opacity:.65}
        </style>
        <div class="p"><span class="t">DI</span><select></select><span class="sep"></span>
          <span class="knobs"></span><span class="sep"></span>
          <button title="Gerenciar meus DIs">⚙</button></div>`;
      sel = raiz.querySelector('select');
      sel.addEventListener('change', () => chrome.storage.local.set({ ativo: sel.value || null }));
      raiz.querySelector('button').addEventListener('click', () => chrome.runtime.sendMessage({ abrir: 'dis' }));

      const lugar = raiz.querySelector('.knobs');
      lugar.style.cssText = 'display:flex;gap:6px';
      for (const [tipo, def] of Object.entries(KNOBS)) {
        knobs[tipo] = criarKnob(
          def,
          (v) => postar({ tipo: 'ganhos', [tipo]: v }), // na hora, sem esperar o storage
          (v) => chrome.storage.local.set({ [def.chave]: v })
        );
        lugar.appendChild(knobs[tipo].el);
      }
      document.documentElement.appendChild(host);
    }

    async function atualizar() {
      const st = await chrome.storage.local.get(['ativo', 'dis', 'entradaDb', 'saidaDb']);
      const { ativo = null, dis = [] } = st;
      if (!usado && !ativo && !raiz) return; // só aparece depois do 1º play ou com um DI ativo
      montar();
      if (!sel) return;
      sel.textContent = '';
      const op = (valor, texto) => {
        const o = document.createElement('option');
        o.value = valor;
        o.textContent = texto;
        sel.appendChild(o);
      };
      op('', 'Os do site (lista "Input")');
      for (const d of dis) op(d.id, d.nota ? `${d.nome} — ${d.nota}` : d.nome);
      sel.value = dis.some((d) => d.id === ativo) ? ativo : '';
      raiz.querySelector('.p').classList.toggle('on', !!sel.value);
      knobs.entrada.definir(st.entradaDb ?? 0);
      knobs.saida.definir(st.saidaDb ?? 0);
    }

    return {
      mostrar() {
        usado = true;
        atualizar();
      },
      atualizar,
    };
  })();

  if (noTopo) {
    if (document.readyState === 'loading')
      document.addEventListener('DOMContentLoaded', () => pilula.atualizar());
    else pilula.atualizar();
  }
})();
