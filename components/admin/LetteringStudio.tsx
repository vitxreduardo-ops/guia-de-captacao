"use client";

import Link from "next/link";
import {
  AlignCenter,
  BookMarked,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Minus,
  Move,
  Share2,
  Redo2,
  Undo2,
  RotateCw,
  Palette,
  Plus,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Upload,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { snap, type Guia } from "@/lib/letteringSnap";
import {
  molaParada,
  passoDaMola,
  projetar,
  resistencia,
  velocidade,
  type Amostra,
  type Mola,
} from "@/lib/letteringMotion";
import {
  desfazer,
  despachar,
  encerrarGesto,
  estadoDeUmaTela,
  FORMATOS,
  historyOf,
  podeDesfazer,
  podeRefazer,
  refazer,
  telasCompletas,
  type Action,
  type Formato,
  type History,
} from "@/lib/letteringState";
import {
  fontesFaltando,
  guardarRascunho,
  lerRascunho,
  paraGuardar,
  validar as validarLayout,
} from "@/lib/letteringStorage";
import {
  carregarBiblioteca,
  carregarFontesAction,
  excluirLayoutAction,
  guardarFonteAction,
  guardarLayoutAction,
} from "@/app/admin/lettering/actions";
import type { FonteSalva, LayoutSalvo } from "@/lib/letteringLibrary";
import {
  agrupadoPorCategoria,
  catalogoDeFontes,
  CATEGORIAS_FONTE,
  PESOS_FONTE,
  type FonteDaBiblioteca,
  type OpcaoFonte,
} from "@/lib/letteringFontesMeta";
import { Button } from "@/components/ui/button";
import {
  angle,
  clamp,
  distance,
  hitsLayer,
  layerCorners,
  shortestTurn,
  unionBounds,
  alignedPosition,
  boundsOf,
  distributedValues,
  type AlignMode,
  type Layer,
  type Point,
  type Rect,
  type Size,
} from "@/lib/lettering";
import {
  drawLayer,
  esqueceMedidas,
  EXPORT_SCALE,
  measureLayer,
  PASSO_DA_GRADE,
  safeScale,
  STAGE,
} from "@/lib/letteringDraw";

const SYSTEM_FONTS = [
  { family: '"BootzyTM"', label: "Bootzy", category: "display" },
  { family: '"BobbyJonesSoft"', label: "Bobby Jones Soft", category: "display" },
  {
    family: '"BobbyJonesSoftOutline"',
    label: "Bobby Jones Soft Outline",
    category: "display",
  },
  { family: '"BobbyRoughSoft"', label: "Bobby Rough Soft", category: "display" },
  {
    family: '"BobbyRoughSoftOutline"',
    label: "Bobby Rough Soft Outline",
    category: "display",
  },
  { family: "Georgia, serif", label: "Georgia", category: "serif" },
  { family: "Helvetica, Arial, sans-serif", label: "Helvetica", category: "sans" },
  { family: "'Times New Roman', serif", label: "Times", category: "serif" },
  { family: "'Courier New', monospace", label: "Courier", category: "mono" },
  { family: "Impact, sans-serif", label: "Impact", category: "display" },
];

/** Fonte de emoji do sistema: o canvas desenha colorido, sem asset nenhum. */
const EMOJI_FAMILY =
  '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const EMOJI_RAPIDOS = ["✨", "🔥", "❤️", "⭐", "👉", "😂", "🎉", "📍"];

const INPUT =
  "w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-base text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none";

/**
 * Tracking acompanha o tamanho: texto miúdo pede um respiro entre letras, e
 * título grande pede o contrário. Um valor só serviria mal aos dois.
 */
const LABEL =
  "block text-sm font-semibold tracking-[0.01em] text-neutral-700";

/**
 * A biblioteca é a única superfície escura da ferramenta. Ela cobre a tela
 * inteira e some — não divide espaço com o resto do painel, então não gera a
 * inconsistência que um tema escuro pela metade geraria.
 */
const INPUT_ESCURO =
  "w-full rounded-md border border-white/15 bg-white/5 px-3 py-2 text-base text-neutral-100 placeholder:text-neutral-500 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none";

const LABEL_ESCURO =
  "block text-sm font-semibold tracking-[0.01em] text-neutral-300";

const BOTAO_CLARO = "bg-white text-neutral-900 hover:bg-neutral-200";

/**
 * Agrupa a biblioteca por categoria, na ordem de CATEGORIAS_FONTE, com as
 * fontes sem categoria no fim. Só entram grupos que têm fonte.
 */
function gruposDeFonte(fontes: FonteSalva[]): [string, FonteSalva[]][] {
  const ordem = [...CATEGORIAS_FONTE, ""];
  return ordem
    .map(
      (categoria) =>
        [
          categoria,
          fontes.filter(
            (f) =>
              (ordem.includes(f.category) ? f.category : "") === categoria,
          ),
        ] as [string, FonteSalva[]],
    )
    .filter(([, lista]) => lista.length > 0);
}

/** Xadrez de fundo: é assim que se enxerga que o PNG saiu mesmo transparente. */
/** A pessoa pediu menos movimento no sistema? Então nada de deslizar sozinho. */
function semMovimento() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Computador ou celular? No computador o estúdio abre em três colunas (dock à
 * esquerda, palco, camadas à direita); no celular fica a dock embaixo. O corte
 * é o mesmo `lg:` do Tailwind, pra classe e lógica nunca discordarem.
 */
const TELA_LARGA = "(min-width: 1024px)";
function assinarTelaLarga(avisar: () => void) {
  const mq = window.matchMedia(TELA_LARGA);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}
function useTelaLarga() {
  return useSyncExternalStore(
    assinarTelaLarga,
    () => window.matchMedia(TELA_LARGA).matches,
    () => false,
  );
}

/** Pulso curto onde o aparelho oferecer. No iPhone o Safari ignora, sem erro. */
function vibrar(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // aparelho sem vibração
  }
}

/**
 * Fundos de prova. O xadrez mostra que o PNG é mesmo transparente; os outros
 * existem porque a peça é um overlay — lettering branco some no xadrez claro e
 * o problema só apareceria depois, já no story.
 */
const FUNDOS = {
  xadrez:
    "repeating-conic-gradient(#e5e5e5 0% 25%, #ffffff 0% 50%) 50% / 16px 16px",
  claro: "#f5f5f4",
  escuro: "#171717",
  foto: "linear-gradient(160deg, #5b7fa6 0%, #a8b8a0 45%, #d9b98c 75%, #6b4f3a 100%)",
} as const;

/**
 * A vista sobre o palco: canto de onde se olha e quanto se aproxima. A peça
 * não muda de tamanho quando o zoom muda — o que muda é a lente.
 */
type Vista = { x: number; y: number; z: number };

/** Até onde a lente vai. Perto o bastante pra ajustar letra, longe o
 *  bastante pra ver a peça inteira fora do palco. */
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 5;

type Dock =
  | "texto"
  | "estilo"
  | "efeitos"
  | "emoji"
  | "camadas"
  | "alinhar"
  | "biblioteca"
  | "exportar";

let contador = 0;
function novaCamada(over: Partial<Layer> = {}): Layer {
  contador += 1;
  return {
    id: `camada-${contador}-${Date.now()}`,
    kind: "text",
    text: "Seu lettering aqui",
    family: SYSTEM_FONTS[0].family,
    size: 120,
    color: "#111111",
    align: "center",
    lineHeight: 1.1,
    tracking: 0,
    stroke: 0,
    strokeColor: "#ffffff",
    shadow: false,
    shadowBlur: 12,
    shadowX: 0,
    shadowY: 8,
    shadowColor: "#000000",
    box: false,
    boxColor: "#ffffff",
    boxPadding: 40,
    boxRadius: 24,
    x: STAGE.width / 2,
    y: STAGE.height / 2,
    rotation: 0,
    ...over,
  };
}

export function LetteringStudio() {
  // O rascunho é lido na primeira renderização: começar vazio e preencher
  // depois faria a peça piscar na tela a cada abertura.
  const [history, setHistory] = useState<History>(() => {
    const primeira = novaCamada();
    return historyOf(
      lerRascunho() ?? estadoDeUmaTela([primeira], primeira.id),
    );
  });
  const { layers, selectedId, telas, atual } = history.presente;
  const formato = telas[atual].formato;
  /**
   * A tela aberta. `STAGE` continua sendo a medida da vista (quanto do mundo
   * cabe na largura da janela em zoom 1); `palco` é a folha que vira arquivo.
   */
  const palco = FORMATOS[formato];
  const palcoRef = useRef<{ width: number; height: number }>(palco);

  const despacharAcao = useCallback(
    (action: Action) => setHistory((h) => despachar(h, action)),
    [],
  );
  const fecharPasso = useCallback(
    () => setHistory((h) => encerrarGesto(h)),
    [],
  );
  const setSelectedId = useCallback(
    (id: string | null) =>
      setHistory((h) => despachar(h, { type: "selecionar", id })),
    [],
  );
  const [fonts, setFonts] = useState<OpcaoFonte[]>(
    SYSTEM_FONTS.map((f) => ({ ...f, weight: "" })),
  );
  const [fontError, setFontError] = useState<string | null>(null);
  const [trim, setTrim] = useState(true);
  /** null = dock fechada. Um painel de cada vez, que é o que cabe no celular. */
  const [dock, setDock] = useState<Dock | null>(null);
  const larga = useTelaLarga();
  // Painéis laterais do computador, como no Figma: cada um fecha sozinho e
  // Cmd+\ some com os dois. Lembrado entre visitas.
  const [paineis, setPaineis] = useState<{ esq: boolean; dir: boolean }>(() => {
    if (typeof window === "undefined") return { esq: true, dir: true };
    try {
      return {
        esq: true,
        dir: true,
        ...JSON.parse(localStorage.getItem("lettering:paineis") ?? "{}"),
      };
    } catch {
      return { esq: true, dir: true };
    }
  });
  useEffect(() => {
    localStorage.setItem("lettering:paineis", JSON.stringify(paineis));
  }, [paineis]);
  // A ferramenta que está saindo continua desenhada enquanto a animação de
  // fechar corre: sem isso o painel encolheria vazio.
  const [fechando, setFechando] = useState<Dock | null>(null);
  // Onde, na largura da tela, o painel nasce e morre — o botão que o abriu.
  const [origemDoPainel, setOrigemDoPainel] = useState<number | null>(null);
  const aba = dock ?? fechando;
  // A biblioteca vem do servidor: até chegar, a folha mostra que está indo
  // buscar em vez de fingir que a estante está vazia.
  const [carregandoBiblioteca, setCarregandoBiblioteca] = useState(false);

  const dockRef = useRef<Dock | null>(null);
  const fecharDockRef = useRef<() => void>(() => {});

  /** Fecha a ferramenta aberta deixando a animação de saída correr. */
  const fecharDock = useCallback(() => {
    setFechando(dock);
    setDock(null);
  }, [dock]);

  /** Some sem animação de saída: quem já animou foi o gesto. */
  const fecharFolhaJa = useCallback(() => {
    setFechando(null);
    setDock(null);
  }, []);

  const folhaRef = useRef<HTMLDivElement | null>(null);
  const folhaAnimRef = useRef<number | null>(null);

  const moverFolha = useCallback((y: number) => {
    const el = folhaRef.current;
    if (!el) return;
    el.style.transform = y === 0 ? "" : `translateY(${y}px)`;
  }, []);

  /**
   * Solta a folha: quem decide se ela fecha é a velocidade, não onde o dedo
   * parou. Um puxão curto e rápido fecha; arrastar meia tela devagar e parar
   * volta pro lugar — é o que o gesto disse que a pessoa queria.
   */
  const soltarFolha = useCallback(
    (y: number, v: number) => {
      const altura = folhaRef.current?.getBoundingClientRect().height ?? 600;
      const fecha = y + projetar(v) > altura * 0.35;
      const alvo = fecha ? altura : 0;

      if (semMovimento()) {
        moverFolha(0);
        if (fecha) fecharFolhaJa();
        return;
      }

      let mola: Mola = { valor: y, velocidade: v };
      let anterior: number | null = null;

      const passo = (agora: number) => {
        if (!folhaRef.current) {
          folhaAnimRef.current = null;
          return;
        }
        const dt = anterior === null ? 1 / 60 : (agora - anterior) / 1000;
        anterior = agora;
        mola = passoDaMola(mola, alvo, dt);
        moverFolha(mola.valor);

        // Fechando, a folha some assim que sai da vista: esperar a mola
        // assentar lá fora só adiaria o palco voltar.
        if (fecha && mola.valor >= altura * 0.92) {
          folhaAnimRef.current = null;
          fecharFolhaJa();
          return;
        }
        if (molaParada(mola, alvo)) {
          folhaAnimRef.current = null;
          moverFolha(0);
          if (fecha) fecharFolhaJa();
          return;
        }
        folhaAnimRef.current = requestAnimationFrame(passo);
      };

      folhaAnimRef.current = requestAnimationFrame(passo);
    },
    [moverFolha, fecharFolhaJa],
  );

  /**
   * Puxar a folha pra baixo pra fechar. O cabeçalho é a alça: no corpo o
   * mesmo gesto é rolagem, e disputar os dois deixaria os dois ruins.
   */
  function onFolhaDown(e: React.PointerEvent) {
    const el = folhaRef.current;
    if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;

    if (folhaAnimRef.current !== null) {
      cancelAnimationFrame(folhaAnimRef.current);
      folhaAnimRef.current = null;
    }
    // A animação de entrada também escreve no transform: enquanto o dedo
    // manda, ela sai da frente — senão as duas brigam pelo mesmo valor.
    el.style.animation = "none";

    const t = getComputedStyle(el).transform;
    const partida = t === "none" ? 0 : new DOMMatrixReadOnly(t).m42;
    const inicioY = e.clientY;
    const amostras: Amostra[] = [];

    const mover = (ev: PointerEvent) => {
      const bruto = partida + (ev.clientY - inicioY);
      // Pra cima a folha resiste: não há mais folha pra puxar, e parar seco
      // leria como travamento.
      const y =
        bruto >= 0
          ? bruto
          : -resistencia(-bruto, el.getBoundingClientRect().height);
      amostras.push({ valor: y, t: ev.timeStamp });
      if (amostras.length > 12) amostras.shift();
      moverFolha(y);
    };

    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      const y = amostras.length ? amostras[amostras.length - 1].valor : partida;
      soltarFolha(y, velocidade(amostras));
    };

    window.addEventListener("pointermove", mover, { passive: true });
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  /** Itens saindo da lista, e o que acabou de entrar nela. */
  const [saindoDaLista, setSaindoDaLista] = useState<string[]>([]);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [rolado, setRolado] = useState(false);
  /** A peça acabou de chegar de um layout salvo: o palco anuncia isso. */
  const [chegando, setChegando] = useState(false);
  const [layouts, setLayouts] = useState<LayoutSalvo[]>([]);
  const [fontesSalvas, setFontesSalvas] = useState<FonteSalva[]>([]);
  const [nomeDoLayout, setNomeDoLayout] = useState("");
  /**
   * Qual layout da biblioteca está aberto, e como ele era quando abriu. A
   * assinatura olha só as camadas: escolher uma camada não é alteração, e sem
   * isso o aviso de não salvo acendia a cada toque no palco.
   */
  const [aberto, setAberto] = useState<{
    id: string;
    nome: string;
    assinatura: string;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  /**
   * `comDesfazer` só existe onde desfazer é a resposta certa. Num recado de
   * "salvo", o botão desfaria a última edição — não o salvamento.
   */
  /** Ajustes da vista, no canto do palco. */
  const [ajustes, setAjustes] = useState(false);
  useEffect(() => {
    if (!ajustes) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAjustes(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [ajustes]);
  const [grade, setGrade] = useState(false);
  const [encaixe, setEncaixe] = useState(true);
  const [aviso, setAviso] = useState<{
    texto: string;
    comDesfazer?: boolean;
  } | null>(null);
  const [sizes, setSizes] = useState<Map<string, Size>>(new Map());
  /** PNG só existe depois de pedir: gerar em 3x a cada toque trava o celular. */
  const [png, setPng] = useState<{
    url: string;
    largura: number;
    altura: number;
  } | null>(null);
  const [qualidade, setQualidade] = useState(EXPORT_SCALE);
  /** Fundo da prévia: a peça é um overlay e precisa ser vista sobre os dois. */
  const [fundo, setFundo] = useState<"xadrez" | "claro" | "escuro" | "foto">(
    "xadrez",
  );
  /** O arquivo pronto pra folha de compartilhamento do sistema. */
  const arquivoRef = useRef<File | null>(null);
  /**
   * Nem todo navegador entrega arquivo pra folha do sistema. Onde não entrega,
   * o caminho antigo — segurar o dedo na imagem — continua valendo.
   */
  const podeCompartilhar = useSyncExternalStore(
    () => () => {},
    () =>
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({
        files: [new File([], "t.png", { type: "image/png" })],
      }),
    () => false,
  );

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  /** Dedos em cima do palco, por pointerId, em coordenadas do palco. */
  const pointersRef = useRef<Map<number, Point>>(new Map());
  /**
   * Os mesmos dedos, mas na medida da tela.
   *
   * A pinça precisa disto: em coordenadas do palco a distância entre os dedos
   * já vem dividida pelo zoom, e usar isso pra calcular o próprio zoom se
   * realimenta — afastar os dedos acabava diminuindo a peça.
   */
  const dedosNaTelaRef = useRef<Map<number, Point>>(new Map());
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  /**
   * Onde o dedo encostou, na medida da tela, e se o gesto já virou movimento.
   *
   * Sem essa folga, o tremor natural do dedo num toque de escolha já arrastava
   * a peça e gravava um passo no histórico — e tocar o vazio pra desmarcar
   * mexia a vista de brinde.
   */
  const inicioRef = useRef<{ ponto: Point; armado: boolean } | null>(null);

  /** Folga em pixels de tela antes de um toque virar arrasto. */
  const FOLGA_DO_ARRASTO = 10;

  /**
   * Dois dedos que encostam e saem sem mexer nada desfazem, como no sistema.
   *
   * Desfazer é a ação que autoriza experimentar, e num editor de toque é das
   * mais frequentes — estava a dois toques, dentro do menu de ajustes. Um
   * gesto sem alvo resolve sem tomar espaço de tela.
   */
  const doisDedosRef = useRef<{ t: number; moveu: boolean } | null>(null);
  /**
   * Navegação do palco: arrastar o vazio move a vista, dois dedos aproximam.
   * A pinça é da lente, não da peça — o tamanho da peça sai das alças, como
   * em qualquer editor.
   */
  const navRef = useRef<{
    modo: "mover" | "lente";
    /** Ponto do palco sob o dedo (ou sob o meio dos dedos) quando começou. */
    ancora: Point;
    /** Onde esse ponto estava na tela, em unidades de palco sem zoom. */
    ancoraLocal: Point;
    distancia: number;
    zoom: number;
  } | null>(null);

  /** Mesma conta da pinça, mas com um dedo só, puxando a alça do canto. */
  const alcaRef = useRef<{
    id: string;
    distancia: number;
    angulo: number;
    size: number;
    rotation: number;
  } | null>(null);

  /**
   * O que o gesto está mudando neste instante, fora do React.
   *
   * Enquanto o dedo está na tela o desenho lê daqui e pinta em
   * requestAnimationFrame. Mandar cada movimento pro estado reconciliava a
   * árvore inteira — painel, lista, abas — sessenta vezes por segundo só pra
   * mover um número. O estado recebe o resultado quando o gesto acaba.
   */
  const vivoRef = useRef<(Partial<Layer> & { id: string }) | null>(null);
  const guiasRef = useRef<Guia[]>([]);
  const quadroRef = useRef<number | null>(null);
  const medidasRef = useRef<Map<string, Size>>(new Map());
  const camadasRef = useRef<Layer[]>(layers);
  const gradeRef = useRef(false);
  const encaixeRef = useRef(true);
  const selecaoRef = useRef<string | null>(selectedId);
  /** Posições recentes do dedo, pra saber a velocidade na hora de soltar. */
  const amostrasRef = useRef<{ x: Amostra[]; y: Amostra[] }>({ x: [], y: [] });
  const animacaoRef = useRef<number | null>(null);
  const medirRef = useRef<HTMLCanvasElement | null>(null);
  /**
   * A moldura com as alças é DOM, não canvas: alça precisa receber toque. Ela
   * é posicionada direto pelo style dentro do laço de pintura, sem passar pelo
   * React — no meio de um gesto isso custaria um render por quadro.
   */
  const molduraRef = useRef<HTMLDivElement | null>(null);
  /**
   * Tamanho do palco na tela, medido fora do laço.
   *
   * Perguntar isso ao navegador obriga ele a recalcular a página, e estava
   * sendo perguntado a cada movimento de dedo e a cada quadro de desenho.
   */
  const caixaDoPalcoRef = useRef<DOMRect | null>(null);
  /**
   * Altura da janela em unidades do palco.
   *
   * A janela deixou de ter a proporção do palco: ela ocupa a tela que sobra, e
   * o palco virou o mundo por onde se anda. A largura visível continua sendo a
   * largura do palco em zoom 1; a altura sai da forma da janela.
   */
  const alturaVisivelRef = useRef(STAGE.height);
  /** A pintura vista de fora, pra quem é declarado antes dela. */
  const pinturaRef = useRef<() => void>(() => {});
  /**
   * A vista ainda é a da abertura, ou a pessoa já mexeu nela?
   *
   * Enquanto ninguém mexeu, toda mudança de tamanho da janela reenquadra: no
   * iPhone a barra do Safari some na primeira rolagem e o palco muda de altura
   * depois de a tela já ter aberto. Sem isso, o enquadramento nascia certo pra
   * uma altura que durava um segundo.
   */
  const vistaTocadaRef = useRef(false);
  const enquadrarRef = useRef<() => void>(() => {});
  /**
   * Deslocamento da vista, em unidades do palco.
   *
   * O painel de ferramentas sobe por cima do palco e tapa justamente onde a
   * peça costuma estar. Em vez de encolher o palco, a vista anda até deixar a
   * camada escolhida na faixa que sobrou visível.
   */
  const camRef = useRef<Vista>({ x: 0, y: 0, z: 1 });
  const camAnimRef = useRef<number | null>(null);
  /** Posições recentes da vista, pra ela continuar como a peça continua. */
  const amostrasDaVistaRef = useRef<{ x: Amostra[]; y: Amostra[] }>({
    x: [],
    y: [],
  });

  /** Último toque, pra reconhecer o segundo como duplo. */
  const toqueRef = useRef<{
    id: string | null;
    t: number;
    ponto: Point;
  } | null>(null);
  /**
   * O atalho de teclado é registrado uma vez só e precisa chamar as ações
   * atuais; guardá-las em ref evita reassinar o evento a cada render.
   */
  const duplicarRef = useRef<(id: string) => void>(() => {});
  const removerRef = useRef<(id: string) => void>(() => {});

  const selected = layers.find((l) => l.id === selectedId) ?? null;

  const sensors = useSensors(
    // Sem a distância mínima, o toque que escolhe a camada viraria arraste.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  /** Remede o palco quando ele muda de tamanho, e não durante o gesto. */
  useEffect(() => {
    const palco = stageRef.current;
    if (!palco) return;
    const medir = () => {
      const caixa = palco.getBoundingClientRect();
      caixaDoPalcoRef.current = caixa;
      if (caixa.width > 0) {
        alturaVisivelRef.current = (caixa.height / caixa.width) * STAGE.width;
        const canvas = stageCanvasRef.current;
        if (canvas) {
          // O canvas acompanha a forma da janela, senão o desenho estica.
          const altura = Math.round(alturaVisivelRef.current);
          if (canvas.height !== altura) {
            canvas.height = altura;
            pinturaRef.current();
          }
        }
        if (!vistaTocadaRef.current) enquadrarRef.current();
      }
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(palco);
    window.addEventListener("scroll", medir, true);
    window.addEventListener("resize", medir);
    return () => {
      observador.disconnect();
      window.removeEventListener("scroll", medir, true);
      window.removeEventListener("resize", medir);
    };
  }, []);

  // O desenho roda fora do React e precisa enxergar o estado atual sem ser
  // recriado a cada render — por isso o espelho em refs.
  useEffect(() => {
    camadasRef.current = layers;
    selecaoRef.current = selectedId;
    gradeRef.current = grade;
    encaixeRef.current = encaixe;
    pinturaRef.current = pintar;
  });

  /** A camada como ela está agora, já com o que o gesto está mexendo. */
  const comGesto = useCallback((layer: Layer): Layer => {
    const vivo = vivoRef.current;
    return vivo && vivo.id === layer.id ? { ...layer, ...vivo } : layer;
  }, []);

  /** Desenha o palco: as camadas, a moldura da escolhida e as guias do imã. */
  const pintar = useCallback(() => {
    quadroRef.current = null;
    const canvas = stageCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const base = canvas.width / STAGE.width;
    const { x: camX, y: camY, z } = camRef.current;
    const escala = base * z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(escala, escala);
    ctx.translate(-camX, -camY);

    // A grade vem primeiro, atrás de tudo: ela é chão, não conteúdo. Os
    // pontos são desenhados só onde a vista alcança — percorrer o palco
    // inteiro custaria caro quando a lente está bem aproximada.
    if (gradeRef.current) {
      const passo = PASSO_DA_GRADE;
      const raio = Math.max(1, 1.5 / z);
      const de = {
        x: Math.floor(camX / passo) * passo,
        y: Math.floor(camY / passo) * passo,
      };
      const ate = {
        x: camX + STAGE.width / z,
        y: camY + alturaVisivelRef.current / z,
      };
      ctx.fillStyle = "rgba(23, 23, 23, .22)";
      for (let x = de.x; x <= ate.x; x += passo) {
        for (let y = de.y; y <= ate.y; y += passo) {
          ctx.beginPath();
          ctx.arc(x, y, raio, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    camadasRef.current.forEach((base) => {
      if (base.hidden) return;
      const layer = comGesto(base);
      ctx.save();
      ctx.translate(layer.x, layer.y);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      drawLayer(ctx, layer);
      ctx.restore();
    });

    // A folha: o que fica fora dela não sai no arquivo, então fica velado, e
    // a borda diz onde a tela termina. Nunca vai pro canvas da exportação.
    {
      const folha = palcoRef.current;
      const longe = 1e5;
      ctx.beginPath();
      ctx.rect(-longe, -longe, longe * 2, longe * 2);
      ctx.rect(0, 0, folha.width, folha.height);
      ctx.fillStyle = "rgba(115, 115, 115, .28)";
      ctx.fill("evenodd");
      ctx.lineWidth = 1.5 / escala;
      ctx.strokeStyle = "rgba(23, 23, 23, .45)";
      ctx.strokeRect(0, 0, folha.width, folha.height);
    }

    // A moldura é DOM por causa das alças, e acompanha o gesto pelo style —
    // como as guias, ela nunca toca o canvas da exportação.
    const escolhida = camadasRef.current.find(
      (l) => l.id === selecaoRef.current,
    );
    const medida = escolhida ? medidasRef.current.get(escolhida.id) : null;
    const moldura = molduraRef.current;
    if (moldura) {
      if (escolhida && medida && !escolhida.hidden) {
        const layer = comGesto(escolhida);
        moldura.hidden = false;

        // Tamanho e posição em porcentagem obrigavam o navegador a recalcular
        // a página a cada quadro. Agora o tamanho fica fixo — na medida sem
        // zoom — e o gesto inteiro cabe numa transformação, que é o que o
        // navegador compõe sem refazer conta de layout.
        const caixa = caixaDoPalcoRef.current;
        const porUnidade = (caixa?.width ?? STAGE.width) / STAGE.width;

        const larguraBase = Math.round(medida.width * porUnidade);
        const alturaBase = Math.round(medida.height * porUnidade);
        if (moldura.dataset.w !== String(larguraBase)) {
          moldura.dataset.w = String(larguraBase);
          moldura.style.width = `${larguraBase}px`;
        }
        if (moldura.dataset.h !== String(alturaBase)) {
          moldura.dataset.h = String(alturaBase);
          moldura.style.height = `${alturaBase}px`;
        }
        const px = (layer.x - camX) * z * porUnidade;
        const py = (layer.y - camY) * z * porUnidade;
        moldura.style.transform =
          `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%) ` +
          `rotate(${layer.rotation}deg) scale(${z})`;
        // As alças desfazem esta escala pra continuarem do tamanho do dedo.
        if (moldura.dataset.z !== String(z)) {
          moldura.dataset.z = String(z);
          moldura.style.setProperty("--zoom", String(z));
        }
      } else {
        moldura.hidden = true;
      }
    }

    if (guiasRef.current.length > 0) {
      ctx.save();
      ctx.strokeStyle = "#D4187C";
      ctx.lineWidth = 1.5 / escala;
      ctx.setLineDash([]);
      guiasRef.current.forEach((guia) => {
        ctx.beginPath();
        if (guia.eixo === "x") {
          ctx.moveTo(guia.pos, camY);
          ctx.lineTo(guia.pos, camY + alturaVisivelRef.current / z);
        } else {
          ctx.moveTo(camX, guia.pos);
          ctx.lineTo(camX + STAGE.width / z, guia.pos);
        }
        ctx.stroke();
      });
      ctx.restore();
    }
  }, [comGesto]);

  const agendarPintura = useCallback(() => {
    if (quadroRef.current !== null) return;
    quadroRef.current = requestAnimationFrame(pintar);
  }, [pintar]);

  /**
   * Mede as camadas e redesenha. A medição é síncrona quando as fontes já
   * estão prontas: esperar uma promessa a cada mudança punha o desenho um
   * passo atrás do dedo mesmo quando não havia fonte nova pra carregar.
   */
  useEffect(() => {
    const canvas = stageCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;

    const medirTudo = () => {
      const medidas = new Map<string, Size>();
      layers.forEach((layer) =>
        medidas.set(layer.id, measureLayer(ctx, layer)),
      );
      medidasRef.current = medidas;
      setSizes(medidas);
      pintar();
    };

    const usadas = [...new Set(layers.map((l) => `${l.size}px ${l.family}`))];
    const faltaCarregar = usadas.filter((f) => {
      try {
        return !document.fonts.check(f);
      } catch {
        // Família que o navegador recusa: tratar como pronta e usar a reserva.
        return false;
      }
    });

    if (faltaCarregar.length === 0) {
      medirTudo();
      return;
    }

    let cancelado = false;
    Promise.all(
      faltaCarregar.map((f) => document.fonts.load(f).catch(() => null)),
    ).then(() => {
      if (cancelado) return;
      // Chegou fonte: o que já foi medido pode ter sido medido com a reserva.
      esqueceMedidas();
      medirTudo();
    });
    return () => {
      cancelado = true;
    };
  }, [layers, pintar]);

  /** Redesenha o que não passa pela medição: a escolha e a grade. */
  useEffect(() => {
    pintar();
  }, [selectedId, grade, pintar]);

  /**
   * As fontes vêm na carga da tela, e não só quando a biblioteca abre: elas
   * aparecem no seletor de fonte junto com as do app.
   */
  useEffect(() => {
    let cancelado = false;
    carregarFontesAction()
      .then((fontes) => {
        if (!cancelado) setFontesSalvas(fontes);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  /** Os layouts continuam sendo buscados quando a aba abre. */
  useEffect(() => {
    if (dock !== "biblioteca") return;
    let cancelado = false;
    setCarregandoBiblioteca(true);
    carregarBiblioteca()
      .then(({ layouts, fontes }) => {
        if (cancelado) return;
        setLayouts(layouts);
        setFontesSalvas(fontes);
      })
      .catch(() => {
        if (!cancelado) setAviso({ texto: "Não deu pra ler a biblioteca." });
      })
      .finally(() => {
        if (!cancelado) setCarregandoBiblioteca(false);
      });
    return () => {
      cancelado = true;
    };
  }, [dock]);

  // O atalho de teclado é assinado uma vez e chama as ações atuais por ref.
  useEffect(() => {
    duplicarRef.current = duplicar;
    removerRef.current = remover;
    dockRef.current = dock;
    fecharDockRef.current = fecharDock;
  });

  /** Desliza a vista até o enquadramento pedido, com mola. */
  const animarVista = useCallback(
    (alvo: Vista) => {
      if (camAnimRef.current !== null) {
        cancelAnimationFrame(camAnimRef.current);
        camAnimRef.current = null;
      }

      if (semMovimento()) {
        camRef.current = alvo;
        pintar();
        return;
      }

      let molaX: Mola = { valor: camRef.current.x, velocidade: 0 };
      let molaY: Mola = { valor: camRef.current.y, velocidade: 0 };
      // O zoom anda numa escala bem menor que as coordenadas; a mola dele
      // trabalha em passos de mil pra parar no mesmo momento que as outras.
      let molaZ: Mola = { valor: camRef.current.z * 1000, velocidade: 0 };
      const alvoZ = alvo.z * 1000;
      let anterior: number | null = null;

      const passo = (agora: number) => {
        const dt = anterior === null ? 1 / 60 : (agora - anterior) / 1000;
        anterior = agora;
        molaX = passoDaMola(molaX, alvo.x, dt, 0.4);
        molaY = passoDaMola(molaY, alvo.y, dt, 0.4);
        molaZ = passoDaMola(molaZ, alvoZ, dt, 0.4);
        camRef.current = {
          x: molaX.valor,
          y: molaY.valor,
          z: molaZ.valor / 1000,
        };
        pintar();

        if (
          molaParada(molaX, alvo.x) &&
          molaParada(molaY, alvo.y) &&
          molaParada(molaZ, alvoZ)
        ) {
          camRef.current = alvo;
          camAnimRef.current = null;
          pintar();
          return;
        }
        camAnimRef.current = requestAnimationFrame(passo);
      };
      camAnimRef.current = requestAnimationFrame(passo);
    },
    [pintar],
  );

  /**
   * Traz de volta o que está desenhado, mesmo depois de a peça ser arrastada
   * pra longe, e escolhe o zoom que faz tudo caber com folga.
   */
  const centralizar = useCallback(() => {
    vistaTocadaRef.current = true;
    const caixas = camadasRef.current
      .filter((l) => !l.hidden)
      .map((l) => {
        const size = medidasRef.current.get(l.id);
        return size ? layerCorners(l, size) : null;
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    // Sem nada desenhado, centralizar é o mesmo que voltar pra abertura: o
    // palco inteiro na tela.
    const folha = palcoRef.current;
    const palcoInteiro = clamp(
      Math.min(
        1,
        alturaVisivelRef.current / folha.height,
        STAGE.width / folha.width,
      ) * 0.92,
      ZOOM_MIN,
      ZOOM_MAX,
    );

    const conteudo = unionBounds(caixas);
    if (!conteudo) {
      animarVista({
        x: folha.width / 2 - STAGE.width / 2 / palcoInteiro,
        y: folha.height / 2 - alturaVisivelRef.current / 2 / palcoInteiro,
        z: palcoInteiro,
      });
      return;
    }

    const largura = Math.max(1, conteudo.right - conteudo.left);
    const altura = Math.max(1, conteudo.bottom - conteudo.top);
    // O zoom não passa de 1: centralizar é trazer de volta o que sumiu, não
    // aproximar. Numa peça pequena, aproximar abria a tela por dentro dela —
    // e chegar perto é escolha de quem está trabalhando, com a pinça.
    const z = clamp(
      Math.min(
        1,
        Math.min(STAGE.width / largura, alturaVisivelRef.current / altura) *
          0.85,
      ),
      ZOOM_MIN,
      ZOOM_MAX,
    );

    animarVista({
      x: (conteudo.left + conteudo.right) / 2 - STAGE.width / 2 / z,
      y: (conteudo.top + conteudo.bottom) / 2 - alturaVisivelRef.current / 2 / z,
      z,
    });
  }, [animarVista]);

  /**
   * Enquadra o palco inteiro na janela.
   *
   * A abertura enquadrava o que estava desenhado, e uma peça pequena levava a
   * vista a 3 ou 4 vezes — a tela abria por dentro do lettering, com as alças
   * gigantes e metade do palco fora. Quem chega quer ver a folha toda; passar
   * perto é escolha de quem já está trabalhando.
   *
   * O zoom não passa de 1: acima disso o palco já não caberia na largura.
   */
  const enquadrarPalco = useCallback(() => {
    // A folha inteira na janela, com uma margem pra borda dela aparecer: no
    // 16x9 é a largura que manda, no story é a altura.
    const folha = palcoRef.current;
    const z = clamp(
      Math.min(
        1,
        alturaVisivelRef.current / folha.height,
        STAGE.width / folha.width,
      ) * 0.92,
      ZOOM_MIN,
      ZOOM_MAX,
    );
    camRef.current = {
      x: folha.width / 2 - STAGE.width / 2 / z,
      y: folha.height / 2 - alturaVisivelRef.current / 2 / z,
      z,
    };
    pintar();
  }, [pintar]);

  useEffect(() => {
    enquadrarRef.current = enquadrarPalco;
    // O efeito que mede a janela roda antes deste e só encontra a função
    // vazia: o primeiro enquadramento é este aqui.
    if (!vistaTocadaRef.current) enquadrarPalco();
  }, [enquadrarPalco]);

  // Outra tela ou outro tamanho: a folha muda e a vista volta a enquadrá-la
  // inteira, senão o story abriria cortado na altura do quadrado.
  useEffect(() => {
    palcoRef.current = palco;
    vistaTocadaRef.current = false;
    enquadrarRef.current();
  }, [palco, atual]);

  /** Guarda o rascunho a cada mudança: fechar a aba não pode custar o layout. */
  useEffect(() => {
    guardarRascunho(history.presente);
  }, [history.presente]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  /** Atalhos de teclado no computador. No celular valem os botões do palco. */
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      // Dentro de um campo o teclado é do texto que está sendo digitado.
      if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return;

      // Esc fecha o que estiver aberto por cima da peça. Numa folha que
      // cobre a tela, sair tem que ter mais de um caminho.
      if (e.key === "Escape" && dockRef.current) {
        e.preventDefault();
        fecharDockRef.current();
        return;
      }

      const comando = e.metaKey || e.ctrlKey;

      if (comando && e.key === "\\") {
        e.preventDefault();
        setPaineis((p) => {
          const algum = p.esq || p.dir;
          return { esq: !algum, dir: !algum };
        });
        return;
      }

      if (comando && e.key.toLowerCase() === "z") {
        e.preventDefault();
        setHistory((h) => (e.shiftKey ? refazer(h) : desfazer(h)));
        return;
      }

      const escolhida = selecaoRef.current;
      if (!escolhida) return;

      if (comando && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicarRef.current(escolhida);
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removerRef.current(escolhida);
        return;
      }

      const passos: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const passo = passos[e.key];
      if (!passo) return;

      e.preventDefault();
      // Shift anda em salto; sozinha, a seta ajusta fino.
      const distancia = e.shiftKey ? 20 : 2;
      const camada = camadasRef.current.find((l) => l.id === escolhida);
      if (!camada) return;
      despacharAcao({
        type: "alterar",
        id: escolhida,
        patch: {
          x: camada.x + passo[0] * distancia,
          y: camada.y + passo[1] * distancia,
        },
        coalesce: `teclado:${escolhida}`,
      });
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [despacharAcao]);

  const patch = useCallback(
    (over: Partial<Layer>, coalesce?: string) => {
      if (!selectedId) return;
      despacharAcao({ type: "alterar", id: selectedId, patch: over, coalesce });
    },
    [selectedId, despacharAcao],
  );

  /**
   * O toque acertou o desenho, e não só a caixa?
   *
   * Desenha a camada num canvas de um pixel só, posicionado exatamente onde o
   * dedo encostou, e olha se saiu tinta ali. Sem isso, tocar num canto vazio
   * de um texto girado selecionava a peça e travava o acesso ao que está
   * atrás dela.
   */
  const acertaODesenho = useCallback((layer: Layer, ponto: Point) => {
    try {
      const canvas = (medirRef.current ??= document.createElement("canvas"));
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return true;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, 1, 1);
      ctx.translate(0.5 - ponto.x, 0.5 - ponto.y);
      ctx.translate(layer.x, layer.y);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      drawLayer(ctx, layer);

      return ctx.getImageData(0, 0, 1, 1).data[3] > 0;
    } catch {
      // Sem leitura de pixel, a caixa volta a ser a resposta.
      return true;
    }
  }, []);

  /**
   * Qual camada o toque escolhe: a de cima cujo desenho está sob o dedo.
   *
   * A tolerância em volta do ponto existe pra letra fina não exigir mira. E
   * não há mais volta pra caixa quando nada é acertado: no vazio o toque passa
   * a arrastar o palco, e a caixa — que é enorme numa frase larga — roubaria
   * esse gesto em quase toda a tela.
   */
  const camadaNoPonto = useCallback(
    (ponto: Point) => {
      const folga = (STAGE.width * 0.012) / camRef.current.z;
      const vizinhos: Point[] = [
        ponto,
        { x: ponto.x - folga, y: ponto.y },
        { x: ponto.x + folga, y: ponto.y },
        { x: ponto.x, y: ponto.y - folga },
        { x: ponto.x, y: ponto.y + folga },
      ];

      for (let i = camadasRef.current.length - 1; i >= 0; i--) {
        const l = camadasRef.current[i];
        if (l.hidden) continue;
        const size = medidasRef.current.get(l.id);
        if (!size) continue;
        if (!vizinhos.some((v) => hitsLayer(v, l, size))) continue;
        if (vizinhos.some((v) => acertaODesenho(l, v))) return l;
      }
      return null;
    },
    [acertaODesenho],
  );

  /** Caixas das outras camadas, que é contra elas que o imã procura encaixe. */
  const outrasCaixas = useCallback((id: string) => {
    const fora: Rect[] = [];
    camadasRef.current.forEach((l) => {
      if (l.id === id) return;
      const size = medidasRef.current.get(l.id);
      if (size) fora.push(boundsOf(l, size));
    });
    return fora;
  }, []);

  /**
   * Aplica o imã e guarda as guias do encaixe. A tolerância acompanha o
   * tamanho do palco, não a tela: em telas diferentes o imã precisa pegar no
   * mesmo lugar do desenho.
   */
  const comImã = useCallback(
    (id: string, x: number, y: number) => {
      const size = medidasRef.current.get(id);
      if (!size) {
        guiasRef.current = [];
        return { x, y };
      }
      const r = snap(
        { x, y },
        size,
        outrasCaixas(id),
        palcoRef.current,
        STAGE.width * 0.012,
      );
      const grudouAgora =
        r.guias.length > guiasRef.current.length && r.guias.length > 0;
      guiasRef.current = r.guias;
      // Um toque curto no encaixe: confirma sem exigir que o olho verifique.
      if (grudouAgora) vibrar(8);
      return { x: r.x, y: r.y };
    },
    [outrasCaixas],
  );

  /**
   * Grava o resultado do gesto no histórico, como um passo só.
   *
   * `continua` é o caso de pegar a peça em pleno voo: o estado precisa ser
   * gravado agora, senão o arrasto seguinte partiria da posição de antes do
   * arremesso e a peça saltaria. Mas o desfazer tem que voltar o arremesso
   * inteiro, não o meio dele — por isso o passo fica aberto e o gesto
   * seguinte substitui o topo em vez de empilhar.
   */
  const encerrarComCommit = useCallback(
    (continua = false) => {
      const vivo = vivoRef.current;
      guiasRef.current = [];
      if (!vivo) {
        if (!continua) fecharPasso();
        agendarPintura();
        return;
      }
      const { id, ...patch } = vivo;
      vivoRef.current = null;
      despacharAcao({ type: "alterar", id, patch, coalesce: `gesto:${id}` });
      if (!continua) fecharPasso();
      agendarPintura();
    },
    [despacharAcao, fecharPasso, agendarPintura],
  );

  /**
   * Solta a camada continuando o movimento que o dedo deu: projeta onde ela
   * pararia, deixa o imã escolher o encaixe perto dali e assenta com mola,
   * herdando a velocidade — sem isso aparece uma emenda entre arrastar e
   * animar.
   */
  const soltarComInercia = useCallback(
    (id: string) => {
      const vivo = vivoRef.current;
      if (!vivo || vivo.x === undefined || vivo.y === undefined) {
        encerrarComCommit();
        return;
      }

      const vx = velocidade(amostrasRef.current.x);
      const vy = velocidade(amostrasRef.current.y);

      // O destino fica dentro do palco: sem esse limite um arremesso mandava a
      // peça pra fora da tela, onde não há como tocar nela de novo.
      const destino = {
        x: clamp(vivo.x + projetar(vx), 0, palcoRef.current.width),
        y: clamp(vivo.y + projetar(vy), 0, palcoRef.current.height),
      };
      const alvo = comImã(id, destino.x, destino.y);

      // Aba escondida não pinta quadro nenhum, e a mola nunca terminaria: o
      // gesto ficaria pendente até a pessoa voltar pro app. Quem pediu menos
      // movimento no sistema também não quer ver a peça deslizando sozinha —
      // nos dois casos ela vai direto pro destino e o passo é gravado.
      if (document.hidden || semMovimento()) {
        vivoRef.current = { id, x: alvo.x, y: alvo.y };
        encerrarComCommit();
        return;
      }

      let molaX: Mola = { valor: vivo.x, velocidade: vx };
      let molaY: Mola = { valor: vivo.y, velocidade: vy };
      let anterior: number | null = null;

      const passo = (agora: number) => {
        const dt = anterior === null ? 1 / 60 : (agora - anterior) / 1000;
        anterior = agora;
        // Eixos independentes: uma mola só na distância desandaria quando x e y
        // saem com velocidades diferentes.
        molaX = passoDaMola(molaX, alvo.x, dt);
        molaY = passoDaMola(molaY, alvo.y, dt);
        vivoRef.current = { id, x: molaX.valor, y: molaY.valor };
        pintar();

        if (molaParada(molaX, alvo.x) && molaParada(molaY, alvo.y)) {
          animacaoRef.current = null;
          vivoRef.current = { id, x: alvo.x, y: alvo.y };
          encerrarComCommit();
          return;
        }
        animacaoRef.current = requestAnimationFrame(passo);
      };

      animacaoRef.current = requestAnimationFrame(passo);
    },
    [comImã, encerrarComCommit, pintar],
  );

  /**
   * Rede de segurança pros gestos do palco: se o dedo levantar fora dele — ou
   * o navegador cancelar o toque — o gesto morre junto, e o que ele mudou
   * vira passo. Sem isso o movimento ficava só no desenho e sumia no
   * recarregamento seguinte.
   */
  useEffect(() => {
    const encerrar = () => {
      // Um microtask de atraso deixa o handler do palco agir primeiro. Sem
      // isso esta rede cortaria a inércia antes de ela começar, e todo
      // arremesso pararia debaixo do dedo.
      queueMicrotask(() => {
        pointersRef.current.clear();
        dedosNaTelaRef.current.clear();
        dragRef.current = null;
        navRef.current = null;
        // Sem animação em curso, o dedo que levanta fecha o passo — mesmo
        // que não haja nada vivo pra gravar. É o que impede um passo deixado
        // aberto por uma interrupção de grudar no próximo gesto.
        if (animacaoRef.current === null) {
          encerrarComCommit();
        }
      });
    };
    window.addEventListener("pointerup", encerrar);
    window.addEventListener("pointercancel", encerrar);
    return () => {
      window.removeEventListener("pointerup", encerrar);
      window.removeEventListener("pointercancel", encerrar);
    };
  }, [encerrarComCommit]);

  /** Coordenadas do dedo convertidas pro tamanho real do palco. */
  function stagePoint(e: React.PointerEvent | PointerEvent): Point {
    return pontoDoPalco(e.clientX, e.clientY);
  }

  /**
   * Liga o gesto do palco a ouvintes do próprio navegador, e não aos do React.
   *
   * O botão de mover já fazia assim e era visivelmente mais leve que arrastar
   * direto no palco. O caminho do React passa por delegação e reconciliação
   * antes de chegar aqui; num gesto contínuo isso é uma volta inteira por
   * evento, e no celular a mão sente.
   */
  const ouvindoRef = useRef(false);

  const ligarGestoNativo = useCallback(() => {
    if (ouvindoRef.current) return;
    ouvindoRef.current = true;

    const mover = (ev: PointerEvent) => tratarMovimento(ev);
    const soltar = (ev: PointerEvent) => {
      tratarFim(ev);
      if (pointersRef.current.size === 0) {
        ouvindoRef.current = false;
        window.removeEventListener("pointermove", mover);
        window.removeEventListener("pointerup", soltar);
        window.removeEventListener("pointercancel", soltar);
      }
    };

    window.addEventListener("pointermove", mover, { passive: true });
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * O ponto do palco de volta pra medida da tela, sem o zoom aplicado. É com
   * ele que a vista é recalculada pra manter algo parado sob o dedo.
   */
  const localDoPalco = useCallback((ponto: Point): Point => {
    const { x, y, z } = camRef.current;
    return { x: (ponto.x - x) * z, y: (ponto.y - y) * z };
  }, []);

  /** Ponto do dedo na medida da tela, em unidades de palco e sem zoom. */
  const localDaTela = useCallback((clientX: number, clientY: number): Point => {
    const rect =
      caixaDoPalcoRef.current ?? stageRef.current!.getBoundingClientRect();
    // A mesma escala nos dois eixos: a janela não tem mais a proporção do
    // palco, e usar a altura dela aqui deformaria o gesto.
    const porUnidade = rect.width / STAGE.width;
    return {
      x: (clientX - rect.left) / porUnidade,
      y: (clientY - rect.top) / porUnidade,
    };
  }, []);

  /** Da tela pro palco, já somando o quanto a vista está deslocada. */
  const pontoDoPalco = useCallback((clientX: number, clientY: number): Point => {
    const rect =
      caixaDoPalcoRef.current ?? stageRef.current!.getBoundingClientRect();
    const { x, y, z } = camRef.current;
    const porUnidade = rect.width / STAGE.width;
    return {
      x: (clientX - rect.left) / porUnidade / z + x,
      y: (clientY - rect.top) / porUnidade / z + y,
    };
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    // A partir daqui a vista é de quem está trabalhando: a janela pode mudar
    // de tamanho à vontade que ninguém reenquadra por cima.
    vistaTocadaRef.current = true;
    // Uma animação em curso é interrompida pelo toque: quem manda é o dedo.
    if (animacaoRef.current !== null) {
      cancelAnimationFrame(animacaoRef.current);
      animacaoRef.current = null;
      encerrarComCommit(true);
    }
    // A vista também para. Continuar deslizando durante o arrasto faria a peça
    // escapar do dedo, porque o chão estaria andando embaixo dela.
    if (camAnimRef.current !== null) {
      cancelAnimationFrame(camAnimRef.current);
      camAnimRef.current = null;
    }
    amostrasRef.current = { x: [], y: [] };
    amostrasDaVistaRef.current = { x: [], y: [] };
    // Encostar no palco fecha os ajustes: eles cobrem justamente o canto onde
    // a peça costuma estar.
    setAjustes(false);

    const point = stagePoint(e);
    pointersRef.current.set(e.pointerId, point);
    dedosNaTelaRef.current.set(e.pointerId, localDaTela(e.clientX, e.clientY));
    inicioRef.current = {
      ponto: { x: e.clientX, y: e.clientY },
      // Dois dedos já são intenção declarada: a pinça não espera folga.
      armado: pointersRef.current.size > 1,
    };

    const dedos = [...pointersRef.current.values()];
    const naTela = [...dedosNaTelaRef.current.values()];
    if (dedos.length === 2) {
      // Dois dedos aproximam e afastam a vista. O que está sob os dedos fica
      // parado enquanto o zoom muda — é o que faz a pinça parecer que pega o
      // desenho, e não a tela.
      dragRef.current = null;
      const meio = {
        x: (dedos[0].x + dedos[1].x) / 2,
        y: (dedos[0].y + dedos[1].y) / 2,
      };
      navRef.current = {
        modo: "lente",
        ancora: meio,
        ancoraLocal: localDoPalco(meio),
        distancia: Math.max(1, distance(naTela[0], naTela[1])),
        zoom: camRef.current.z,
      };
      // Guardado pra reconhecer o toque de dois dedos, que é desfazer.
      doisDedosRef.current = { t: e.timeStamp, moveu: false };
      ligarGestoNativo();
      return;
    }

    const alvo = camadaNoPonto(point);

    // Dois toques na peça abrem o texto dela. Escrever é o que mais se faz
    // aqui, e era o caminho mais longo da tela.
    //
    // O segundo toque precisa cair quase no mesmo lugar do primeiro: tocar pra
    // escolher e tocar de novo pra arrastar são dois toques seguidos na mesma
    // camada, e sem a distância isso abria o painel sozinho o tempo todo.
    const agora = e.timeStamp;
    const anterior = toqueRef.current;
    toqueRef.current = { id: alvo?.id ?? null, t: agora, ponto: point };
    const pertoDoAnterior =
      anterior && distance(anterior.ponto, point) < STAGE.width * 0.03;
    if (
      alvo &&
      anterior &&
      anterior.id === alvo.id &&
      pertoDoAnterior &&
      agora - anterior.t < 300
    ) {
      setSelectedId(alvo.id);
      if (!larga) setDock("texto");
      requestAnimationFrame(() => {
        const campo = document.getElementById("lettering-text");
        if (campo instanceof HTMLTextAreaElement) {
          campo.focus();
          campo.select();
        }
      });
      return;
    }

    setSelectedId(alvo?.id ?? null);

    if (!alvo) {
      // Dedo no vazio arrasta o palco. Antes o gesto morria aqui: o toque só
      // desmarcava a camada e não havia como andar pela peça.
      navRef.current = {
        modo: "mover",
        ancora: point,
        ancoraLocal: localDoPalco(point),
        distancia: 1,
        zoom: camRef.current.z,
      };
      ligarGestoNativo();
      return;
    }

    dragRef.current = {
      id: alvo.id,
      dx: point.x - alvo.x,
      dy: point.y - alvo.y,
    };

    // A moldura aparece no dedo descendo, não depois que o estado chega. É
    // pouco tempo, mas é onde a sensação de comando direto se decide — e o
    // laço de pintura já sabe tudo que precisa.
    selecaoRef.current = alvo.id;
    pintar();

    ligarGestoNativo();
  }

  /**
   * Puxar a alça: a distância até o centro vira tamanho, o ângulo vira giro.
   *
   * O gesto é acompanhado no window, não no próprio botão. Esperar o
   * "pointerup" chegar na alça deixava o giro preso quando o evento se perdia
   * — e só soltava ao tocar em outro lugar da tela.
   */
  function onAlcaDown(
    e: React.PointerEvent,
    faz: { escala?: boolean; giro?: boolean } = { escala: true, giro: true },
  ) {
    if (!selected) return;
    // Sem isto o toque na alça viraria arrastar da camada logo abaixo dela.
    e.stopPropagation();
    const centro = { x: selected.x, y: selected.y };
    const inicio = stagePoint(e);
    const base = {
      id: selected.id,
      distancia: Math.max(1, distance(centro, inicio)),
      angulo: angle(centro, inicio),
      size: selected.size,
      rotation: selected.rotation,
    };
    alcaRef.current = base;

    const mover = (ev: PointerEvent) => {
      if (!stageRef.current) return;
      const point = pontoDoPalco(ev.clientX, ev.clientY);
      const escala = distance(centro, point) / base.distancia;
      const giro = shortestTurn(base.angulo, angle(centro, point));
      // Canto muda tamanho, alça de cima gira. Separado porque cada gesto tem
      // sua intenção: ajustar o corpo da letra sem torcer a peça, e vice-versa.
      vivoRef.current = {
        id: base.id,
        ...(faz.escala
          ? { size: Math.round(clamp(base.size * escala, 8, 900)) }
          : {}),
        ...(faz.giro
          ? { rotation: Math.round(clamp(base.rotation + giro, -180, 180)) }
          : {}),
      };
      const l = camadasRef.current.find((c) => c.id === base.id);
      const ctx = stageCanvasRef.current?.getContext("2d");
      if (l && ctx) {
        medidasRef.current.set(
          base.id,
          measureLayer(ctx, { ...l, ...vivoRef.current }),
        );
      }
      agendarPintura();
    };

    const soltar = () => {
      alcaRef.current = null;
      encerrarComCommit();
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
    };

    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  /**
   * Botão de mover: a camada anda o mesmo tanto que o dedo, em vez de pular
   * pra baixo dele — o dedo está no canto do palco, longe da peça.
   */
  function onMoverDown(e: React.PointerEvent) {
    if (!selected) return;
    e.stopPropagation();
    amostrasRef.current = { x: [], y: [] };
    const inicio = stagePoint(e);
    const base = { id: selected.id, x: selected.x, y: selected.y };

    const mover = (ev: PointerEvent) => {
      if (!stageRef.current) return;
      const ponto = pontoDoPalco(ev.clientX, ev.clientY);
      const bruto = {
        x: base.x + (ponto.x - inicio.x),
        y: base.y + (ponto.y - inicio.y),
      };
      const t = ev.timeStamp;
      amostrasRef.current.x.push({ valor: bruto.x, t });
      amostrasRef.current.y.push({ valor: bruto.y, t });
      if (amostrasRef.current.x.length > 12) {
        amostrasRef.current.x.shift();
        amostrasRef.current.y.shift();
      }
      vivoRef.current = { id: base.id, ...comImã(base.id, bruto.x, bruto.y) };
      agendarPintura();
    };

    const soltar = () => {
      soltarComInercia(base.id);
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
    };

    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  function tratarMovimento(e: PointerEvent) {
    if (!pointersRef.current.has(e.pointerId)) return;

    const inicio = inicioRef.current;
    if (inicio && !inicio.armado) {
      const andou = distance(inicio.ponto, { x: e.clientX, y: e.clientY });
      if (andou < FOLGA_DO_ARRASTO) return;

      inicio.armado = true;
      if (doisDedosRef.current) doisDedosRef.current.moveu = true;
      // O gesto recomeça daqui: sem recolocar a âncora, a peça daria um pulo
      // do tamanho da folga no primeiro quadro.
      const agora = stagePoint(e);
      const drag = dragRef.current;
      const nav = navRef.current;
      if (drag) {
        const camada = camadasRef.current.find((l) => l.id === drag.id);
        if (camada) {
          drag.dx = agora.x - camada.x;
          drag.dy = agora.y - camada.y;
        }
      } else if (nav) {
        nav.ancora = agora;
      }
      amostrasRef.current = { x: [], y: [] };
    }

    pointersRef.current.set(e.pointerId, stagePoint(e));
    dedosNaTelaRef.current.set(e.pointerId, localDaTela(e.clientX, e.clientY));
    const naTela = [...dedosNaTelaRef.current.values()];

    const nav = navRef.current;
    if (nav) {
      if (nav.modo === "lente" && naTela.length >= 2) {
        const meioLocal = {
          x: (naTela[0].x + naTela[1].x) / 2,
          y: (naTela[0].y + naTela[1].y) / 2,
        };
        // Fora dos limites o dedo continua andando e a lente responde cada
        // vez menos, em vez de congelar. Ao soltar, a vista volta pro limite.
        const cru = (nav.zoom * distance(naTela[0], naTela[1])) / nav.distancia;
        const z =
          cru > ZOOM_MAX
            ? ZOOM_MAX + resistencia(cru - ZOOM_MAX, ZOOM_MAX)
            : cru < ZOOM_MIN
              ? ZOOM_MIN - resistencia(ZOOM_MIN - cru, ZOOM_MIN)
              : cru;
        // A âncora precisa continuar caindo no mesmo lugar da tela.
        camRef.current = {
          z,
          x: nav.ancora.x - meioLocal.x / z,
          y: nav.ancora.y - meioLocal.y / z,
        };
        // Uma pintura por quadro. O iPhone entrega vários toques no mesmo
        // quadro, e pintar em cada um era desenhar pro lixo.
        agendarPintura();
        return;
      }

      if (nav.modo === "mover" && naTela.length === 1) {
        const local = naTela[0];
        camRef.current = {
          ...camRef.current,
          x: nav.ancora.x - local.x / camRef.current.z,
          y: nav.ancora.y - local.y / camRef.current.z,
        };
        const t = e.timeStamp;
        amostrasDaVistaRef.current.x.push({ valor: camRef.current.x, t });
        amostrasDaVistaRef.current.y.push({ valor: camRef.current.y, t });
        if (amostrasDaVistaRef.current.x.length > 12) {
          amostrasDaVistaRef.current.x.shift();
          amostrasDaVistaRef.current.y.shift();
        }
        agendarPintura();
        return;
      }
    }

    const drag = dragRef.current;
    if (!drag) return;
    const point = stagePoint(e);
    const bruto = { x: point.x - drag.dx, y: point.y - drag.dy };
    // O relógio vem do próprio evento: é o instante em que o dedo esteve ali.
    const t = e.timeStamp;
    amostrasRef.current.x.push({ valor: bruto.x, t });
    amostrasRef.current.y.push({ valor: bruto.y, t });
    if (amostrasRef.current.x.length > 12) {
      amostrasRef.current.x.shift();
      amostrasRef.current.y.shift();
    }
    vivoRef.current = { id: drag.id, ...comImã(drag.id, bruto.x, bruto.y) };
    agendarPintura();
  }

  function tratarFim(e: PointerEvent) {
    const doisDedos = doisDedosRef.current;
    if (doisDedos && !doisDedos.moveu && e.timeStamp - doisDedos.t < 400) {
      doisDedosRef.current = null;
      pointersRef.current.clear();
      dedosNaTelaRef.current.clear();
      navRef.current = null;
      inicioRef.current = null;
      setHistory(desfazer);
      vibrar(10);
      return;
    }
    if (doisDedos) doisDedosRef.current = null;

    const arrastava = dragRef.current;
    pointersRef.current.delete(e.pointerId);
    dedosNaTelaRef.current.delete(e.pointerId);
    const dedos = [...pointersRef.current.values()];

    if (dedos.length === 0) {
      // A vista sai como a peça sai: continuando o movimento que o dedo deu.
      // Parar seco aqui e deslizar na peça eram duas físicas pro mesmo gesto.
      const forcado = clamp(camRef.current.z, ZOOM_MIN, ZOOM_MAX);
      if (navRef.current?.modo === "lente" && forcado !== camRef.current.z) {
        // Passou do limite durante o gesto: agora volta.
        animarVista({ ...camRef.current, z: forcado });
      } else if (navRef.current?.modo === "mover") {
        const vx = velocidade(amostrasDaVistaRef.current.x);
        const vy = velocidade(amostrasDaVistaRef.current.y);
        if (Math.abs(vx) > 40 || Math.abs(vy) > 40) {
          animarVista({
            ...camRef.current,
            x: camRef.current.x + projetar(vx),
            y: camRef.current.y + projetar(vy),
          });
        }
      }
      amostrasDaVistaRef.current = { x: [], y: [] };
      navRef.current = null;
      inicioRef.current = null;
    }
    else if (navRef.current?.modo === "lente" && dedos.length < 2) {
      navRef.current = null;
    }

    if (dedos.length === 0 && vivoRef.current) {
      // Arrastar termina com inércia; escalar e girar param onde pararam.
      if (arrastava) soltarComInercia(arrastava.id);
      else encerrarComCommit();
    }

    if (dedos.length === 0) {
      dragRef.current = null;
    } else if (dedos.length === 1 && selected && !dragRef.current) {
      // Sobrou um dedo depois da pinça: ele volta a arrastar, em vez de a
      // camada ficar presa até levantar tudo.
      dragRef.current = {
        id: selected.id,
        dx: dedos[0].x - selected.x,
        dy: dedos[0].y - selected.y,
      };
    }

  }

  /**
   * O PNG de verdade sai só quando pedido, num canvas separado: é 3x maior que
   * o palco e recortado, e refazer isso a cada arrastada engasga no celular.
   */
  function gerarPng() {
    const canvas = exportCanvasRef.current ?? document.createElement("canvas");
    exportCanvasRef.current = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Camada recém-criada ainda pode não ter medida: o desenho mede num
    // efeito, e o toque em Gerar PNG pode chegar antes dele.
    const cantos = layers
      .filter((l) => !l.hidden)
      .map((l) => {
        const size = sizes.get(l.id);
        return size ? layerCorners(l, size) : null;
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
    const cru = unionBounds(cantos);
    // Uma folga em volta do recorte: cortar rente ao glifo deixa o
    // antisserrilhado das bordas encostando no limite do PNG.
    const folga = Math.max(...layers.map((l) => l.size), 0) * 0.08;
    const area =
      trim && cru
        ? {
            left: cru.left - folga,
            top: cru.top - folga,
            right: cru.right + folga,
            bottom: cru.bottom + folga,
          }
        : { left: 0, top: 0, right: palco.width, bottom: palco.height };

    const width = Math.max(1, area.right - area.left);
    const height = Math.max(1, area.bottom - area.top);
    // A escala pedida ainda passa pelo teto do aparelho: no iPhone um canvas
    // grande demais volta em branco, sem erro nenhum.
    const escala = safeScale(width, height, qualidade);
    canvas.width = Math.ceil(width * escala);
    canvas.height = Math.ceil(height * escala);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(escala, escala);
    ctx.translate(-area.left, -area.top);

    layers.forEach((layer) => {
      // O que está apagado na tela não pode aparecer no arquivo.
      if (layer.hidden) return;
      ctx.save();
      ctx.translate(layer.x, layer.y);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      drawLayer(ctx, layer);
      ctx.restore();
    });

    setPng({
      url: canvas.toDataURL("image/png"),
      largura: canvas.width,
      altura: canvas.height,
    });

    // O arquivo é preparado junto, e não no toque de compartilhar: o iOS só
    // abre a folha do sistema no gesto da pessoa, e um await no meio do
    // caminho faz ele considerar que o gesto já passou.
    canvas.toBlob((blob) => {
      arquivoRef.current = blob
        ? new File([blob], "lettering.png", { type: "image/png" })
        : null;
    }, "image/png");
  }

  /**
   * Baixa um PNG por tela, numerado na ordem do carrossel. Sem recorte: num
   * carrossel todas as telas precisam sair do mesmo tamanho.
   */
  async function exportarTelas() {
    const lista = telasCompletas(history.presente);
    for (const [i, tela] of lista.entries()) {
      const f = FORMATOS[tela.formato];
      const escala = safeScale(f.width, f.height, qualidade);
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(f.width * escala);
      canvas.height = Math.ceil(f.height * escala);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(escala, escala);
      tela.layers.forEach((layer) => {
        if (layer.hidden) return;
        ctx.save();
        ctx.translate(layer.x, layer.y);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        drawLayer(ctx, layer);
        ctx.restore();
      });
      const blob = await new Promise<Blob | null>((ok) =>
        canvas.toBlob(ok, "image/png"),
      );
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lettering-${String(i + 1).padStart(2, "0")}.png`;
      link.click();
      URL.revokeObjectURL(url);
      // O navegador ignora downloads em rajada; um respiro entre eles resolve.
      await new Promise((ok) => setTimeout(ok, 250));
    }
  }

  /** Entrega o PNG pra folha de compartilhamento do sistema. */
  async function compartilhar() {
    const file = arquivoRef.current;
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (erro) {
      // Cancelar a folha não é falha; qualquer outra coisa vira recado.
      if ((erro as Error)?.name !== "AbortError") {
        setAviso({ texto: "Não deu pra abrir o compartilhamento." });
      }
    }
  }

  function adicionar(layer: Layer) {
    // `novaCamada` nasce no centro do quadrado; numa tela de outro tamanho o
    // centro é outro.
    const noCentro =
      layer.x === STAGE.width / 2 && layer.y === STAGE.height / 2
        ? { ...layer, x: palco.width / 2, y: palco.height / 2 }
        : layer;
    despacharAcao({ type: "adicionar", layer: noCentro });
    // No computador as propriedades já estão na coluna da direita.
    if (!larga) setDock("texto");
  }

  function duplicar(id: string) {
    despacharAcao({
      type: "duplicar",
      id,
      novoId: novaCamada().id,
      // Um deslocamento visível o bastante pra perceber que são duas peças.
      desloca: 32,
    });
  }

  function remover(id: string) {
    const alvo = layers.find((l) => l.id === id);
    despacharAcao({ type: "remover", id });
    // Apagar não pede confirmação: pede volta. O aviso some sozinho, e até lá
    // um toque devolve a camada inteira, com estilo e posição.
    setAviso({
      texto: `"${(alvo?.text ?? "").split("\n")[0] || "camada"}" removida`,
      comDesfazer: true,
    });
  }

  /**
   * A lista mostra a camada da frente em cima; o desenho pinta na ordem
   * inversa. A conversão fica só aqui, pra não espalhar índice invertido.
   */
  const daFrentePraTras = [...layers].reverse();

  function reordenar(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const de = daFrentePraTras.findIndex((l) => l.id === active.id);
    const para = daFrentePraTras.findIndex((l) => l.id === over.id);
    if (de < 0 || para < 0) return;
    // A lista está de trás pra frente em relação ao desenho, então os índices
    // viram antes de entrar no histórico.
    const ultimo = layers.length - 1;
    despacharAcao({ type: "reordenar", de: ultimo - de, para: ultimo - para });
  }

  function alinhar(modo: AlignMode) {
    if (!selected) return;
    const size = sizes.get(selected.id);
    if (!size) return;
    patch(alignedPosition(selected, size, modo, palco));
  }

  function distribuir(eixo: "x" | "y") {
    const novos = distributedValues(layers.map((l) => l[eixo]));
    // Todas as camadas num passo só: desfazer tem que devolver a distribuição
    // inteira, não uma camada por vez.
    layers.forEach((l, i) =>
      despacharAcao({
        type: "alterar",
        id: l.id,
        patch: { [eixo]: novos[i] },
        coalesce: "distribuir",
      }),
    );
    fecharPasso();
  }

  /**
   * Registra no navegador uma fonte que veio da biblioteca. O arquivo é
   * buscado da rota do app, que exige sessão — o bucket é privado.
   */
  const registrarFonte = useCallback(
    async (fonte: FonteDaBiblioteca) => {
      const familia = `"${fonte.family}"`;
      if (fonts.some((f) => f.family === familia)) return familia;
      try {
        const bytes = await fetch(
          `/api/lettering/fontes/${encodeURIComponent(fonte.family)}`,
        ).then((r) => r.arrayBuffer());
        const face = new FontFace(fonte.family, bytes);
        await face.load();
        document.fonts.add(face);
        esqueceMedidas();
        setFonts((atual) => [
          ...atual,
          {
            family: familia,
            label: fonte.label,
            category: fonte.category,
            weight: fonte.weight,
          },
        ]);
        return familia;
      } catch {
        setAviso({ texto: `Não deu pra carregar a fonte ${fonte.label}.` });
        return null;
      }
    },
    [fonts],
  );

  /**
   * Aplica uma opção do seletor. Fonte da biblioteca só existe no navegador
   * depois de registrada, então o arquivo é buscado aqui, sob demanda.
   */
  const aplicarFonte = useCallback(
    async (opcao: OpcaoFonte) => {
      if (opcao.salva && !fonts.some((f) => f.family === opcao.family)) {
        const familia = await registrarFonte(opcao.salva);
        if (familia) patch({ family: familia });
        return;
      }
      patch({ family: opcao.family });
    },
    [fonts, patch, registrarFonte],
  );

  async function salvarNaBiblioteca() {
    const nome = nomeDoLayout.trim();
    if (!nome || ocupado) return;
    setOcupado(true);
    try {
      // O que vai pro banco é o mesmo formato do rascunho, com carimbo de
      // versão: sem ele a validação recusa o layout na volta.
      const lista = await guardarLayoutAction(
        nome,
        paraGuardar(history.presente),
      );
      setLayouts(lista);
      setNomeDoLayout("");
      // O que acabou de ir pro banco passa a ser o ponto de comparação: o
      // sinal de não salvo tem que apagar no mesmo instante.
      const salvo = lista.find((l) => l.name === nome);
      if (salvo) {
        setDestaque(salvo.id);
        setAberto({
          id: salvo.id,
          nome,
          assinatura: JSON.stringify(history.presente.layers),
        });
      }
      setAviso({ texto: `"${nome}" salvo na biblioteca` });
    } catch {
      setAviso({ texto: "Não deu pra salvar na biblioteca." });
    } finally {
      setOcupado(false);
    }
  }

  /**
   * Abrir um layout salvo troca tudo que está na tela — e por isso entra no
   * histórico: um toque errado aqui tem que ter volta.
   */
  async function abrirLayout(layout: LayoutSalvo) {
    const estado = validarLayout(layout.data);
    if (!estado) {
      setAviso({ texto: "Esse layout foi salvo num formato antigo." });
      return;
    }

    // As fontes do layout são registradas antes do desenho, senão a peça
    // aparece por um instante com a fonte de reserva.
    await Promise.all(
      fontesSalvas
        .filter((f) => estado.layers.some((l) => l.family === `"${f.family}"`))
        .map(registrarFonte),
    );

    despacharAcao({ type: "trocarTudo", state: estado });
    fecharPasso();
    setAberto({
      id: layout.id,
      nome: layout.name,
      assinatura: JSON.stringify(estado.layers),
    });
    // A folha desce e a peça chega na mesma janela de tempo, não em
    // sequência: são duas caras do mesmo ato.
    setChegando(true);
    fecharDock();
  }

  async function apagarLayout(id: string, nome: string) {
    if (ocupado) return;
    setOcupado(true);
    try {
      setLayouts(await excluirLayoutAction(id));
      // Apagar o que está aberto deixa a peça na tela, mas ela não é mais
      // aquele layout: sem soltar o nome, a barra apontaria pra um registro
      // que não existe.
      setAberto((atual) => (atual?.id === id ? null : atual));
      setAviso({ texto: `"${nome}" saiu da biblioteca` });
    } catch {
      setAviso({ texto: "Não deu pra excluir." });
    } finally {
      // A marca de saída sai junto: se a exclusão falhou, o item volta
      // inteiro em vez de ficar encolhido pra sempre.
      setSaindoDaLista((atual) => atual.filter((x) => x !== id));
      setOcupado(false);
    }
  }

  async function loadFont(file: File) {
    setFontError(null);
    const label = file.name.replace(/\.[^.]+$/, "");
    const custom = `lettering-${label.replace(/[^a-zA-Z0-9]/g, "-")}-${Date.now()}`;
    try {
      const face = new FontFace(custom, await file.arrayBuffer());
      await face.load();
      document.fonts.add(face);
      // O mesmo texto passa a ter outra forma: o que foi medido antes vira
      // mentira.
      esqueceMedidas();
      setFonts((current) => [
        ...current,
        { family: `"${custom}"`, label, category: "", weight: "" },
      ]);
      patch({ family: `"${custom}"` });
    } catch {
      setFontError(
        `Não deu pra ler "${file.name}". O navegador aceita .ttf, .otf, .ttc, .woff e .woff2 — atalho do Finder e arquivo protegido não funcionam.`,
      );
    }
  }

  // A fonte do cliente vive só na memória do navegador: ao voltar de um
  // rascunho ela não existe mais, e a peça desenha com a fonte de reserva.
  /**
   * A peça na tela saiu do que está guardado? Só as camadas contam — a
   * escolha muda a cada toque e não é alteração de conteúdo.
   */
  const alterado =
    aberto !== null && JSON.stringify(layers) !== aberto.assinatura;

  const catalogo = catalogoDeFontes(fonts, fontesSalvas);
  const grupoAtual =
    catalogo.find((g) =>
      g.opcoes.some((o) => o.family === selected?.family),
    ) ?? null;
  const pesoAtual =
    grupoAtual?.opcoes.find((o) => o.family === selected?.family)?.weight ?? "";

    const faltando = fontesFaltando(
    layers,
    fonts.map((f) => f.family),
  );


  /** Lista de camadas: vai no painel da dock no celular e na lateral no computador. */
  const listaDeCamadas = (
              <DndContext
                // Id fixo: sem ele o dnd-kit numera os textos de
                // acessibilidade em ordem de montagem, e servidor e cliente
                // chegam a números diferentes.
                id="lettering-camadas"
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={reordenar}
              >
                <SortableContext
                  items={daFrentePraTras.map((l) => l.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="space-y-1">
                    {daFrentePraTras.map((layer) => (
                      <LinhaDeCamada
                        key={layer.id}
                        layer={layer}
                        selecionada={layer.id === selectedId}
                        onSelecionar={() => setSelectedId(layer.id)}
                        onAlternarVisivel={() =>
                          despacharAcao({
                            type: "alterar",
                            id: layer.id,
                            patch: { hidden: !layer.hidden },
                          })
                        }
                        onDuplicar={() => duplicar(layer.id)}
                        onRemover={() => remover(layer.id)}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
  );

  /** Alinhar e distribuir: mesmo esquema da lista de camadas. */
  const controlesDeAlinhar = (
    <>
              <div className="space-y-1.5">
                <p className={LABEL}>Alinhar no palco</p>
                <div className="grid grid-cols-6 gap-1">
                  {(
                    [
                      ["esquerda", AlignStartVertical, "Alinhar à esquerda"],
                      [
                        "centro",
                        AlignCenterVertical,
                        "Centralizar na horizontal",
                      ],
                      ["direita", AlignEndVertical, "Alinhar à direita"],
                      ["topo", AlignStartHorizontal, "Alinhar ao topo"],
                      [
                        "meio",
                        AlignCenterHorizontal,
                        "Centralizar na vertical",
                      ],
                      ["base", AlignEndHorizontal, "Alinhar à base"],
                    ] as const
                  ).map(([modo, Icone, rotulo]) => (
                    <button
                      key={modo}
                      type="button"
                      aria-label={rotulo}
                      title={rotulo}
                      disabled={!selected}
                      onClick={() => alinhar(modo)}
                      className="grid h-11 place-items-center rounded-md border border-neutral-200 text-neutral-700 disabled:opacity-40"
                    >
                      <Icone aria-hidden="true" className="size-4" />
                    </button>
                  ))}
                </div>
                <p className="text-xs leading-relaxed tracking-[0.01em] text-neutral-500">
                  Vale pra camada escolhida, contando a caixa já girada.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className={LABEL}>Distribuir</p>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    disabled={layers.length < 3}
                    onClick={() => distribuir("x")}
                    className="h-11 rounded-md border border-neutral-200 text-sm text-neutral-700 disabled:opacity-40"
                  >
                    <AlignHorizontalSpaceAround
                      aria-hidden="true"
                      className="mr-1 inline size-4"
                    />
                    Na horizontal
                  </button>
                  <button
                    type="button"
                    disabled={layers.length < 3}
                    onClick={() => distribuir("y")}
                    className="h-11 rounded-md border border-neutral-200 text-sm text-neutral-700 disabled:opacity-40"
                  >
                    <AlignVerticalSpaceAround
                      aria-hidden="true"
                      className="mr-1 inline size-4"
                    />
                    Na vertical
                  </button>
                </div>
                <p className="text-xs leading-relaxed tracking-[0.01em] text-neutral-500">
                  Espaça todas as camadas por igual, mantendo as das pontas no
                  lugar. Precisa de três ou mais.
                </p>
              </div>
    </>
  );

  /*
   * Campos da camada escolhida. Funções em vez de JSX pronto porque dependem
   * de haver camada; servem ao painel da dock no celular e às seções da
   * coluna da direita no computador.
   */
  function camposTexto() {
    if (!selected) return null;
    return (
      <>
                      <div className="space-y-1.5">
                        <label className={LABEL} htmlFor="lettering-text">
                          {selected.kind === "emoji" ? "Emoji" : "Texto"}
                        </label>
                        <textarea
                          id="lettering-text"
                          value={selected.text}
                          onChange={(e) => patch({ text: e.target.value })}
                          rows={selected.kind === "emoji" ? 1 : 3}
                          className={INPUT}
                        />
                        {selected.kind === "emoji" ? (
                          <div className="flex flex-wrap gap-1">
                            {EMOJI_RAPIDOS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => patch({ text: emoji })}
                                className="rounded border border-neutral-200 px-3 py-2 text-lg hover:bg-neutral-50"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {selected.kind === "text" ? (
                        <div className="space-y-1.5">
                          <label className={LABEL} htmlFor="lettering-font">
                            Fonte
                          </label>
                          <select
                            id="lettering-font"
                            value={grupoAtual?.label ?? ""}
                            onChange={(e) => {
                              const grupo = catalogo.find(
                                (g) => g.label === e.target.value,
                              );
                              if (!grupo) return;
                              // Mantém o peso atual quando a fonte nova tem
                              // esse peso: trocar de família não é trocar de
                              // peso.
                              const opcao =
                                grupo.opcoes.find(
                                  (o) => o.weight === pesoAtual,
                                ) ??
                                grupo.opcoes.find(
                                  (o) => o.weight === "Regular",
                                ) ??
                                grupo.opcoes[0];
                              void aplicarFonte(opcao);
                            }}
                            className={INPUT}
                          >
                            {!grupoAtual ? <option value="">—</option> : null}
                            {agrupadoPorCategoria(catalogo).map(
                              ([categoria, grupos]) => (
                                <optgroup
                                  key={categoria}
                                  label={categoria || "sem categoria"}
                                >
                                  {grupos.map((grupo) => (
                                    <option
                                      key={grupo.label}
                                      value={grupo.label}
                                    >
                                      {grupo.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ),
                            )}
                          </select>
                          {grupoAtual && grupoAtual.opcoes.length > 1 ? (
                            <>
                              <label
                                className={LABEL}
                                htmlFor="lettering-font-weight"
                              >
                                Peso
                              </label>
                              <select
                                id="lettering-font-weight"
                                value={pesoAtual}
                                onChange={(e) => {
                                  const opcao = grupoAtual.opcoes.find(
                                    (o) => o.weight === e.target.value,
                                  );
                                  if (opcao) void aplicarFonte(opcao);
                                }}
                                className={INPUT}
                              >
                                {grupoAtual.opcoes.map((o) => (
                                  <option key={o.family} value={o.weight}>
                                    {o.weight || "Regular"}
                                  </option>
                                ))}
                              </select>
                            </>
                          ) : null}
                          <label className="inline-flex cursor-pointer items-center gap-2 py-2 text-sm text-neutral-600">
                            <Upload aria-hidden="true" className="size-4" />
                            Carregar fonte do cliente
                            <input
                              type="file"
                              accept="font/*,.ttf,.otf,.ttc,.woff,.woff2,.TTF,.OTF"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void loadFont(file);
                                e.target.value = "";
                              }}
                            />
                          </label>
                          {fontError ? (
                            <p role="alert" className="text-sm text-red-600">
                              {fontError}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
      </>
    );
  }

  function camposEstilo() {
    if (!selected) return null;
    return (
                    <div className="grid grid-cols-2 gap-3">
                      <CampoNumero
                        id="lettering-size"
                        rotulo="Tamanho"
                        valor={selected.size}
                        min={8}
                        max={900}
                        onChange={(size) => patch({ size }, "campo:size")}
                        onFim={fecharPasso}
                      />
                      <CampoNumero
                        id="lettering-rotation"
                        rotulo="Girar"
                        valor={selected.rotation}
                        min={-180}
                        max={180}
                        onChange={(rotation) =>
                          patch({ rotation }, "campo:rotation")
                        }
                        onFim={fecharPasso}
                      />
                      <div className="space-y-1.5">
                        <label className={LABEL} htmlFor="lettering-color">
                          Cor
                        </label>
                        <input
                          id="lettering-color"
                          type="color"
                          value={selected.color}
                          onChange={(e) => patch({ color: e.target.value })}
                          className="h-11 w-full rounded-md border border-neutral-200 bg-white p-1"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className={LABEL} htmlFor="lettering-align">
                          Alinhamento
                        </label>
                        <select
                          id="lettering-align"
                          value={selected.align}
                          onChange={(e) =>
                            patch({ align: e.target.value as Layer["align"] })
                          }
                          className={INPUT}
                        >
                          <option value="left">Esquerda</option>
                          <option value="center">Centro</option>
                          <option value="right">Direita</option>
                        </select>
                      </div>
                      <CampoNumero
                        id="lettering-line-height"
                        rotulo="Entrelinha"
                        valor={selected.lineHeight}
                        min={0.5}
                        max={3}
                        passo={0.05}
                        onChange={(lineHeight) =>
                          patch({ lineHeight }, "campo:lineHeight")
                        }
                        onFim={fecharPasso}
                      />
                      <CampoNumero
                        id="lettering-tracking"
                        rotulo="Espaçamento"
                        valor={selected.tracking}
                        onChange={(tracking) =>
                          patch({ tracking }, "campo:tracking")
                        }
                        onFim={fecharPasso}
                      />
                    </div>
    );
  }

  function camposEfeitos() {
    if (!selected) return null;
    return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <CampoNumero
                          id="lettering-stroke"
                          rotulo="Contorno"
                          valor={selected.stroke}
                          min={0}
                          max={60}
                          onChange={(stroke) =>
                            patch({ stroke }, "campo:stroke")
                          }
                          onFim={fecharPasso}
                        />
                        <div className="space-y-1.5">
                          <label
                            className={LABEL}
                            htmlFor="lettering-stroke-color"
                          >
                            Cor do contorno
                          </label>
                          <input
                            id="lettering-stroke-color"
                            type="color"
                            value={selected.strokeColor}
                            onChange={(e) =>
                              patch({ strokeColor: e.target.value })
                            }
                            disabled={selected.stroke === 0}
                            className="h-11 w-full rounded-md border border-neutral-200 bg-white p-1 disabled:opacity-50"
                          />
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 py-1 text-sm font-medium text-neutral-700">
                        <input
                          type="checkbox"
                          checked={selected.shadow}
                          onChange={(e) => patch({ shadow: e.target.checked })}
                          className="size-5 accent-neutral-900"
                        />
                        Sombra projetada
                      </label>
                      {selected.shadow ? (
                        <div className="grid grid-cols-2 gap-3">
                          <CampoNumero
                            id="lettering-shadow-blur"
                            rotulo="Desfoque"
                            valor={selected.shadowBlur}
                            min={0}
                            onChange={(shadowBlur) =>
                              patch({ shadowBlur }, "campo:shadowBlur")
                            }
                            onFim={fecharPasso}
                          />
                          <div className="space-y-1.5">
                            <label
                              className={LABEL}
                              htmlFor="lettering-shadow-color"
                            >
                              Cor da sombra
                            </label>
                            <input
                              id="lettering-shadow-color"
                              type="color"
                              value={selected.shadowColor}
                              onChange={(e) =>
                                patch({ shadowColor: e.target.value })
                              }
                              className="h-11 w-full rounded-md border border-neutral-200 bg-white p-1"
                            />
                          </div>
                          <CampoNumero
                            id="lettering-shadow-x"
                            rotulo="Deslocar X"
                            valor={selected.shadowX}
                            onChange={(shadowX) =>
                              patch({ shadowX }, "campo:shadowX")
                            }
                            onFim={fecharPasso}
                          />
                          <CampoNumero
                            id="lettering-shadow-y"
                            rotulo="Deslocar Y"
                            valor={selected.shadowY}
                            onChange={(shadowY) =>
                              patch({ shadowY }, "campo:shadowY")
                            }
                            onFim={fecharPasso}
                          />
                        </div>
                      ) : null}

                      <label className="flex cursor-pointer items-center gap-2 py-1 text-sm font-medium text-neutral-700">
                        <input
                          type="checkbox"
                          checked={selected.box}
                          onChange={(e) => patch({ box: e.target.checked })}
                          className="size-5 accent-neutral-900"
                        />
                        Fundo atrás do texto
                      </label>
                      {selected.box ? (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label
                              className={LABEL}
                              htmlFor="lettering-box-color"
                            >
                              Cor do fundo
                            </label>
                            <input
                              id="lettering-box-color"
                              type="color"
                              value={selected.boxColor}
                              onChange={(e) =>
                                patch({ boxColor: e.target.value })
                              }
                              className="h-11 w-full rounded-md border border-neutral-200 bg-white p-1"
                            />
                          </div>
                          <CampoNumero
                            id="lettering-box-radius"
                            rotulo="Cantos"
                            valor={selected.boxRadius}
                            min={0}
                            onChange={(boxRadius) =>
                              patch({ boxRadius }, "campo:boxRadius")
                            }
                            onFim={fecharPasso}
                          />
                          <div className="col-span-2">
                            <CampoNumero
                              id="lettering-box-padding"
                              rotulo="Respiro"
                              valor={selected.boxPadding}
                              onChange={(boxPadding) =>
                                patch({ boxPadding }, "campo:boxPadding")
                              }
                              onFim={fecharPasso}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
    );
  }

  /**
   * Alinhar e distribuir no computador: uma fileira de ícones, como no Figma.
   * A explicação de cada um vai no tooltip em vez de texto fixo na coluna.
   */
  const barraDeAlinhar = (
    <div className="flex items-center justify-between gap-0.5">
      {(
        [
          ["esquerda", AlignStartVertical, "Alinhar à esquerda (conta a caixa já girada)"],
          ["centro", AlignCenterVertical, "Centralizar na horizontal"],
          ["direita", AlignEndVertical, "Alinhar à direita"],
          ["topo", AlignStartHorizontal, "Alinhar ao topo"],
          ["meio", AlignCenterHorizontal, "Centralizar na vertical"],
          ["base", AlignEndHorizontal, "Alinhar à base"],
        ] as const
      ).map(([modo, Icone, rotulo]) => (
        <button
          key={modo}
          type="button"
          aria-label={rotulo}
          title={rotulo}
          disabled={!selected}
          onClick={() => alinhar(modo)}
          className="grid size-8 place-items-center rounded-md text-neutral-700 hover:bg-neutral-100 disabled:opacity-30"
        >
          <Icone aria-hidden="true" className="size-4" />
        </button>
      ))}
      <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-neutral-200" />
      {(
        [
          ["x", AlignHorizontalSpaceAround, "Distribuir na horizontal: espaça todas por igual, mantendo as das pontas (precisa de três ou mais)"],
          ["y", AlignVerticalSpaceAround, "Distribuir na vertical: espaça todas por igual, mantendo as das pontas (precisa de três ou mais)"],
        ] as const
      ).map(([eixo, Icone, rotulo]) => (
        <button
          key={eixo}
          type="button"
          aria-label={rotulo}
          title={rotulo}
          disabled={layers.length < 3}
          onClick={() => distribuir(eixo)}
          className="grid size-8 place-items-center rounded-md text-neutral-700 hover:bg-neutral-100 disabled:opacity-30"
        >
          <Icone aria-hidden="true" className="size-4" />
        </button>
      ))}
    </div>
  );

  return (
    <div
      className="mx-auto flex w-full max-w-md flex-col gap-3 pb-44 lg:fixed lg:inset-0 lg:z-[60] lg:grid lg:max-w-none lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-3 lg:bg-neutral-100 lg:p-3"
      style={
        larga
          ? {
              gridTemplateColumns: `${paineis.esq ? (selected ? "17rem" : "3.25rem") : "0"} minmax(0,1fr) ${paineis.dir ? "16rem" : "0"}`,
            }
          : undefined
      }
    >
      {/* No computador o estúdio sai da moldura do admin e toma a tela, como
          Notas: barra fina no topo com a volta pro painel. */}
      {larga ? (
        <header className="col-span-3 flex items-center gap-3 px-1">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-neutral-600 hover:bg-white hover:text-neutral-900"
          >
            <ChevronDown aria-hidden="true" className="size-4 rotate-90" />
            Painel
          </Link>
          <h1 className="text-sm font-semibold text-neutral-900">Lettering</h1>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              title="Painel de propriedades (Cmd+\)"
              aria-label="Painel de propriedades"
              aria-pressed={paineis.esq}
              onClick={() => setPaineis((p) => ({ ...p, esq: !p.esq }))}
              className="grid size-8 place-items-center rounded-md text-neutral-600 hover:bg-white hover:text-neutral-900 disabled:opacity-30"
            >
              <PanelLeft aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              title="Painel de camadas (Cmd+\)"
              aria-label="Painel de camadas"
              aria-pressed={paineis.dir}
              onClick={() => setPaineis((p) => ({ ...p, dir: !p.dir }))}
              className="grid size-8 place-items-center rounded-md text-neutral-600 hover:bg-white hover:text-neutral-900 disabled:opacity-30"
            >
              <PanelRight aria-hidden="true" className="size-4" />
            </button>
            <span className="mx-1 h-5 w-px bg-neutral-300" />
            <button
              type="button"
              title="Desfazer (Cmd+Z)"
              aria-label="Desfazer"
              disabled={!podeDesfazer(history)}
              onClick={() => setHistory(desfazer)}
              className="grid size-8 place-items-center rounded-md text-neutral-600 hover:bg-white hover:text-neutral-900 disabled:opacity-30"
            >
              <Undo2 aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              title="Refazer (Cmd+Shift+Z)"
              aria-label="Refazer"
              disabled={!podeRefazer(history)}
              onClick={() => setHistory(refazer)}
              className="grid size-8 place-items-center rounded-md text-neutral-600 hover:bg-white hover:text-neutral-900 disabled:opacity-30"
            >
              <Redo2 aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              title="Centralizar a vista"
              aria-label="Centralizar a vista"
              onClick={centralizar}
              className="grid size-8 place-items-center rounded-md text-neutral-600 hover:bg-white hover:text-neutral-900 disabled:opacity-30"
            >
              <Crosshair aria-hidden="true" className="size-4" />
            </button>
            <Button
              size="sm"
              className="ml-2"
              aria-pressed={dock === "exportar"}
              onClick={() => {
                setAjustes(false);
                setOrigemDoPainel(null);
                if (dock === "exportar") fecharDock();
                else {
                  setFechando(null);
                  setDock("exportar");
                }
              }}
            >
              <Download aria-hidden="true" data-icon="inline-start" />
              Exportar
            </Button>
          </div>
        </header>
      ) : null}
      {/* O palco é a peça: no celular ele fica no topo e gruda, pra editar
          vendo o resultado sem precisar rolar a página. */}
      <div className="relative sticky top-0 z-10 -mx-4 bg-neutral-50 px-4 py-2 lg:col-start-2 lg:row-start-2 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:mx-0 lg:bg-transparent lg:p-0">
        <div
          ref={stageRef}
          onPointerDown={onPointerDown}
          className="relative h-[66svh] w-full touch-none select-none lg:h-auto lg:min-h-0 lg:flex-1"
        >
          {/* O recorte fica só em volta do desenho. Estava no palco inteiro, e
              levava junto as alças da camada encostada na borda — some a alça,
              some o único jeito de girar aquela peça. */}
          <div
            style={{ background: FUNDOS[fundo] }}
            onAnimationEnd={() => setChegando(false)}
            className={`absolute inset-0 overflow-hidden rounded-lg border border-neutral-200 ${
              chegando ? "lettering-chegou" : ""
            }`}
          >
            <canvas
              ref={stageCanvasRef}
              width={STAGE.width}
              height={STAGE.height}
              className="size-full"
            />
          </div>

          {/* A alça mora num canto do palco, não em cima da camada. No canto
              da moldura ela cobria justamente a área que se quer arrastar — e
              sumia da tela quando a camada passava da borda. */}
          {/* Moldura da camada escolhida. Fica sempre montada e é o laço de
              pintura que a posiciona e a esconde — remontar isso a cada quadro
              custaria um render por movimento do dedo. */}
          <div
            ref={molduraRef}
            hidden
            // Ancorada no canto: quem posiciona é a transformação, e o
            // navegador sabe compor isso sem refazer a página.
            style={{ left: 0, top: 0, willChange: "transform" }}
            className="pointer-events-none absolute border-2 border-dashed border-neutral-900/70"
          >
            {/* Cantos mudam o tamanho. A área de toque é maior que o desenho:
                44px é o mínimo que o dedo acerta sem mira. */}
            {/* Centradas no canto, metade pra dentro. Inteiras pra fora, a peça
                encostada na borda direita jogava a alça pra fora da tela —
                visível, mas impossível de tocar. */}
            {(
              [
                ["top-0 left-0", "-50%", "-50%", "0", "0", "Aumentar pelo canto superior esquerdo"],
                ["top-0 right-0", "50%", "-50%", "100%", "0", "Aumentar pelo canto superior direito"],
                ["bottom-0 left-0", "-50%", "50%", "0", "100%", "Aumentar pelo canto inferior esquerdo"],
                ["bottom-0 right-0", "50%", "50%", "100%", "100%", "Aumentar pelo canto inferior direito"],
              ] as const
            ).map(([posicao, dx, dy, ox, oy, rotulo]) => (
              <button
                key={posicao}
                type="button"
                aria-label={rotulo}
                onPointerDown={(e) => onAlcaDown(e, { escala: true })}
                style={
                  {
                    "--alca-x": dx,
                    "--alca-y": dy,
                    "--alca-ox": ox,
                    "--alca-oy": oy,
                  } as CSSProperties
                }
                className={`alca-fixa pointer-events-auto absolute ${posicao} grid size-10 touch-none place-items-center`}
              >
                <span className="block size-3.5 rounded-full border-2 border-neutral-900 bg-white shadow-sm" />
              </button>
            ))}

            {/* A de girar fica afastada do corpo, acima: perto dos cantos ela
                seria pega por engano. */}
            <button
              type="button"
              aria-label="Girar a camada"
              onPointerDown={(e) => onAlcaDown(e, { giro: true })}
              style={
                {
                  "--alca-x": "-50%",
                  "--alca-y": "calc(-100% - 0.75rem)",
                  "--alca-ox": "0",
                  "--alca-oy": "0",
                } as CSSProperties
              }
              className="alca-fixa pointer-events-auto absolute top-0 left-1/2 grid size-11 touch-none place-items-center rounded-full border border-neutral-200 bg-white text-neutral-700 shadow-md"
            >
              <RotateCw aria-hidden="true" className="size-4" />
            </button>
          </div>

          {selected ? (
            <button
              type="button"
              aria-label="Mover a camada"
              onPointerDown={onMoverDown}
              className="absolute bottom-3 left-3 grid size-12 touch-none place-items-center rounded-full border border-neutral-200 bg-white/95 text-neutral-700 shadow-md transition-transform duration-100 active:scale-95 active:bg-neutral-100"
            >
              <Move aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>

          {/* Que peça é esta. Sem isso a tela não respondia onde a pessoa está:
            abrir um layout, mexer e voltar depois era indistinguível de
            começar do zero. O ponto acende quando o que está na frente já não
            é o que está guardado. */}
        <div className="pointer-events-none absolute top-5 left-7 z-20 flex max-w-[55%] items-center gap-1.5 rounded-full border border-neutral-200 bg-white/95 px-3 py-1.5 shadow-md">
          {alterado ? (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-amber-500"
            />
          ) : null}
          <span className="truncate text-xs font-medium tracking-[0.01em] text-neutral-700">
            {aberto ? aberto.nome : "Rascunho"}
          </span>
          {alterado ? <span className="sr-only">com alterações não salvas</span> : null}
        </div>

        {/* Ajustes do palco num botão só: desfazer, refazer e sobre o que a
            peça está sendo vista. São controles da vista, não da peça — por
            isso ficam aqui e não na barra de ferramentas. */}
        <div className="absolute top-5 right-7 z-20">
          <button
            type="button"
            aria-label="Ajustes do palco"
            aria-expanded={ajustes}
            onClick={() => {
              if (dock) fecharDock();
              setAjustes((aberto) => !aberto);
            }}
            className={`grid size-10 place-items-center rounded-full border shadow-md transition-transform duration-100 active:scale-95 ${
              ajustes
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-200 bg-white/95 text-neutral-700"
            }`}
          >
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </button>

          {ajustes ? (
            <div className="absolute top-12 right-0 w-52 space-y-3 rounded-lg border border-neutral-200 bg-white p-3 shadow-lg">
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label="Desfazer"
                  disabled={!podeDesfazer(history)}
                  onClick={() => setHistory(desfazer)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-neutral-200 py-2 text-sm text-neutral-700 transition-transform duration-100 active:scale-95 disabled:opacity-40"
                >
                  <Undo2 aria-hidden="true" className="size-4" />
                  Desfazer
                </button>
                <button
                  type="button"
                  aria-label="Refazer"
                  disabled={!podeRefazer(history)}
                  onClick={() => setHistory(refazer)}
                  className="grid w-11 place-items-center rounded-md border border-neutral-200 text-neutral-700 transition-transform duration-100 active:scale-95 disabled:opacity-40"
                >
                  <Redo2 aria-hidden="true" className="size-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  centralizar();
                  setAjustes(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-neutral-200 py-2 text-sm text-neutral-700 transition-transform duration-100 active:scale-95"
              >
                <Crosshair aria-hidden="true" className="size-4" />
                Centralizar
              </button>

              <div className="space-y-1">
                {(
                  [
                    ["Grade", grade, setGrade],
                    ["Encaixe", encaixe, setEncaixe],
                  ] as const
                ).map(([rotulo, ligado, alternar]) => (
                  <button
                    key={rotulo}
                    type="button"
                    role="switch"
                    aria-checked={ligado}
                    onClick={() => alternar((v) => !v)}
                    className="flex w-full items-center justify-between rounded-md border border-neutral-200 px-3 py-2 text-sm text-neutral-700 transition-transform duration-100 active:scale-95"
                  >
                    {rotulo}
                    <span
                      aria-hidden="true"
                      className={`h-5 w-9 rounded-full p-0.5 transition-colors ${
                        ligado ? "bg-neutral-900" : "bg-neutral-300"
                      }`}
                    >
                      <span
                        className={`block size-4 rounded-full bg-white transition-transform ${
                          ligado ? "translate-x-4" : ""
                        }`}
                      />
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs leading-relaxed tracking-[0.01em] text-neutral-500">Ver a peça sobre</p>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ["xadrez", "Transparente"],
                      ["claro", "Claro"],
                      ["escuro", "Escuro"],
                      ["foto", "Foto"],
                    ] as const
                  ).map(([id, rotulo]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFundo(id)}
                      aria-pressed={fundo === id}
                      className={`rounded-md border px-2 py-2 text-xs transition-transform duration-100 active:scale-95 ${
                        fundo === id
                          ? "border-neutral-900 bg-neutral-900 text-white"
                          : "border-neutral-200 bg-white text-neutral-600"
                      }`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Telas do carrossel: cada uma com seu tamanho. */}
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto rounded-md border border-neutral-200 bg-white p-1.5 shadow-sm">
          {telas.map((tela, i) => {
            const f = FORMATOS[tela.formato];
            const ativa = i === atual;
            return (
              <button
                key={tela.id}
                type="button"
                onClick={() => despacharAcao({ type: "irParaTela", indice: i })}
                aria-pressed={ativa}
                title={`Tela ${i + 1} · ${f.rotulo}`}
                className={`flex h-9 flex-none items-center gap-1.5 rounded-md px-2 text-xs tabular-nums ${
                  ativa
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:bg-neutral-100"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="block rounded-[2px] border border-current"
                  style={{
                    width: (14 * f.width) / Math.max(f.width, f.height),
                    height: (14 * f.height) / Math.max(f.width, f.height),
                  }}
                />
                {i + 1}
              </button>
            );
          })}
          <button
            type="button"
            title="Nova tela"
            aria-label="Nova tela"
            onClick={() =>
              despacharAcao({
                type: "novaTela",
                id: `tela-${Date.now().toString(36)}`,
                duplicar: false,
              })
            }
            className="flex size-9 flex-none items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100"
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
          <span className="mx-1 h-5 w-px flex-none bg-neutral-200" />
          <select
            aria-label="Tamanho da tela"
            value={formato}
            onChange={(e) =>
              despacharAcao({
                type: "formatoDaTela",
                formato: e.target.value as Formato,
              })
            }
            className="h-9 flex-none rounded-md border border-neutral-200 bg-white px-2 text-xs"
          >
            {(Object.keys(FORMATOS) as Formato[]).map((k) => (
              <option key={k} value={k}>
                {FORMATOS[k].rotulo}
              </option>
            ))}
          </select>
          {[
            {
              rotulo: "Mover pra esquerda",
              icone: <ChevronLeft aria-hidden="true" className="size-4" />,
              off: atual === 0,
              acao: () =>
                despacharAcao({ type: "moverTela", de: atual, para: atual - 1 }),
            },
            {
              rotulo: "Mover pra direita",
              icone: <ChevronRight aria-hidden="true" className="size-4" />,
              off: atual === telas.length - 1,
              acao: () =>
                despacharAcao({ type: "moverTela", de: atual, para: atual + 1 }),
            },
            {
              rotulo: "Duplicar tela",
              icone: <Copy aria-hidden="true" className="size-4" />,
              off: false,
              acao: () =>
                despacharAcao({
                  type: "novaTela",
                  id: `tela-${Date.now().toString(36)}`,
                  duplicar: true,
                }),
            },
            {
              rotulo: "Excluir tela",
              icone: <Trash2 aria-hidden="true" className="size-4" />,
              off: telas.length === 1,
              acao: () => despacharAcao({ type: "removerTela", indice: atual }),
            },
          ].map(({ rotulo, icone, off, acao }) => (
            <button
              key={rotulo}
              type="button"
              title={rotulo}
              aria-label={rotulo}
              disabled={off}
              onClick={acao}
              className="flex size-9 flex-none items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30"
            >
              {icone}
            </button>
          ))}
        </div>

        {aviso ? (
          <div
            role="status"
            className="mt-2 flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-700 shadow-sm"
          >
            <span className="flex-1 truncate">{aviso.texto}</span>
            {aviso.comDesfazer ? (
              <button
                type="button"
                onClick={() => {
                  setHistory(desfazer);
                  setAviso(null);
                }}
                className="rounded-md bg-(--tatu-ink) px-3 py-1.5 text-sm font-medium text-white"
              >
                Desfazer
              </button>
            ) : null}
          </div>
        ) : null}

        {faltando.length > 0 ? (
          <p
            role="alert"
            className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            O rascunho usa uma fonte que veio de arquivo e não fica salva.
            Carregue a fonte de novo pra peça voltar ao normal.
          </p>
        ) : null}


      </div>

      {/* No computador sobra largura: alinhar e camadas ficam sempre à vista
          numa coluna própria, sem abrir e fechar painel. */}
      {larga && paineis.esq ? (
        <aside
          aria-label="Propriedades"
          className="col-start-1 row-start-2 flex h-full min-h-0 flex-col overflow-hidden rounded-[14px] border border-neutral-200 bg-white"
        >
          <div className="min-h-0 flex-1 overflow-auto">
            {selected ? (
              <>
                <Secao titulo="Posição" id="lettering-secao-posicao">
                  <div className="grid grid-cols-2 gap-3">
                    <CampoNumero
                      id="lettering-x"
                      rotulo="X"
                      valor={Math.round(selected.x)}
                      onChange={(x) => patch({ x }, "campo:x")}
                      onFim={fecharPasso}
                    />
                    <CampoNumero
                      id="lettering-y"
                      rotulo="Y"
                      valor={Math.round(selected.y)}
                      onChange={(y) => patch({ y }, "campo:y")}
                      onFim={fecharPasso}
                    />
                  </div>
                </Secao>
                <Secao
                  titulo={selected.kind === "emoji" ? "Emoji" : "Texto"}
                  id="lettering-secao-texto"
                >
                  <div className="space-y-3">{camposTexto()}</div>
                </Secao>
                <Secao titulo="Estilo" id="lettering-secao-estilo">
                  {camposEstilo()}
                </Secao>
                <Secao titulo="Efeitos" id="lettering-secao-efeitos">
                  {camposEfeitos()}
                </Secao>
              </>
            ) : (
              // Sem camada escolhida a coluna vira um trilho fino. Cada ícone
              // escolhe a camada de cima e abre direto na seção dele; num palco
              // vazio, cria um texto.
              <div className="flex flex-col items-center gap-1 py-2">
                {(
                  [
                    ["posicao", "Posição", Move],
                    ["texto", "Texto", Type],
                    ["estilo", "Estilo", Palette],
                    ["efeitos", "Efeitos", Sparkles],
                  ] as const
                ).map(([chave, rotulo, Icone]) => (
                  <button
                    key={chave}
                    type="button"
                    title={rotulo}
                    aria-label={rotulo}
                    onClick={() => {
                      const deCima = layers[layers.length - 1];
                      if (!deCima) {
                        adicionar(novaCamada({ text: "Texto" }));
                        return;
                      }
                      setSelectedId(deCima.id);
                      requestAnimationFrame(() =>
                        document
                          .getElementById(`lettering-secao-${chave}`)
                          ?.scrollIntoView({ block: "start" }),
                      );
                    }}
                    className="grid size-9 place-items-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <Icone aria-hidden="true" className="size-4" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      ) : null}
      {larga && paineis.dir ? (
        <aside
          aria-label="Camadas"
          className="col-start-3 row-start-2 flex h-full min-h-0 flex-col overflow-hidden rounded-[14px] border border-neutral-200 bg-white"
        >
          <div className="border-b border-neutral-200 px-2 py-1.5">
            {barraDeAlinhar}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <Secao titulo="Camadas">{listaDeCamadas}</Secao>
          </div>
        </aside>
      ) : null}

      {/* A biblioteca não cabe num painel de 40% da tela: são peças salvas,
          fontes de cliente e um formulário de envio. Ela toma a tela inteira,
          menos a faixa da dock — que continua alcançável, porque sair daqui
          tem que ser tão fácil quanto entrar. Escura de propósito: é a única
          superfície da ferramenta que cobre tudo, e o escuro diz que a peça
          ficou pra trás em vez de competir com ela. */}
      {aba === "biblioteca" ? (
        <div
          className="pointer-events-none fixed inset-0 z-40 flex flex-col p-3"
          style={{
            paddingBottom: "calc(max(0.75rem, env(safe-area-inset-bottom)) + 4.75rem)",
          }}
        >
          <div
            id="lettering-biblioteca"
            role="dialog"
            aria-modal="false"
            // O botão da dock já se chama "Biblioteca": sem um nome próprio, o
            // leitor de tela anuncia dois alvos com o mesmo nome.
            aria-label="Biblioteca de letterings"
            ref={folhaRef}
            data-saindo={dock === null}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && dock === null) {
                setFechando(null);
              }
            }}
            className="lettering-folha pointer-events-auto flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-neutral-900 text-neutral-100 shadow-2xl"
          >
            <div
              onPointerDown={onFolhaDown}
              className="relative flex touch-none items-center justify-between gap-2 px-4 pt-3 pb-2"
            >
              {/* Alça: diz que dá pra puxar a folha pra baixo sem precisar de
                  uma frase explicando. */}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-2 mx-auto h-1 w-10 rounded-full bg-white/25"
              />
              <h2 className="mt-2 text-lg font-semibold tracking-[-0.01em]">
                Biblioteca
              </h2>
              <button
                type="button"
                aria-label="Fechar a biblioteca"
                onClick={fecharDock}
                className="mt-2 grid size-10 place-items-center rounded-full bg-white/10 text-neutral-200 transition-transform duration-150 active:scale-95"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            {carregandoBiblioteca ? (
              <div className="lettering-troca grid flex-1 place-items-center gap-3 p-6 text-center">
                <div
                  aria-hidden="true"
                  className="lettering-girando size-8 rounded-full border-2 border-white/20 border-t-white/80"
                />
                <p
                  role="status"
                  className="text-sm tracking-[0.01em] text-neutral-400"
                >
                  Buscando suas peças e fontes…
                </p>
              </div>
            ) : (
              <div
                onScroll={(e) => setRolado(e.currentTarget.scrollTop > 4)}
                data-rolado={rolado}
                className="lettering-troca lettering-corpo min-h-0 flex-1 space-y-4 overflow-auto px-4 pt-2 pb-5"
              >
              <div className="space-y-1.5">
                <label className={LABEL_ESCURO} htmlFor="lettering-nome-layout">
                  Salvar esta peça
                </label>
                <div className="flex gap-2">
                  <input
                    id="lettering-nome-layout"
                    value={nomeDoLayout}
                    onChange={(e) => setNomeDoLayout(e.target.value)}
                    placeholder="Nome da peça"
                    className={INPUT_ESCURO}
                  />
                  <Button
                    className={BOTAO_CLARO}
                    onClick={salvarNaBiblioteca}
                    disabled={!nomeDoLayout.trim() || ocupado}
                  >
                    {ocupado ? (
                      <span
                        aria-hidden="true"
                        className="lettering-girando size-4 rounded-full border-2 border-neutral-900/25 border-t-neutral-900"
                      />
                    ) : null}
                    Salvar
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className={LABEL_ESCURO}>Peças salvas</p>
                {layouts.length === 0 ? (
                  <p className="text-sm text-neutral-400">
                    Nada salvo ainda. O que você salvar aqui volta em qualquer
                    aparelho.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {layouts.map((layout, i) => (
                      <li
                        key={layout.id}
                        // Entram em cascata, mas só as primeiras: com a
                        // defasagem correndo até o fim da lista, o último item
                        // de uma estante cheia chegaria tarde demais.
                        // A cascata é da entrada. Saindo, a defasagem só
                        // atrasaria o item a começar a encolher.
                        style={
                          saindoDaLista.includes(layout.id)
                            ? undefined
                            : { animationDelay: `${Math.min(i, 7) * 25}ms` }
                        }
                        onAnimationEnd={(e) => {
                          if (e.animationName !== "lettering-sai") return;
                          apagarLayout(layout.id, layout.name);
                        }}
                        className={`flex items-center gap-1 overflow-hidden rounded-md border border-white/15 ${
                          saindoDaLista.includes(layout.id)
                            ? "lettering-sai"
                            : destaque === layout.id
                              ? "lettering-item-novo"
                              : "lettering-item"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => abrirLayout(layout)}
                          className="flex-1 truncate px-3 py-3 text-left text-sm"
                        >
                          {layout.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${layout.name}`}
                          // O item sai encolhendo primeiro; quem apaga de
                          // verdade é o fim dessa animação. Sumir no mesmo
                          // quadro não deixava ver o que saiu da lista.
                          onClick={() =>
                            setSaindoDaLista((atual) => [...atual, layout.id])
                          }
                          className="p-3 text-neutral-400 transition-transform duration-150 active:scale-90"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-1.5 border-t border-white/15 pt-3">
                <p className={LABEL_ESCURO}>Fontes dos clientes</p>
                <p className="text-xs leading-relaxed tracking-[0.01em] text-neutral-400">
                  Guardadas de vez: não precisa subir o arquivo de novo a cada
                  peça.
                </p>

                {fontesSalvas.length > 0 ? (
                  <div className="space-y-2">
                    {gruposDeFonte(fontesSalvas).map(([categoria, doGrupo]) => (
                      <div key={categoria} className="space-y-1">
                        <p className="text-xs tracking-[0.08em] text-neutral-500 uppercase">
                          {categoria || "sem categoria"}
                        </p>
                        <ul className="space-y-1">
                          {doGrupo.map((fonte, i) => (
                            <li
                              key={fonte.id}
                              style={{
                                animationDelay: `${Math.min(i, 7) * 25}ms`,
                              }}
                              className={`flex items-center gap-1 rounded-md border border-white/15 ${
                                destaque === fonte.id
                                  ? "lettering-item-novo"
                                  : "lettering-item"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={async () => {
                                  const familia = await registrarFonte(fonte);
                                  if (familia) patch({ family: familia });
                                }}
                                className="flex-1 truncate px-3 py-3 text-left text-sm"
                              >
                                {fonte.label}
                                {fonte.weight ? (
                                  <span className="ml-2 text-xs text-neutral-400">
                                    {fonte.weight}
                                  </span>
                                ) : null}
                                {fonte.client ? (
                                  <span className="ml-2 text-xs text-neutral-400">
                                    {fonte.client}
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : null}

                <form
                  action={async (formData: FormData) => {
                    setOcupado(true);
                    try {
                      const lista = await guardarFonteAction(formData);
                      setFontesSalvas(lista);
                      const nova = lista.find(
                        (f) =>
                          !fontesSalvas.some((antiga) => antiga.id === f.id),
                      );
                      if (nova) setDestaque(nova.id);
                      setAviso({ texto: "Fonte guardada na biblioteca" });
                    } catch {
                      setAviso({ texto: "Não deu pra guardar a fonte." });
                    } finally {
                      setOcupado(false);
                    }
                  }}
                  className="space-y-2 rounded-md border border-white/15 p-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      name="cliente"
                      placeholder="Cliente"
                      className={INPUT_ESCURO}
                    />
                    <input
                      name="rotulo"
                      placeholder="Nome da fonte"
                      required
                      className={INPUT_ESCURO}
                    />
                    <select
                      name="peso"
                      defaultValue=""
                      aria-label="Peso da fonte"
                      className={INPUT_ESCURO}
                    >
                      <option value="">Peso</option>
                      {PESOS_FONTE.map((peso) => (
                        <option key={peso} value={peso}>
                          {peso}
                        </option>
                      ))}
                    </select>
                    <select
                      name="categoria"
                      defaultValue=""
                      aria-label="Categoria da fonte"
                      className={INPUT_ESCURO}
                    >
                      <option value="">Categoria</option>
                      {CATEGORIAS_FONTE.map((categoria) => (
                        <option key={categoria} value={categoria}>
                          {categoria}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="file"
                    name="arquivo"
                    required
                    accept="font/*,.ttf,.otf,.ttc,.woff,.woff2,.TTF,.OTF"
                    className="w-full text-sm text-neutral-300 file:mr-2 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-neutral-100"
                  />
                  <Button
                    type="submit"
                    disabled={ocupado}
                    className={`w-full ${BOTAO_CLARO}`}
                  >
                    {ocupado ? (
                      <span
                        aria-hidden="true"
                        data-icon="inline-start"
                        className="lettering-girando size-4 rounded-full border-2 border-neutral-900/25 border-t-neutral-900"
                      />
                    ) : (
                      <Upload aria-hidden="true" data-icon="inline-start" />
                    )}
                    Guardar fonte
                  </Button>
                </form>
              </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* A dock flutua sobre o conteúdo, descolada das bordas, e o painel da
          ferramenta sobe acima dela — um de cada vez, que é o que cabe no
          celular. Cor sólida em vez de vidro: aqui embaixo passa a peça, e
          material translúcido brigaria com ela. */}
      <div
        // No computador a dock sai do rodapé e vira coluna à esquerda do palco.
        // O painel abre colado nela, por cima do palco: empurrar o palco a cada
        // ferramenta aberta faria a peça pular de lugar.
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 lg:relative lg:col-start-2 lg:row-start-2 lg:inset-auto lg:mb-16 lg:self-end lg:justify-self-center lg:px-0 lg:pb-0!"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        {aba && aba !== "biblioteca" ? (
          <div
            id="lettering-painel"
            data-saindo={dock === null}
            // Nasce e morre no botão que o abriu: a origem da transformação é a
            // posição dele na largura da tela. Sem isso o painel aparecia do
            // nada e não dizia de qual ferramenta tinha vindo.
            style={
              origemDoPainel === null
                ? undefined
                : {
                    transformOrigin: `${origemDoPainel}px 100%`,
                  }
            }
            // Só a animação do próprio painel encerra a saída: as de dentro
            // sobem por aqui também e desmontariam o cartão no meio dela.
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && dock === null) {
                setFechando(null);
              }
            }}
            // Cartão próprio, com o mesmo raio da dock: sem uma borda visível o
            // painel se confundia com o palco e não dava pra ver onde um
            // acabava e o outro começava.
            className="lettering-painel pointer-events-auto max-h-[40svh] w-full max-w-md overflow-auto rounded-[28px] border border-neutral-200 bg-neutral-100 shadow-xl lg:absolute lg:bottom-full lg:left-1/2 lg:mb-2 lg:-ml-56 lg:max-h-[60svh] lg:w-md"
          >
            <div hidden={aba !== "emoji"} className="space-y-3 p-3">
              <Button
                className="w-full"
                onClick={() =>
                  adicionar(
                    novaCamada({
                      kind: "emoji",
                      text: "✨",
                      family: EMOJI_FAMILY,
                      size: 200,
                    }),
                  )
                }
              >
                <Smile aria-hidden="true" data-icon="inline-start" />
                Novo emoji
              </Button>
              <div className="flex flex-wrap gap-1">
                {EMOJI_RAPIDOS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() =>
                      selected?.kind === "emoji"
                        ? patch({ text: emoji })
                        : adicionar(
                            novaCamada({
                              kind: "emoji",
                              text: emoji,
                              family: EMOJI_FAMILY,
                              size: 200,
                            }),
                          )
                    }
                    className="rounded border border-neutral-200 px-3 py-2 text-lg hover:bg-neutral-50"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* A lista vem de cima pra baixo como as camadas aparecem na
                peça: a primeira linha é a que fica na frente. */}
            <div hidden={aba !== "camadas"} className="p-2">
              {larga ? null : listaDeCamadas}
            </div>

            <div hidden={aba !== "alinhar"} className="space-y-3 p-3">
              {larga ? null : controlesDeAlinhar}
            </div>

            <div
              hidden={
                aba !== "texto" && aba !== "estilo" && aba !== "efeitos"
              }
              className="space-y-3 p-3"
            >
              {aba === "texto" ? (
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => adicionar(novaCamada({ text: "Texto" }))}
                >
                  <Type aria-hidden="true" data-icon="inline-start" />
                  Novo texto
                </Button>
              ) : null}

              {larga ? null : selected ? (
                <div className="space-y-3">
                  {aba === "texto" ? camposTexto() : null}
                  {aba === "estilo" ? camposEstilo() : null}
                  {aba === "efeitos" ? camposEfeitos() : null}
                </div>
              ) : (
                <p className="p-1 text-sm text-neutral-500">
                  Toque numa camada no palco ou em Camadas pra editar.
                </p>
              )}
            </div>

            <div hidden={aba !== "exportar"} className="space-y-2 p-3">
              <label className="flex cursor-pointer items-center gap-2 py-1 text-sm text-neutral-700">
                <input
                  type="checkbox"
                  checked={trim}
                  onChange={(e) => setTrim(e.target.checked)}
                  className="size-5 accent-neutral-900"
                />
                Cortar no conteúdo (figurinha)
              </label>

              <div className="space-y-1.5">
                <label className={LABEL} htmlFor="lettering-qualidade">
                  Tamanho do arquivo
                </label>
                <select
                  id="lettering-qualidade"
                  value={qualidade}
                  onChange={(e) => setQualidade(Number(e.target.value))}
                  className={INPUT}
                >
                  <option value={EXPORT_SCALE}>
                    Máximo, pra usar de verdade
                  </option>
                  <option value={2}>Médio</option>
                  <option value={1}>Pequeno, só pra conferir</option>
                </select>
              </div>

              <Button size="lg" className="w-full" onClick={gerarPng}>
                <Download aria-hidden="true" data-icon="inline-start" />
                Exportar
              </Button>
              {telas.length > 1 ? (
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full"
                  onClick={exportarTelas}
                >
                  <Download aria-hidden="true" data-icon="inline-start" />
                  Exportar as {telas.length} telas
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <nav
          aria-label="Ferramentas"
          // Pílula sólida com sombra difusa, no espírito da dock do iOS 26: um
          // painel flutuante de cantos bem arredondados, separado das bordas.
          className="pointer-events-auto flex w-full max-w-md justify-between gap-0 rounded-[28px] border border-neutral-200 bg-white p-1.5 shadow-xl lg:w-auto lg:gap-1"
        >
          {(
            [
              ["texto", "Texto", Type],
              ["estilo", "Estilo", Palette],
              ["efeitos", "Efeitos", Sparkles],
              ["emoji", "Emoji", Smile],
              ["camadas", "Camadas", Layers],
              ["alinhar", "Alinhar", AlignCenter],
              ["biblioteca", "Biblioteca", BookMarked],
              ["exportar", "Exportar", Download],
            ] as const
          )
            // No computador o resto mora nas colunas laterais.
            .filter(
              ([id]) =>
                !larga || ["texto", "emoji", "biblioteca"].includes(id),
            )
            .map(([id, rotulo, Icone]) => (
            <button
              key={id}
              type="button"
              onClick={(e) => {
                // No computador "Texto" é ferramenta, como o T do Figma: cria
                // a camada; as propriedades aparecem na coluna da direita.
                if (larga && id === "texto") {
                  adicionar(novaCamada({ text: "Texto" }));
                  return;
                }
                setAjustes(false);
                const r = e.currentTarget.getBoundingClientRect();
                const painel = document.getElementById("lettering-painel");
                const caixa = painel?.getBoundingClientRect();
                setOrigemDoPainel(r.left + r.width / 2 - (caixa?.left ?? 0));
                const proxima = dock === id ? null : id;
                setFechando(proxima === null ? dock : null);
                setDock(proxima);
              }}
              aria-pressed={dock === id}
              aria-controls={
                id === "biblioteca" ? "lettering-biblioteca" : "lettering-painel"
              }
              // O raio do item é concêntrico com o da dock: o interno é o
              // externo menos o respiro, senão os dois cantos brigam.
              aria-label={rotulo}
              title={rotulo}
              // O raio do item é concêntrico com o da dock: o interno é o
              // externo menos o respiro, senão os dois cantos brigam.
              //
              // O nome aparece só na ferramenta aberta. Oito rótulos lado a
              // lado não cabem sem cortar palavra, e rótulo cortado não ajuda
              // ninguém — o da vez basta pra situar.
              // Oito ícones mais o rótulo da ferramenta aberta não cabiam numa
              // linha de 375px: a fila estourava a tela por 22px. O respiro
              // lateral das fechadas é o que cede — só a aberta mantém o dela,
              // porque é a única que carrega texto ao lado do ícone.
              className={`flex min-w-0 items-center gap-1.5 rounded-[22px] py-2.5 text-[11px] font-medium tracking-[0.01em] transition-[transform,background-color,color] duration-150 active:scale-95 ${
                dock === id
                  ? "shrink-0 bg-neutral-900 px-3 text-white"
                  : "flex-1 justify-center px-2 text-neutral-600 sm:px-3"
              } lg:size-11 lg:flex-none lg:justify-center lg:p-0`}
            >
              <Icone aria-hidden="true" className="size-5 shrink-0" />
              {/* Na coluna do computador o rótulo alargaria a dock e o palco
                  pularia ao abrir cada ferramenta: lá fica só o ícone. */}
              {dock === id ? <span className="whitespace-nowrap lg:sr-only">{rotulo}</span> : null}
            </button>
          ))}
        </nav>
      </div>

      {/* O PNG aparece numa folha por cima: no celular é aqui que se segura o
          dedo pra salvar em Fotos, que é o único caminho que o iOS oferece. */}
      {png ? (
        <div className="fixed inset-0 z-50 flex flex-col bg-neutral-900/80 p-4">
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 overflow-auto rounded-lg bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-[-0.01em] text-neutral-900">
                Seu lettering
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setPng(null)}
                className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            <div
              style={{ background: FUNDOS[fundo] }}
              className="grid flex-1 place-items-center rounded-md border border-neutral-200 p-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={png.url}
                alt="Lettering pronto"
                className="max-h-[46svh] w-auto max-w-full"
              />
            </div>

            <p className="text-center text-xs tracking-[0.01em] text-neutral-500">
              {png.largura} × {png.altura} pixels
            </p>

            {podeCompartilhar ? (
              <>
                <Button size="lg" className="w-full" onClick={compartilhar}>
                  <Share2 aria-hidden="true" data-icon="inline-start" />
                  Salvar ou compartilhar
                </Button>
                <p className="text-sm text-neutral-600">
                  Abre a folha do sistema: &quot;Salvar em Fotos&quot; põe a
                  figurinha na galeria, pronta pro story.
                </p>
              </>
            ) : (
              <p className="text-sm text-neutral-600">
                No celular: segure o dedo na imagem e escolha &quot;Adicionar às
                Fotos&quot;. Depois é só usar o sticker de foto no story.
              </p>
            )}

            <Button
              render={<a href={png.url} download="lettering.png" />}
              // Baixar é um link com download, não um botão: sem isso o Base UI
              // avisa que as semânticas nativas de <button> se perdem.
              nativeButton={false}
              size="lg"
              variant={podeCompartilhar ? "secondary" : "default"}
              className="w-full"
            >
              <Download aria-hidden="true" data-icon="inline-start" />
              Baixar arquivo
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Campo numérico com botão de menos e de mais.
 *
 * As setinhas do navegador só existem no computador, e o teclado numérico do
 * iPhone não tem sinal de menos: no celular não havia como chegar num valor
 * negativo. Os botões resolvem os dois casos de uma vez.
 *
 * Enquanto o campo está em foco, o que a pessoa digitou vale como está — sem
 * isso, apagar tudo pra escrever "-8" virava 0 na primeira tecla, e o menos
 * sozinho nunca chegava a ser um número.
 */
function CampoNumero({
  id,
  rotulo,
  valor,
  min,
  max,
  passo = 1,
  onChange,
  onFim,
}: {
  id: string;
  rotulo: string;
  valor: number;
  min?: number;
  max?: number;
  passo?: number;
  onChange: (valor: number) => void;
  onFim: () => void;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);

  const dentro = (n: number) =>
    clamp(n, min ?? Number.NEGATIVE_INFINITY, max ?? Number.POSITIVE_INFINITY);

  // Casas decimais vêm do passo: somar 0,05 em ponto flutuante rende
  // 1,0500000000000003, e o campo mostraria isso.
  const casas = (String(passo).split(".")[1] ?? "").length;

  // O laço da repetição não passa pelo React e enxergaria um valor velho a
  // cada quadro; o ref é o valor de agora.
  const valorRef = useRef(valor);
  valorRef.current = valor;
  const seguraRef = useRef<number | null>(null);
  const veioDoDedoRef = useRef(false);

  const pararLaco = () => {
    if (seguraRef.current === null) return;
    cancelAnimationFrame(seguraRef.current);
    seguraRef.current = null;
  };

  const andar = (direcao: number, multiplicador = 1) => {
    const atual = valorRef.current;
    const proximo = Number(
      dentro(atual + direcao * passo * multiplicador).toFixed(casas),
    );
    if (proximo === atual) {
      // Chegou no limite: o botão fica desabilitado e o dedo levantado nele
      // não avisaria mais ninguém — o laço se encerra sozinho.
      pararLaco();
      return;
    }
    valorRef.current = proximo;
    onChange(proximo);
  };

  /**
   * Segurar anda sozinho, e cada vez mais rápido.
   *
   * De um em um, chegar num espaçamento de -100 custava cem toques. Agora o
   * primeiro toque anda um — que é o ajuste fino que a pessoa espera de um
   * toque curto — e, se o dedo ficar, a repetição começa devagar e vai
   * aumentando o salto, que é o que atravessa uma faixa grande em segundos.
   */
  const segurar = (direcao: number) => {
    setRascunho(null);
    andar(direcao);

    const inicio = performance.now();
    let ultimo = inicio;

    const quadro = (agora: number) => {
      const desde = agora - inicio;
      // A pausa antes de começar a repetir é o que deixa um toque curto valer
      // exatamente um passo.
      if (desde > 350) {
        const intervalo = desde > 1200 ? 40 : 90;
        // Dez de cada vez é o teto: acima disso o valor passa voando pelo
        // ponto que a pessoa queria e ela volta a caçar de um em um.
        const multiplicador = desde > 2500 ? 10 : desde > 1400 ? 5 : 1;
        if (agora - ultimo >= intervalo) {
          ultimo = agora;
          andar(direcao, multiplicador);
        }
      }
      seguraRef.current = requestAnimationFrame(quadro);
    };

    seguraRef.current = requestAnimationFrame(quadro);
  };

  const soltar = () => {
    if (seguraRef.current === null) return;
    pararLaco();
    // Todo o segurar vira um passo só no desfazer.
    onFim();
  };

  // Campo desmontado com o dedo em cima: o laço morre junto, senão continuaria
  // pedindo quadros pra um componente que já saiu.
  useEffect(
    () => () => {
      if (seguraRef.current !== null) cancelAnimationFrame(seguraRef.current);
    },
    [],
  );

  const noLimite = (direcao: number) =>
    direcao < 0 ? min !== undefined && valor <= min : max !== undefined && valor >= max;

  const BOTAO =
    "grid w-11 shrink-0 place-items-center rounded-md border border-neutral-200 text-neutral-700 transition-transform duration-100 active:scale-95 disabled:opacity-40";

  return (
    <div className="space-y-1.5">
      <label className={LABEL} htmlFor={id}>
        {rotulo}
      </label>
      <div className="flex items-stretch gap-1">
        <button
          type="button"
          aria-label={`Diminuir ${rotulo}`}
          disabled={noLimite(-1)}
          onPointerDown={(e) => {
            veioDoDedoRef.current = true;
            // O dedo pode escorregar pra fora do botão; capturado, o soltar
            // continua chegando aqui. Nem todo ponteiro aceita captura.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // segue sem captura
            }
            segurar(-1);
          }}
          onPointerUp={soltar}
          onPointerCancel={soltar}
          // Teclado não dispara ponteiro: aí o clique é que anda um passo.
          onClick={() => {
            if (veioDoDedoRef.current) {
              veioDoDedoRef.current = false;
              return;
            }
            andar(-1);
            onFim();
          }}
          className={`${BOTAO} touch-none lg:hidden`}
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={passo}
          value={rascunho ?? String(valor)}
          onChange={(e) => {
            const texto = e.target.value;
            setRascunho(texto);
            const n = Number(texto);
            if (texto !== "" && texto !== "-" && Number.isFinite(n)) {
              onChange(dentro(n));
            }
          }}
          onBlur={() => {
            setRascunho(null);
            onFim();
          }}
          className={`${INPUT} min-w-0 flex-1 text-center lg:text-left`}
        />
        <button
          type="button"
          aria-label={`Aumentar ${rotulo}`}
          disabled={noLimite(1)}
          onPointerDown={(e) => {
            veioDoDedoRef.current = true;
            // O dedo pode escorregar pra fora do botão; capturado, o soltar
            // continua chegando aqui. Nem todo ponteiro aceita captura.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // segue sem captura
            }
            segurar(1);
          }}
          onPointerUp={soltar}
          onPointerCancel={soltar}
          onClick={() => {
            if (veioDoDedoRef.current) {
              veioDoDedoRef.current = false;
              return;
            }
            andar(1);
            onFim();
          }}
          className={`${BOTAO} touch-none lg:hidden`}
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}

function LinhaDeCamada({
  layer,
  selecionada,
  onSelecionar,
  onAlternarVisivel,
  onDuplicar,
  onRemover,
}: {
  layer: Layer;
  selecionada: boolean;
  onSelecionar: () => void;
  onAlternarVisivel: () => void;
  onDuplicar: () => void;
  onRemover: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: layer.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "opacity-40" : ""}
    >
      <div
        className={`flex items-center gap-1 rounded-md border ${
          selecionada
            ? "border-neutral-900 bg-neutral-50"
            : "border-neutral-200 bg-white"
        }`}
      >
        <button
          type="button"
          aria-label="Mudar a ordem"
          className="cursor-grab touch-none p-2 text-neutral-400"
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          onClick={onSelecionar}
          className={`flex-1 truncate py-3 pr-2 text-left text-sm ${
            layer.hidden ? "text-neutral-400 line-through" : ""
          }`}
        >
          {layer.text.split("\n")[0] || "(vazio)"}
        </button>
        <button
          type="button"
          aria-label={layer.hidden ? "Mostrar camada" : "Esconder camada"}
          aria-pressed={!layer.hidden}
          onClick={onAlternarVisivel}
          className="p-3 text-neutral-500"
        >
          {layer.hidden ? (
            <EyeOff aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
        </button>
        <button
          type="button"
          aria-label="Duplicar camada"
          onClick={onDuplicar}
          className="p-3 text-neutral-500"
        >
          <Copy aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Remover camada"
          onClick={onRemover}
          className="p-3 text-neutral-500"
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </button>
      </div>
    </li>
  );
}

/** Seção recolhível da coluna da direita. `<details>` nativo: abre e fecha com teclado sem código. */
function Secao({
  titulo,
  id,
  children,
}: {
  titulo: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <details open id={id} className="group border-b border-neutral-200 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-neutral-800 select-none [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown
          aria-hidden="true"
          className="size-4 text-neutral-400 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}
