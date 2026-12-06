import { arrayMove } from "@dnd-kit/sortable";
import type { Layer } from "@/lib/lettering";

/**
 * Tamanhos de tela, em unidades do palco. O 1x1 é o palco de sempre (1440), e
 * os outros mantêm 1440 no lado menor: as peças antigas abrem sem mudar nada e
 * o arquivo exportado sai na mesma qualidade em qualquer formato.
 */
export const FORMATOS = {
  "1x1": { rotulo: "1x1", width: 1440, height: 1440 },
  "4x5": { rotulo: "4x5", width: 1440, height: 1800 },
  "3x4": { rotulo: "3x4", width: 1440, height: 1920 },
  "4x3": { rotulo: "4x3", width: 1920, height: 1440 },
  "16x9": { rotulo: "16x9", width: 2560, height: 1440 },
  story: { rotulo: "Story", width: 1440, height: 2560 },
} as const;
export type Formato = keyof typeof FORMATOS;
export const ehFormato = (f: unknown): f is Formato =>
  typeof f === "string" && f in FORMATOS;

/** Uma tela do projeto: um slide do carrossel, um post, um story. */
export type Tela = { id: string; formato: Formato; layers: Layer[] };

/**
 * `layers` são as camadas da tela aberta. As das outras telas moram em
 * `telas`; a entrada da tela aberta ali fica velha até alguém trocar de tela
 * ou guardar, e quem precisa do projeto inteiro usa `telasCompletas`. Assim
 * todas as ações de camada continuam mexendo só em `layers`, como sempre.
 */
export type EditorState = {
  layers: Layer[];
  selectedId: string | null;
  telas: Tela[];
  atual: number;
};

export function telasCompletas(state: EditorState): Tela[] {
  return state.telas.map((t, i) =>
    i === state.atual ? { ...t, layers: state.layers } : t,
  );
}

export function estadoDeUmaTela(
  layers: Layer[],
  selectedId: string | null,
  formato: Formato = "1x1",
): EditorState {
  return {
    layers,
    selectedId,
    telas: [{ id: `tela-${Date.now().toString(36)}`, formato, layers }],
    atual: 0,
  };
}

/** Abre a tela `i` de uma lista já completa. */
function abrir(state: EditorState, telas: Tela[], i: number): EditorState {
  return { ...state, telas, atual: i, layers: telas[i].layers, selectedId: null };
}

/**
 * Ações do editor.
 *
 * `coalesce` junta passos contínuos num só: arrastar uma camada emite dezenas
 * de ações por segundo, e desfazer tem que voltar o arrasto inteiro, não um
 * pixel. Enquanto a chave se repete, o histórico substitui o topo em vez de
 * empilhar; `encerrarGesto` corta a chave e o próximo passo vira um novo.
 */
export type Action =
  | { type: "adicionar"; layer: Layer }
  | { type: "selecionar"; id: string | null }
  | { type: "alterar"; id: string; patch: Partial<Layer>; coalesce?: string }
  | { type: "remover"; id: string }
  | { type: "duplicar"; id: string; novoId: string; desloca: number }
  | { type: "reordenar"; de: number; para: number }
  | { type: "trocarTudo"; state: EditorState }
  | { type: "irParaTela"; indice: number }
  | { type: "novaTela"; id: string; duplicar: boolean }
  | { type: "removerTela"; indice: number }
  | { type: "moverTela"; de: number; para: number }
  | { type: "formatoDaTela"; formato: Formato };

export function reduce(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case "adicionar":
      return {
        ...state,
        layers: [...state.layers, action.layer],
        // Camada nova já entra escolhida: é o que a pessoa vai querer editar.
        selectedId: action.layer.id,
      };

    case "selecionar":
      // Escolher o que já estava escolhido não é mudança. Devolver um estado
      // novo aqui fazia a tela inteira reconciliar e o rascunho ser regravado
      // a cada toque no palco.
      if (state.selectedId === action.id) return state;
      return { ...state, selectedId: action.id };

    case "alterar":
      return {
        ...state,
        layers: state.layers.map((l) =>
          l.id === action.id ? { ...l, ...action.patch } : l,
        ),
      };

    case "duplicar": {
      const original = state.layers.find((l) => l.id === action.id);
      if (!original) return state;
      // A cópia nasce um pouco ao lado: exatamente em cima da original ela
      // pareceria que nada aconteceu.
      const copia: Layer = {
        ...original,
        id: action.novoId,
        x: original.x + action.desloca,
        y: original.y + action.desloca,
      };
      const i = state.layers.indexOf(original);
      const layers = [...state.layers];
      layers.splice(i + 1, 0, copia);
      return { ...state, layers, selectedId: copia.id };
    }

    case "remover": {
      const layers = state.layers.filter((l) => l.id !== action.id);
      return {
        ...state,
        layers,
        selectedId:
          state.selectedId === action.id
            ? (layers[layers.length - 1]?.id ?? null)
            : state.selectedId,
      };
    }

    case "reordenar":
      // Soltar a camada no mesmo lugar não é uma mudança — devolver um array
      // novo aqui gastaria um passo do histórico à toa.
      if (action.de === action.para) return state;
      return {
        ...state,
        layers: arrayMove(state.layers, action.de, action.para),
      };

    case "trocarTudo":
      return action.state;

    case "irParaTela":
      if (action.indice === state.atual || !state.telas[action.indice]) {
        return state;
      }
      return abrir(state, telasCompletas(state), action.indice);

    case "novaTela": {
      const telas = telasCompletas(state);
      const base = telas[state.atual];
      // Duplicar é o caso do carrossel: o próximo slide quase sempre repete
      // a estrutura do anterior. Ids novos, senão duas telas dividem camada.
      const nova: Tela = {
        id: action.id,
        formato: base.formato,
        layers: action.duplicar
          ? base.layers.map((l) => ({ ...l, id: `${l.id}-${action.id}` }))
          : [],
      };
      telas.splice(state.atual + 1, 0, nova);
      return abrir(state, telas, state.atual + 1);
    }

    case "removerTela": {
      if (state.telas.length < 2 || !state.telas[action.indice]) return state;
      const telas = telasCompletas(state).filter((_, i) => i !== action.indice);
      if (action.indice > state.atual) return { ...state, telas };
      const i =
        action.indice < state.atual
          ? state.atual - 1
          : Math.min(action.indice, telas.length - 1);
      return action.indice < state.atual
        ? { ...state, telas, atual: i }
        : abrir(state, telas, i);
    }

    case "moverTela": {
      if (action.de === action.para) return state;
      const aberta = state.telas[state.atual].id;
      const telas = arrayMove(telasCompletas(state), action.de, action.para);
      return { ...state, telas, atual: telas.findIndex((t) => t.id === aberta) };
    }

    case "formatoDaTela": {
      const tela = state.telas[state.atual];
      if (tela.formato === action.formato) return state;
      const de = FORMATOS[tela.formato];
      const para = FORMATOS[action.formato];
      // As camadas guardam a posição relativa: o que estava no centro continua
      // no centro, o que estava no canto continua no canto.
      const layers = state.layers.map((l) => ({
        ...l,
        x: (l.x / de.width) * para.width,
        y: (l.y / de.height) * para.height,
      }));
      const telas = state.telas.map((t, i) =>
        i === state.atual ? { ...t, formato: action.formato, layers } : t,
      );
      return { ...state, telas, layers };
    }
  }
}

export type History = {
  passado: EditorState[];
  presente: EditorState;
  futuro: EditorState[];
  /** Chave do passo no topo, pra saber o que ainda pode ser agrupado. */
  chave: string | null;
};

/** Passos guardados. O suficiente pra desfazer uma sessão inteira de trabalho. */
const LIMITE = 100;

export function historyOf(presente: EditorState): History {
  return { passado: [], presente, futuro: [], chave: null };
}

export function despachar(history: History, action: Action): History {
  const presente = reduce(history.presente, action);
  if (presente === history.presente) return history;

  // Selecionar não é um passo: desfazer depois de mover tem que voltar o
  // movimento, não a escolha da camada que veio junto com ele.
  if (action.type === "selecionar") {
    return { ...history, presente };
  }

  const chave = action.type === "alterar" ? (action.coalesce ?? null) : null;

  if (chave !== null && chave === history.chave) {
    return { ...history, presente, futuro: [] };
  }

  return {
    passado: [...history.passado, history.presente].slice(-LIMITE),
    presente,
    futuro: [],
    chave,
  };
}

/** Fim do gesto: o próximo passo começa do zero em vez de grudar neste. */
export function encerrarGesto(history: History): History {
  return history.chave === null ? history : { ...history, chave: null };
}

export function desfazer(history: History): History {
  const anterior = history.passado[history.passado.length - 1];
  if (!anterior) return history;
  return {
    passado: history.passado.slice(0, -1),
    presente: anterior,
    futuro: [history.presente, ...history.futuro],
    chave: null,
  };
}

export function refazer(history: History): History {
  const proximo = history.futuro[0];
  if (!proximo) return history;
  return {
    passado: [...history.passado, history.presente],
    presente: proximo,
    futuro: history.futuro.slice(1),
    chave: null,
  };
}

export const podeDesfazer = (h: History) => h.passado.length > 0;
export const podeRefazer = (h: History) => h.futuro.length > 0;
