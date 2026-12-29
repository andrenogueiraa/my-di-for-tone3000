// Roda no MUNDO DA PÁGINA (world: MAIN), antes de qualquer script do site.
//
// O player do TONE3000 toca o DI com um HTMLMediaElement fora da página:
//   audio.src = 'https://raw.githubusercontent.com/tone-3000/neural-amp-modeler-wasm/
//                .../library/inputs/Mayer - Guitar.wav'
// e o liga ao NAM em WebAssembly (AudioWorklet). Trocamos esse src pelo blob:
// do SEU DI, guardando a URL que o site pediu: o getter devolve a URL pedida,
// para o site (React) não achar que o src mudou e recarregar em laço.
(() => {
  if (window.__t3kMeuDi) return;
  window.__t3kMeuDi = true;

  const FONTE = 't3k-meu-di';
  const DI_DO_SITE = /\/library\/inputs\/[^/?#]+\.(wav|mp3|flac|ogg|m4a)([?#]|$)/i;

  const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  const pedido = new WeakMap(); // elemento -> URL do DI que o site pediu
  const vivos = new Set(); // WeakRef dos elementos que tocam DI do site

  let blobUrl = null; // o SEU DI ativo (null = os DIs do site)

  const avisar = (msg) =>
    window.postMessage({ fonte: FONTE, de: 'principal', ...msg }, location.origin);

  // Põe no elemento o DI certo: o seu, se houver; senão o que o site pediu.
  function aplicar(el) {
    const url = pedido.get(el);
    if (!url) return;
    const alvo = blobUrl ?? url;
    if (desc.get.call(el) === alvo) return;
    const tocava = !el.paused;
    desc.set.call(el, alvo);
    if (tocava) el.play().catch(() => {});
  }

  function setSrc(el, valor) {
    const url = String(valor);
    if (DI_DO_SITE.test(url)) {
      pedido.set(el, url);
      vivos.add(new WeakRef(el));
      desc.set.call(el, blobUrl ?? url);
      avisar({ tipo: 'uso' });
    } else {
      pedido.delete(el);
      desc.set.call(el, valor);
    }
  }

  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    configurable: true,
    enumerable: desc.enumerable,
    get() {
      return pedido.get(this) ?? desc.get.call(this);
    },
    set(valor) {
      setSrc(this, valor);
    },
  });

  // audio.setAttribute('src', url) passa pelo mesmo caminho.
  const setAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (nome, valor) {
    if (this instanceof HTMLMediaElement && String(nome).toLowerCase() === 'src') {
      setSrc(this, valor);
      return;
    }
    return setAttr.call(this, nome, valor);
  };

  // new Audio(url) define o src por dentro, sem passar pelo setter de JS.
  const AudioOriginal = window.Audio;
  function Audio(src) {
    const el = new AudioOriginal();
    if (src !== undefined) el.src = src;
    return el;
  }
  Audio.prototype = AudioOriginal.prototype;
  window.Audio = Audio;

  // Se um dia o site trocar o <audio> por fetch + decodeAudioData, também cobre.
  const fetchOriginal = window.fetch;
  window.fetch = function (entrada, opcoes) {
    const url = typeof entrada === 'string' ? entrada : entrada && entrada.url;
    if (blobUrl && url && DI_DO_SITE.test(String(url))) {
      avisar({ tipo: 'uso' });
      return fetchOriginal.call(this, blobUrl);
    }
    return fetchOriginal.apply(this, arguments);
  };

  // ── os knobs INPUT e OUTPUT ─────────────────────────────────────────────
  // O grafo do site (sondado em 11/dez/2026):
  //   <audio> → MediaElementSource → Analyser → [NAM → NAM → IR/reverb] → Gain → Analyser → destination
  // Não mexemos nos AudioParams do NAM (são dois em série e a ordem é do site):
  // pomos um GainNode nosso em cada ponta, trocando o connect.
  //   INPUT : MediaElementSource → [nosso ganho] → o que o site ligou   (antes do NAM: o drive)
  //   OUTPUT: qualquer nó → [nosso ganho] → destination               (o volume de escuta)
  const ganhosDb = { entrada: 0, saida: 0 };
  const lin = (dB) => 10 ** (dB / 20);
  const conectar = AudioNode.prototype.connect;
  const desconectar = AudioNode.prototype.disconnect;
  const deEntrada = new WeakMap(); // fonte -> GainNode
  const deSaida = new WeakMap(); // AudioContext -> GainNode
  const nossos = new Set(); // WeakRef<GainNode> (os nós de entrada e de saída)
  const tipoDe = new WeakMap(); // GainNode -> 'entrada' | 'saida'

  function novoGanho(ctx, tipo) {
    const g = ctx.createGain();
    g.gain.value = lin(ganhosDb[tipo]);
    tipoDe.set(g, tipo);
    nossos.add(new WeakRef(g));
    return g;
  }
  function ganhoDeEntrada(fonte) {
    let g = deEntrada.get(fonte);
    if (!g) {
      g = novoGanho(fonte.context, 'entrada');
      deEntrada.set(fonte, g);
    }
    return g;
  }
  function ganhoDeSaida(ctx) {
    let g = deSaida.get(ctx);
    if (!g) {
      g = novoGanho(ctx, 'saida');
      conectar.call(g, ctx.destination);
      deSaida.set(ctx, g);
    }
    return g;
  }

  AudioNode.prototype.connect = function (destino, saida, entrada) {
    if (!(destino instanceof AudioNode)) return conectar.apply(this, arguments);
    if (this instanceof MediaElementAudioSourceNode) {
      const g = ganhoDeEntrada(this);
      conectar.call(this, g, saida ?? 0);
      conectar.call(g, destino, 0, entrada ?? 0);
      return destino;
    }
    if (destino instanceof AudioDestinationNode) {
      conectar.call(this, ganhoDeSaida(destino.context), saida ?? 0);
      return destino;
    }
    return conectar.apply(this, arguments);
  };

  AudioNode.prototype.disconnect = function (...args) {
    const alvo = args[0];
    if (this instanceof MediaElementAudioSourceNode && deEntrada.has(this)) {
      const g = deEntrada.get(this);
      if (alvo instanceof AudioNode) return desconectar.call(g, ...args);
      desconectar.call(g); // disconnect() / disconnect(saida): solta tudo o que a fonte alimentava
      return desconectar.apply(this, args);
    }
    if (alvo instanceof AudioDestinationNode && deSaida.has(alvo.context)) {
      return desconectar.call(this, deSaida.get(alvo.context), ...args.slice(1));
    }
    return desconectar.apply(this, args);
  };

  function aplicarGanhos() {
    for (const ref of nossos) {
      const g = ref.deref();
      if (!g) {
        nossos.delete(ref);
        continue;
      }
      // rampa curta: sem clique ao girar o knob tocando
      g.gain.setTargetAtTime(lin(ganhosDb[tipoDe.get(g)]), g.context.currentTime, 0.015);
    }
  }

  // A ponte (mundo isolado da extensão) manda os bytes do DI ativo e os knobs.
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.fonte !== FONTE || d.de !== 'ponte') return;
    if (d.tipo === 'ganhos') {
      if (Number.isFinite(d.entrada)) ganhosDb.entrada = d.entrada;
      if (Number.isFinite(d.saida)) ganhosDb.saida = d.saida;
      aplicarGanhos();
      return;
    }
    if (d.tipo !== 'di') return;

    const antigo = blobUrl;
    blobUrl = d.bytes ? URL.createObjectURL(new Blob([d.bytes], { type: 'audio/wav' })) : null;
    for (const ref of vivos) {
      const el = ref.deref();
      if (el) aplicar(el);
      else vivos.delete(ref);
    }
    if (antigo) setTimeout(() => URL.revokeObjectURL(antigo), 5000);
  });

  avisar({ tipo: 'pronto' });
})();
