// app/chatbot.tsx
// Chef Cookly: conversas con tus ingredientes y te propone una receta de la app.
//  - "Tengo pollo, arroz y zanahoria"  -> busca en las recetas de Cookly y muestra una tarjeta con "Ver receta".
//  - "¿Y si quiero que sea para 8?"    -> recalcula las cantidades.
//  - Botones: "Otra receta", "Cambiar un ingrediente", "Enviar a la lista".
// El servidor del chatbot (Groq) solo entiende lo que dices; la receta y las cantidades salen de la base de datos de Cookly.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, FlatList, Pressable, KeyboardAvoidingView, Platform, ScrollView, Animated, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ImagenReceta from '../components/ImagenReceta';
import { obtenerPortada } from '../lib/portada'; // FIX 1: import nuevo
import { EntradaSuave } from '../components/RecipeCard';
import { toque, seleccion, exito } from '../lib/vibracion';
import { PORCIONES_BASE, MIN_PERSONAS, MAX_PERSONAS, limitar, textoIngrediente } from '../lib/cantidades';
import { api, despertarServidor } from '../lib/api';
import { useBarraSobreTeclado } from '../lib/teclado';
import { colors, fonts } from '../constants/theme';
import { claveIng, catalogoSustitutos, corregirIngrediente, distancia, resolverCorreccion, sugerirSustitutos } from '../lib/sustitutos';
import {
  esAfirmacion, esMismaPregunta, esPedidoIdeas, extraerPorciones, interpretarRespuestaPendiente, nuevoTema,
  pendienteCaduco, reformular, type TemaPendiente,
} from '../lib/chatbot/conversacion';
import {
  cargarCatalogoIngredientes, catalogoEnMemoria, idDeCatalogo, ingredientesDe, quitarArticulos,
} from '../lib/chatbot/ingredientes';
import {
  coincidenciaBuena, compararCandidatas, DESPENSA, detalleReceta, encajaIntencion, faltantesVisibles, intencionDulce, puntuarCandidata,
} from '../lib/chatbot/recetas';
import { idiomaVoz } from '../lib/chatbot/voz';
import { guardarSesionChat, leerSesionChat, limpiarSesionChat } from '../lib/chatbot/sesion';

const URL_BASE_CHAT = 'https://cookly-chatbot-jf3m.onrender.com';
const URL_CHAT = `${URL_BASE_CHAT}/chat`;

type FotoSesion = {
  mensajes: Mensaje[];
  chips: Chip[];
  ctx: any;
  idSeq: number;
};

/** El servidor del chatbot se duerme si nadie lo usa; al abrir la pantalla lo despertamos para que el primer mensaje no espere. */
let chatDespierto = 0;
function despertarChat() {
  if (Date.now() - chatDespierto < 4 * 60 * 1000) return;
  chatDespierto = Date.now();
  fetch(URL_BASE_CHAT, { method: 'GET' }).catch(() => undefined);
}

type TarjetaChat = { id: number; nombre: string; minutos: number | null; pasos: number; portada: string | null };

type LineaIngChat = { texto: string; estado: 'igual' | 'nuevo' | 'cambiado' | 'quitado'; extra?: string };

type Mensaje = {
  id: string;
  esUsuario: boolean;
  texto?: string;
  receta?: TarjetaChat;
  lista?: { id: number; nombre: string; personas: number };
  ingredientes?: { titulo: string; lineas: LineaIngChat[] };
  /** Para enviarlo al servidor como parte de la conversación. */
  resumen?: string;
};

type Recomendacion = {
  id: number;
  nombre: string;
  porcentajeCoincidencia: number;
  ingredientesFaltantes: string[];
  minutosPreparacion: number | null;
};

type IngredienteReceta = { ingrediente: { id: number; nombre: string }; cantidad: number; unidad: string };

type AccionChat = 'ninguna' | 'buscar_receta' | 'otra_receta' | 'cambiar_ingrediente' | 'sugerir_sustituto' | 'porciones' | 'enviar_lista';

type Accion = {
  texto: string;
  accion: AccionChat;
  ingredientes: string[];
  excluir: string[];
  porciones: number | null;
  sugerencias: string[];
};

type CambioReceta = { sacado: string; puesto?: string };

type Chip = { texto: string; color: string; mensaje?: string; irA?: string };

type CtxChef = {
  ingredientes: string[];
  excluidos: string[];
  resultados: Recomendacion[];
  mostradas: Set<number>;
  receta: null | { id: number; nombre: string; detalle: IngredienteReceta[]; minutos: number | null; pasos: number };
  personas: number;
  pendiente: null | TemaPendiente;
  cambios: CambioReceta[];
  detalleOriginal: IngredienteReceta[];
  etiquetas: string[];
  idsPorClave: Record<string, number>;
  ultimaPregunta: null | string;
  propuestaDebil: null | { r: Recomendacion; det: any; usados: string[] };
  avisoSoloChat: boolean;
  buscaDulce: boolean | null;
};

function ctxVacio(): CtxChef {
  return {
    ingredientes: [],
    excluidos: [],
    resultados: [],
    mostradas: new Set<number>(),
    receta: null,
    personas: PORCIONES_BASE,
    pendiente: null,
    cambios: [],
    detalleOriginal: [],
    etiquetas: [],
    idsPorClave: {},
    ultimaPregunta: null,
    propuestaDebil: null,
    avisoSoloChat: false,
    buscaDulce: null,
  };
}

/** ¿La receta usa este ingrediente que dijo el usuario? ("carne" también cuenta para "carne de res"). */
function recetaUsa(detalle: IngredienteReceta[], ing: string): boolean {
  const k = claveIng(ing);
  if (!k) return false;
  return detalle.some((d) => {
    const n = claveIng(d.ingrediente.nombre);
    return n === k || n.split(' ').some((w) => claveIng(w) === k) || k.split(' ').some((w) => claveIng(w) === n);
  });
}

/** ¿Estos dos nombres son el mismo ingrediente? ("papas" = "papa", "carne" = "carne de res"). */
function mismoIngrediente(a: string, b: string): boolean {
  const x = claveIng(a);
  const y = claveIng(b);
  if (!x || !y) return false;
  return x === y || x.split(' ').some((w) => claveIng(w) === y) || y.split(' ').some((w) => claveIng(w) === x);
}

/** ["a","b","c"] -> "a, b y c" */
function unir(lista: string[]): string {
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

const SALUDO = '¡Hola! Soy tu chef. Dime qué tienes en la nevera y te armo una receta.';

/** Convierte "**Arroz con pollo**" en negrita. */
function TextoConNegrita({ texto, estilo, estiloNegrita }: { texto: string; estilo: any; estiloNegrita: any }) {
  const partes = texto.split('**');
  return (
    <Text style={estilo}>
      {partes.map((p, i) => (i % 2 === 1 ? <Text key={i} style={estiloNegrita}>{p}</Text> : p))}
    </Text>
  );
}

/** Tres puntitos que laten mientras el chef "piensa". */
function Escribiendo() {
  const v = useRef([new Animated.Value(0.3), new Animated.Value(0.3), new Animated.Value(0.3)]).current;
  useEffect(() => {
    const anims = v.map((x, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(x, { toValue: 1, duration: 320, useNativeDriver: true }),
          Animated.timing(x, { toValue: 0.3, duration: 320, useNativeDriver: true }),
          Animated.delay((2 - i) * 160),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [v]);
  return (
    <View style={[st.burbuja, st.burbujaBot, { flexDirection: 'row', gap: 6, paddingVertical: 16 }]}>
      {v.map((x, i) => (
        <Animated.View key={i} style={[st.punto, { opacity: x }]} />
      ))}
    </View>
  );
}

// ---- Entender lo que escribe el usuario ----

const RE_OTRA = /\b(otra( receta| opci[oó]n)?|algo (distinto|diferente)|no me gusta)\b/i;
const RE_LISTA = /\b(env[ií]a|manda|pasa|agrega|a[ñn]ade|guarda)\b.*\blista\b|\blista (de compras?|del s[uú]per)\b/i;
const RE_PORCIONES = /(?:para|x|por)\s*(\d{1,3})(?:\s*(?:personas?|porciones|comensales|pax))?/i;
const RE_HABLA_CAMBIO = /\b(cambiar|cambi(o|ar)|sustitu|reemplaz|por cu[aá]l|con qu[eé] lo)\b/i;
const RE_TEMA_NUEVO = /\b(postre|torta|flan|algo r[aá]pido|qu[eé] cocino|men[uú]|desayuno|almuerzo|cena)\b/i;
const MAX_CHIP = 24;

type ErrorChat = 'sin_internet' | 'servidor_lento';

function esAccionChat(a: Accion | ErrorChat | null): a is Accion {
  return !!a && typeof a === 'object';
}

function esFalloRed(e: unknown): boolean {
  const m = String((e as { message?: string })?.message ?? e ?? '');
  return /network|internet|failed to connect|offline|network request failed/i.test(m);
}

async function unIntentoChat(historial: Mensaje[], contexto: any): Promise<Accion | ErrorChat> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 15000);
  try {
    const r = await fetch(URL_CHAT, {
      method: 'POST',
      signal: corte.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mensajes: historial.slice(-8).map((m) => ({ esUsuario: m.esUsuario, texto: String(m.resumen ?? m.texto ?? '').slice(0, 400) })),
        contexto,
      }),
    });
    const d = await r.json();
    if (typeof d?.texto !== 'string' && !d?.accion) return 'servidor_lento';
    return {
      texto: d.texto ?? '',
      accion: d.accion ?? 'ninguna',
      ingredientes: Array.isArray(d.ingredientes) ? d.ingredientes : [],
      excluir: Array.isArray(d.excluir) ? d.excluir : [],
      porciones: typeof d.porciones === 'number' ? d.porciones : null,
      sugerencias: Array.isArray(d.sugerencias) ? d.sugerencias : [],
    };
  } catch (e) {
    console.log('ERROR AL LLAMAR AL CHATBOT:', e);
    if ((e as { name?: string })?.name === 'AbortError') return 'servidor_lento';
    if (esFalloRed(e)) return 'sin_internet';
    return 'servidor_lento';
  } finally {
    clearTimeout(reloj);
  }
}

async function preguntarAlServidor(
  historial: Mensaje[],
  contexto: any,
  onEspera?: (t: string | null) => void,
): Promise<Accion | ErrorChat | null> {
  const t4 = setTimeout(() => onEspera?.('Despertando al chef…'), 4000);
  try {
    let r = await unIntentoChat(historial, contexto);
    if (r === 'servidor_lento') {
      onEspera?.('El chef tarda un poco…');
      r = await unIntentoChat(historial, contexto);
    }
    return r;
  } finally {
    clearTimeout(t4);
    onEspera?.(null);
  }
}

export default function ChatbotScreen() {
  const insets = useSafeAreaInsets();
  const { ref: barraRef, margen: margenBarra, abierto: tecladoAbierto } = useBarraSobreTeclado();
  const [mensajes, setMensajes] = useState<Mensaje[]>(() => leerSesionChat<FotoSesion>()?.mensajes ?? [{ id: '0', esUsuario: false, texto: SALUDO }]);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [modoVoz, setModoVoz] = useState(false);
  const [hablando, setHablando] = useState(false);
  const [chips, setChips] = useState<Chip[]>(() => leerSesionChat<FotoSesion>()?.chips ?? []);
  const [esperaChef, setEsperaChef] = useState<string | null>(null);

  const lista = useRef<FlatList<Mensaje>>(null);
  const textoReconocidoRef = useRef('');
  const modoVozRef = useRef(false);
  const cargandoRef = useRef(false);
  const enviarRef = useRef<(contenido: string, esPorVoz?: boolean) => void>(() => undefined);
  const idRef = useRef(leerSesionChat<FotoSesion>()?.idSeq ?? 1);
  const bajarT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mensajesRef = useRef<Mensaje[]>(mensajes);
  mensajesRef.current = mensajes;
  cargandoRef.current = cargando;

  // Lo que el chef recuerda de la conversación.
  const ctx = useRef<CtxChef>((() => {
    const s = leerSesionChat<FotoSesion>()?.ctx;
    if (!s) return ctxVacio();
    return {
      ...ctxVacio(),
      ...s,
      mostradas: new Set<number>(Array.isArray(s.mostradas) ? s.mostradas : []),
      ingredientes: Array.isArray(s.ingredientes) ? s.ingredientes : [],
      excluidos: Array.isArray(s.excluidos) ? s.excluidos : [],
      buscaDulce: typeof s.buscaDulce === 'boolean' ? s.buscaDulce : null,
    };
  })()).current;

  const bajar = useCallback(() => {
    if (bajarT.current) clearTimeout(bajarT.current);
    bajarT.current = setTimeout(() => lista.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  useEffect(() => () => {
    if (bajarT.current) clearTimeout(bajarT.current);
  }, []);

  useEffect(() => {
    if (tecladoAbierto) bajar();
  }, [tecladoAbierto, bajar]);

  const agregar = useCallback((m: Omit<Mensaje, 'id'>) => {
    idRef.current += 1;
    setMensajes((prev) => [...prev, { ...m, id: String(idRef.current) }]);
  }, []);

  // ---- Voz (igual que antes) ----
  useSpeechRecognitionEvent('start', () => setEscuchando(true));
  useSpeechRecognitionEvent('result', (event) => {
    const resultado = event.results[0]?.transcript;
    if (resultado) {
      textoReconocidoRef.current = resultado;
      setTexto(resultado);
    }
  });
  useSpeechRecognitionEvent('end', () => {
    setEscuchando(false);
    const dicho = textoReconocidoRef.current.trim();
    textoReconocidoRef.current = '';
    if (!modoVozRef.current) return;
    if (dicho) enviarRef.current(dicho, true);
    else agregar({ esUsuario: false, texto: 'No te escuché bien. Prueba otra vez o escríbeme.' });
  });
  useSpeechRecognitionEvent('error', (event) => {
    console.log('ERROR DE RECONOCIMIENTO DE VOZ:', event.error, event.message);
    setEscuchando(false);
    if (!modoVozRef.current) return;
    if (event.error === 'no-speech' || event.error === 'speech-timeout') return;
    agregar({ esUsuario: false, texto: 'No pude usar el micrófono. Puedes escribirme el mensaje.' });
  });

  const iniciarEscucha = async () => {
    const permiso = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permiso.granted) {
      Alert.alert('Permiso necesario', 'Cookly necesita acceso al micrófono para escucharte.');
      return;
    }
    ExpoSpeechRecognitionModule.start({ lang: idiomaVoz(), interimResults: true, continuous: false });
  };
  const activarModoVoz = async () => {
    modoVozRef.current = true;
    setModoVoz(true);
    await iniciarEscucha();
  };
  const desactivarModoVoz = () => {
    modoVozRef.current = false;
    setModoVoz(false);
    ExpoSpeechRecognitionModule.stop();
    Speech.stop();
    setEscuchando(false);
    setHablando(false);
  };
  const manejarToqueMicrofono = () => {
    toque();
    if (hablando) {
      Speech.stop();
      setHablando(false);
      iniciarEscucha();
    } else if (modoVoz) desactivarModoVoz();
    else activarModoVoz();
  };

  // ---- Lo que hace el chef ----

  /** Dice algo (y lo lee en voz alta si el modo voz está activo). */
  const decir = useCallback(
    (t: string, extra: Partial<Mensaje> = {}, leer = false) => {
      agregar({ esUsuario: false, texto: t, ...extra });
      if (leer && modoVozRef.current) {
        setHablando(true);
        Speech.speak((extra.resumen ?? t).replace(/\*\*/g, ''), {
          language: idiomaVoz(), pitch: 1.05, rate: 0.92,
          onDone: () => {
            setHablando(false);
            if (modoVozRef.current) iniciarEscucha();
          },
          onStopped: () => setHablando(false),
        });
      }
    },
    [agregar]
  );

  /** Botones que aparecen debajo, según en qué punto va la conversación. */
  const chipsDeReceta = (): Chip[] => [
    { texto: textoChip('Otra receta'), color: colors.magic, mensaje: 'Otra receta' },
    { texto: textoChip('Cambiar un ingrediente'), color: colors.accent, mensaje: 'Cambiar un ingrediente' },
    { texto: textoChip('Enviar a la lista'), color: colors.primaryLight, mensaje: 'Envía los ingredientes a mi lista' },
  ];

  function textoChip(t: string): string {
    const s = (t ?? '').trim();
    return s.length <= MAX_CHIP ? s : `${s.slice(0, MAX_CHIP - 1).trimEnd()}…`;
  }

  /** Recuerda si busca postre o plato de fondo, según lo que acaba de decir. */
  function recordarBuscaDulce(ing: string[], pedido = '') {
    const inf = intencionDulce(ing, pedido);
    if (inf !== null) ctx.buscaDulce = inf;
  }

  const chipsTrasCambio = (): Chip[] => [
    { texto: textoChip('Otra receta'), color: colors.magic, mensaje: 'Otra receta' },
    { texto: textoChip('Enviar a la lista'), color: colors.primaryLight, mensaje: 'Envía los ingredientes a mi lista' },
    { texto: textoChip('Cambiar otro'), color: colors.accent, mensaje: 'Cambiar un ingrediente' },
    ...(ctx.cambios.length
      ? [{ texto: textoChip('Deshacer cambio'), color: colors.accent, mensaje: 'Deshacer cambio' }]
      : []),
  ];

  function chipsCoincidenciaDebil(): Chip[] {
    return [
      { texto: textoChip('Ver igual'), color: colors.magic, mensaje: 'Ver igual' },
      { texto: textoChip('Quitar un ingrediente'), color: colors.accent, mensaje: 'Quitar un ingrediente' },
      { texto: textoChip('Buscar con menos'), color: colors.primaryLight, mensaje: 'Buscar con menos' },
    ];
  }

  async function mostrarElegida(elegida: { r: Recomendacion; det: any; usados: string[] }, porVoz: boolean, avisoDebil?: string) {
    const siguiente = elegida.r;
    const det = elegida.det;
    ctx.mostradas.add(siguiente.id);
    ctx.pendiente = null;
    ctx.propuestaDebil = null;
    ctx.cambios = [];

    const portadaUrl = await obtenerPortada(siguiente.id, det.nombre);
    const minutos: number | null = det.minutosPreparacion ?? siguiente.minutosPreparacion ?? null;
    const detalle: IngredienteReceta[] = det.detallesIngredientes ?? [];
    ctx.receta = { id: det.id, nombre: det.nombre, detalle, minutos, pasos: det.pasos?.length ?? 0 };
    ctx.detalleOriginal = detalle.map((d) => ({ ...d, ingrediente: { ...d.ingrediente } }));
    registrarIds(detalle);
    ctx.personas = PORCIONES_BASE;
    try {
      const { data: et } = await api.get(`/recetas/${det.id}/etiquetas`);
      ctx.etiquetas = (Array.isArray(et) ? et : []).map((e: { nombre?: string }) => e.nombre ?? '').filter(Boolean);
    } catch {
      ctx.etiquetas = [];
    }

    const falta = faltantesVisibles(siguiente.ingredientesFaltantes ?? [], ctx.ingredientes);
    const noUsa = ctx.ingredientes.filter((q) => !elegida.usados.some((u) => mismoIngrediente(u, q)));
    const encaja = noUsa.length === 0;
    const cuando = minutos ? `, lista en ${minutos} minutos` : '';
    let frase: string;
    if (avisoDebil) {
      frase = avisoDebil;
    } else if (encaja && falta.length === 0) {
      frase = `¡Perfecto! Con lo que tienes puedes preparar **${det.nombre}**${cuando}.`;
    } else if (encaja) {
      frase = `Con ${unir(elegida.usados)} puedes preparar **${det.nombre}**${cuando}. ${falta.length <= 2 ? 'Solo te faltaría' : 'Para completarla te faltarían'}: ${unir(falta.slice(0, 5))}.`;
    } else {
      frase =
        `No hay una coincidencia buena. **${det.nombre}**${cuando} usa ${unir(elegida.usados) || 'poco de lo que tienes'}` +
        `${noUsa.length ? `, no ${unir(noUsa)}` : ''}` +
        `${falta.length ? `. Te faltarían: ${unir(falta.slice(0, 5))}` : ''}.`;
    }
    decir(frase, { resumen: `Te propongo ${det.nombre}${cuando}.` }, porVoz);
    agregar({
      esUsuario: false,
      resumen: `[tarjeta de ${det.nombre}]`,
      receta: {
        id: det.id,
        nombre: det.nombre,
        minutos,
        pasos: det.pasos?.length ?? 0,
        portada: portadaUrl,
      },
    });
    setChips(chipsDeReceta());
  }

  const chipsDeIngredientesReceta = (): Chip[] => {
    const vistos = new Set<string>();
    const nombres: string[] = [];
    for (const d of ctx.receta?.detalle ?? []) {
      const n = d.ingrediente.nombre;
      const k = claveIng(n);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      nombres.push(n);
      if (nombres.length >= 6) break;
    }
    return nombres.map((n, i) => ({
      texto: textoChip(n),
      color: [colors.magic, colors.accent, colors.primaryLight][i % 3],
      mensaje: n,
    }));
  };

  const proponer = useCallback(
    async (porVoz: boolean) => {
      if (ctx.ingredientes.length === 0) {
        if (ctx.receta) {
          decir('Dime qué ingrediente quieres cambiar o qué tienes en su lugar.', {}, porVoz);
          setChips(chipsDeReceta());
          return;
        }
        decir('Cuéntame qué ingredientes tienes y te busco una receta.', {}, porVoz);
        return;
      }
      try {
        const { data } = await api.post('/recetas/menu-express', { ingredientes: Array.from(new Set(ctx.ingredientes.map((i) => i.trim().toLowerCase()).filter(Boolean))) });
        const todas: Recomendacion[] = data?.recetas ?? [];
        ctx.resultados = todas;
        // Si la receta lleva algo que el usuario NO tiene, se descarta (lo que falta de una receta aparece en ingredientesFaltantes).
        const sinProhibidos = todas.filter(
          (r) => !ctx.excluidos.some((ex) => (r.ingredientesFaltantes ?? []).some((f) => mismoIngrediente(f, ex)))
        );
        const candidatas = sinProhibidos.filter((r) => !ctx.mostradas.has(r.id));
        if (candidatas.length === 0) {
          decir(
            todas.length === 0
              ? 'Con eso no encontré una receta en Cookly. Cuéntame qué otros ingredientes tienes y lo intento de nuevo.'
              : sinProhibidos.length === 0
              ? `Las recetas que encontré llevan ${unir(ctx.excluidos)}, que me dijiste que no tienes. Cuéntame qué otros ingredientes tienes y busco de nuevo.`
              : 'Ya te mostré todas las opciones que encontré con esos ingredientes. Dime si tienes algo más y busco otra.',
            {},
            porVoz
          );
          setChips(ctx.receta ? chipsDeReceta() : chipsIniciales());
          return;
        }

        const quiere = Array.from(new Set(ctx.ingredientes.map((i) => i.trim().toLowerCase()).filter(Boolean)));
        const quiereDulce = ctx.buscaDulce ?? intencionDulce(quiere);
        ctx.buscaDulce = quiereDulce;
        // Primero las del tipo pedido (salado vs postre); el resto queda como último recurso.
        const preferidas = candidatas.filter((r) => encajaIntencion(r.nombre, [], quiereDulce));
        const resto = candidatas.filter((r) => !encajaIntencion(r.nombre, [], quiereDulce));

        const mirar = async (lista: Recomendacion[]) => {
          const out: { r: Recomendacion; det: any; usados: string[]; puntos: ReturnType<typeof puntuarCandidata> }[] = [];
          for (let i = 0; i < lista.length; i += 3) {
            const lote = await Promise.all(
              lista.slice(i, i + 3).map(async (r) => {
                try {
                  const det = await detalleReceta(r.id);
                  const etiq = Array.isArray(det.etiquetas)
                    ? det.etiquetas.map((e: { nombre?: string } | string) => (typeof e === 'string' ? e : e.nombre ?? '')).filter(Boolean)
                    : [];
                  if (!encajaIntencion(det.nombre, etiq, quiereDulce)) return null;
                  if (ctx.excluidos.some((ex) => recetaUsa(det.detallesIngredientes ?? [], ex))) return null;
                  const usados = quiere.filter((q) => recetaUsa(det.detallesIngredientes ?? [], q));
                  if (usados.length === 0) return null;
                  const puntos = puntuarCandidata(usados, quiere, r.ingredientesFaltantes ?? [], r.porcentajeCoincidencia ?? 0);
                  return { r, det, usados, puntos };
                } catch {
                  return null;
                }
              })
            );
            out.push(...lote.filter((x): x is NonNullable<typeof x> => !!x));
            out.sort((p, q) => compararCandidatas(p.puntos, q.puntos));
            if (out[0] && coincidenciaBuena(out[0].puntos)) return out;
          }
          return out.sort((p, q) => compararCandidatas(p.puntos, q.puntos));
        };

        let validas = await mirar(preferidas.slice(0, 6));
        if ((!validas[0] || !coincidenciaBuena(validas[0].puntos)) && preferidas.length > 6) {
          const mas = await mirar(preferidas.slice(6, 18));
          validas = [...validas, ...mas].sort((p, q) => compararCandidatas(p.puntos, q.puntos));
        }

        if (validas.length === 0 && resto.length > 0 && quiereDulce === false) {
          decir(
            `No encontré un plato de fondo con ${unir(quiere)}. ¿Quieres que te muestre un postre con esos ingredientes?`,
            { resumen: 'No hay plato salado; ofrezco postre.' },
            porVoz
          );
          setChips([
            { texto: textoChip('Sí, un postre'), color: colors.magic, mensaje: 'Sí, un postre' },
            { texto: textoChip('No, otra cosa'), color: colors.accent, mensaje: 'No, busco otra cosa' },
          ]);
          return;
        }
        if (validas.length === 0 && resto.length > 0 && quiereDulce === true) {
          decir(
            `No encontré un postre con ${unir(quiere)}. ¿Quieres que te muestre un plato de fondo?`,
            { resumen: 'No hay postre; ofrezco plato salado.' },
            porVoz
          );
          setChips([
            { texto: textoChip('Sí, plato salado'), color: colors.magic, mensaje: 'Sí, plato salado' },
            { texto: textoChip('No, otra cosa'), color: colors.accent, mensaje: 'No, busco otra cosa' },
          ]);
          return;
        }

        if (validas.length === 0) {
          decir(`No encontré una receta en Cookly que use ${unir(quiere)}. Cuéntame qué otros ingredientes tienes y lo intento de nuevo.`, {}, porVoz);
          setChips(ctx.receta ? chipsDeReceta() : chipsIniciales());
          return;
        }

        const elegida = validas[0];
        if (!coincidenciaBuena(elegida.puntos)) {
          ctx.propuestaDebil = { r: elegida.r, det: elegida.det, usados: elegida.usados };
          const falta = faltantesVisibles(elegida.r.ingredientesFaltantes ?? [], quiere);
          const noUsa = quiere.filter((q) => !elegida.usados.some((u) => mismoIngrediente(u, q)));
          const extra = falta.length ? ` Te faltarían: ${unir(falta.slice(0, 5))}.` : '';
          const noUsaTxt = noUsa.length ? ` no usa ${unir(noUsa)}` : '';
          decir(
            `No hay una coincidencia buena con ${unir(quiere)}. La más cercana es **${elegida.det.nombre}**: usa ${unir(elegida.usados) || 'poco de lo que tienes'}${noUsaTxt}.${extra} ¿Qué hacemos?`,
            { resumen: `No hay coincidencia buena; la más cercana es ${elegida.det.nombre}.` },
            porVoz
          );
          setChips(chipsCoincidenciaDebil());
          return;
        }

        await mostrarElegida(elegida, porVoz);
      } catch (e: any) {
        decir('No pude buscar recetas ahora mismo. Revisa tu conexión e inténtalo de nuevo.', {}, porVoz);
      }
    },
    [agregar, decir]
  );

  const ajustarPorciones = useCallback(
    (n: number, porVoz: boolean) => {
      if (!ctx.receta) {
        decir('Primero dime qué tienes y te propongo una receta; luego la ajusto para las personas que quieras.', {}, porVoz);
        return;
      }
      const pedido = Math.round(n);
      const personas = limitar(n);
      ctx.pendiente = null;
      ctx.personas = personas;
      const avisoLimite =
        Number.isFinite(pedido) && pedido > MAX_PERSONAS
          ? ` El máximo es ${MAX_PERSONAS}, ajusté a ${personas}.`
          : Number.isFinite(pedido) && pedido < MIN_PERSONAS
            ? ` El mínimo es ${MIN_PERSONAS}, ajusté a ${personas}.`
            : '';
      decir(`Claro, ajusto las cantidades para ${personas} ${personas === 1 ? 'persona' : 'personas'}.${avisoLimite}`, {}, porVoz);
      mostrarTarjetaIngredientes(`Cantidades para ${personas} personas.`);
      setChips(ctx.cambios.length ? chipsTrasCambio() : chipsDeReceta());
    },
    [agregar, decir]
  );

  function tarjetaIngredientes(): { titulo: string; lineas: LineaIngChat[] } | null {
    const r = ctx.receta;
    if (!r) return null;
    const personas = ctx.personas;
    const titulo = `Ingredientes de ${r.nombre} para ${personas} ${personas === 1 ? 'persona' : 'personas'}`;
    const dePuesto = new Map(ctx.cambios.filter((c) => c.puesto).map((c) => [claveIng(c.puesto!), c.sacado]));
    const lineas: LineaIngChat[] = r.detalle.map((i) => {
      const texto = textoIngrediente(i.cantidad, i.unidad, i.ingrediente.nombre, personas, 'original');
      const de = dePuesto.get(claveIng(i.ingrediente.nombre));
      if (de) return { texto, estado: 'cambiado', extra: `${de} → ${i.ingrediente.nombre}` };
      return { texto, estado: 'igual' };
    });
    for (const c of ctx.cambios) {
      if (!c.puesto) lineas.push({ texto: c.sacado, estado: 'quitado' });
    }
    return { titulo, lineas };
  }

  function mostrarTarjetaIngredientes(resumen: string) {
    const tarjeta = tarjetaIngredientes();
    if (tarjeta) agregar({ esUsuario: false, resumen, ingredientes: tarjeta });
  }

  function registrarIds(detalle: IngredienteReceta[]) {
    for (const d of detalle) {
      const k = claveIng(d.ingrediente.nombre);
      if (k && d.ingrediente.id) ctx.idsPorClave[k] = d.ingrediente.id;
    }
  }

  function idMasParecido(nombre: string): number | null {
    const k = claveIng(nombre);
    if (k && ctx.idsPorClave[k]) return ctx.idsPorClave[k];
    const delCatalogo = idDeCatalogo(nombre);
    if (delCatalogo) return delCatalogo;
    let mejorId: number | null = null;
    let mejorD = 3;
    let empates = 0;
    for (const [clave, id] of Object.entries(ctx.idsPorClave)) {
      const real = distancia(k, clave);
      if (real < mejorD) {
        mejorD = real;
        mejorId = id;
        empates = 1;
      } else if (real === mejorD) empates += 1;
    }
    return mejorD <= 2 && empates === 1 ? mejorId : null;
  }

  /** "No tengo papa, tengo zanahoria": se cambia dentro de la receta que ya está en pantalla, sin buscar otra. */
  const sustituirEnReceta = (sacar: string[], poner: string[], porVoz: boolean, yaLleva: string[] = []) => {
    const r = ctx.receta;
    if (!r) return;
    ctx.pendiente = null;
    const lleva = sacar.filter((x) => recetaUsa(r.detalle, x));
    if (lleva.length === 0) {
      decir(`**${r.nombre}** no lleva ${unir(sacar)}, así que no hace falta cambiar nada. ¿Quieres ver otra receta?`, {}, porVoz);
      setChips(chipsDeReceta());
      return;
    }
    const nuevos = poner.filter((x) => !recetaUsa(r.detalle, x));
    let k = 0;
    r.detalle = r.detalle.flatMap((d) => {
      if (!lleva.some((x) => recetaUsa([d], x))) return [d];
      const nuevo = nuevos[k++];
      if (!nuevo) {
        ctx.cambios.push({ sacado: d.ingrediente.nombre });
        return [];
      }
      const id = idMasParecido(nuevo) ?? 0;
      ctx.cambios.push({ sacado: d.ingrediente.nombre, puesto: nuevo });
      return [{ ...d, ingrediente: { id, nombre: nuevo } }];
    });
    const puestos = nuevos.slice(0, lleva.length);
    const notaYa = yaLleva.length ? `Ya lleva ${unir(yaLleva)}, puedes usar un poco más. ` : '';
    const resumen = puestos.length
      ? `Cambié ${unir(lleva)} por ${unir(puestos)} en ${r.nombre}.`
      : `Quité ${unir(lleva)} de ${r.nombre}.`;
    const avisoChat = ctx.avisoSoloChat ? '' : ' El cambio vale solo en este chat y en tu lista; la receta original no se modifica.';
    ctx.avisoSoloChat = true;
    decir(
      puestos.length
        ? `${notaYa}Listo, en **${r.nombre}** cambio ${unir(lleva)} por ${unir(puestos)}.${avisoChat}`
        : `${notaYa}Listo, quito ${unir(lleva)} de **${r.nombre}**.${avisoChat}`,
      { resumen },
      porVoz
    );
    mostrarTarjetaIngredientes('Ingredientes actualizados.');
    setChips(chipsTrasCambio());
  };

  const enviarALaLista = useCallback(
    async (porVoz: boolean) => {
      const r = ctx.receta;
      if (!r) {
        decir('Primero elige una receta y luego envío sus ingredientes a tu lista.', {}, porVoz);
        return;
      }
      try {
        ctx.pendiente = null;
        const { data: lista } = await api.post('/listas-compra', { nombre: `${r.nombre} (${ctx.personas} personas)`.slice(0, 80) });
        const sinCatalogo: string[] = [];
        for (const i of r.detalle) {
          const e = ctx.personas / PORCIONES_BASE;
          const id = i.ingrediente.id && ctx.idsPorClave[claveIng(i.ingrediente.nombre)] === i.ingrediente.id
            ? i.ingrediente.id
            : idMasParecido(i.ingrediente.nombre);
          const cuerpo = id
            ? { ingredienteId: id, cantidad: Math.round(i.cantidad * e * 100) / 100, unidad: i.unidad }
            : { nombrePersonalizado: i.ingrediente.nombre, cantidad: Math.round(i.cantidad * e * 100) / 100, unidad: i.unidad };
          if (!id) sinCatalogo.push(i.ingrediente.nombre);
          await api.post(`/listas-compra/${lista.id}/elementos`, cuerpo);
        }
        exito();
        const resumenCambios = ctx.cambios.length
          ? ` Envié los ingredientes con tus cambios: ${ctx.cambios.map((c) => (c.puesto ? `${c.sacado} → ${c.puesto}` : `sin ${c.sacado}`)).join(', ')}.`
          : '';
        const aviso = sinCatalogo.length
          ? ` No encontré ${unir(sinCatalogo)} en el catálogo de Cookly; ${sinCatalogo.length === 1 ? 'lo añadí' : 'los añadí'} a la lista con su nombre.`
          : '';
        decir(`¡Listo! Envié los ingredientes de **${r.nombre}** para ${ctx.personas} personas a tu lista de compras.${resumenCambios}${aviso}`, { resumen: `Envié ${r.nombre} a tu lista.` }, porVoz);
        agregar({
          esUsuario: false,
          resumen: `Envié ${r.nombre} a tu lista.`,
          lista: { id: lista.id, nombre: r.nombre, personas: ctx.personas },
        });
        setChips([
          { texto: textoChip('Ver mi lista'), color: colors.magic, irA: `/lista-compra/${lista.id}` },
          { texto: textoChip('Otra receta'), color: colors.accent, mensaje: 'Otra receta' },
        ]);
      } catch {
        decir('No pude enviar los ingredientes a tu lista. Inténtalo de nuevo en un momento.', {}, porVoz);
      }
    },
    [agregar, decir]
  );

  function catalogoActual(): string[] {
    const deReceta = ctx.receta?.detalle.map((d) => d.ingrediente.nombre) ?? [];
    return [...deReceta, ...catalogoEnMemoria(), ...catalogoSustitutos()];
  }

  function contextoParaServidor() {
    return {
      receta: ctx.receta?.nombre ?? null,
      personas: ctx.receta ? ctx.personas : null,
      ingredientes: ctx.ingredientes,
      noTiene: ctx.excluidos,
      pendiente: ctx.pendiente
        ? { tipo: ctx.pendiente.tipo, ingrediente: ctx.pendiente.ingrediente ?? null, sugerencias: ctx.pendiente.sugerencias ?? [] }
        : null,
      detalle: ctx.receta
        ? {
            minutos: ctx.receta.minutos,
            pasos: ctx.receta.pasos,
            ingredientes: ctx.receta.detalle.map((d) => d.ingrediente.nombre).slice(0, 25),
          }
        : null,
    };
  }

  /** Busca en la receta en pantalla el ingrediente que el usuario acaba de nombrar. */
  function resolverIngredienteDeReceta(texto: string): string | null {
    if (!ctx.receta) return null;
    const limpio = quitarArticulos(texto);
    if (!limpio) return null;
    const catalogo = catalogoActual();
    if (limpio.split(' ').length <= 4) {
      const corregido = corregirIngrediente(limpio, catalogo);
      const hit = ctx.receta.detalle.find((d) => recetaUsa([d], corregido) || recetaUsa([d], limpio));
      if (hit) return hit.ingrediente.nombre;
    }
    const t = claveIng(texto);
    for (const d of ctx.receta.detalle) {
      const k = claveIng(d.ingrediente.nombre);
      if (k && t.includes(k)) return d.ingrediente.nombre;
    }
    return null;
  }

  function filtrarSugerencias(bruto: string[]): string[] {
    return bruto
      .filter((s) => s && !ctx.excluidos.some((e) => mismoIngrediente(e, s)))
      .filter((s) => !ctx.receta || !recetaUsa(ctx.receta.detalle, s))
      .slice(0, 3);
  }

  function mostrarSugerencias(ingrediente: string, sugerencias: string[], porVoz: boolean) {
    ctx.pendiente = nuevoTema('sustituto_de', { ingrediente, sugerencias });
    decirPregunta(
      `En lugar de ${ingrediente} puedes usar ${unir(sugerencias)}. ¿Con cuál lo cambio?`,
      { resumen: `Sugerí ${unir(sugerencias)} en lugar de ${ingrediente}.` },
      porVoz,
      `Toca un chip, por ejemplo "${sugerencias[0]}", o escribe otro ingrediente.`
    );
    const colores = [colors.magic, colors.accent, colors.primaryLight];
    setChips([
      ...sugerencias.map((s, i) => ({
        texto: textoChip(s),
        color: colores[i % 3],
        mensaje: s,
      })),
      { texto: textoChip('Quitarlo'), color: colors.primaryLight, mensaje: 'Quitarlo' },
    ]);
  }

  /** Propone 2-3 sustitutos: primero el diccionario local; si no hay, pregunta al servidor. */
  async function ofrecerSustitutos(ingrediente: string, porVoz: boolean, usarServidor = true) {
    let sugerencias = filtrarSugerencias(sugerirSustitutos(ingrediente, ctx.receta?.detalle, ctx.excluidos, { nombre: ctx.receta?.nombre, etiquetas: ctx.etiquetas }));
    if (sugerencias.length === 0 && usarServidor) {
      const historial = [...mensajesRef.current, { id: 'u', esUsuario: true, texto: `¿Por cuál sustituyo ${ingrediente}?` }];
      const a = await preguntarAlServidor(historial, contextoParaServidor(), setEsperaChef);
      if (esAccionChat(a) && (a.accion === 'sugerir_sustituto' || a.ingredientes.length || a.sugerencias.length)) {
        sugerencias = filtrarSugerencias(a.ingredientes.length ? a.ingredientes : a.sugerencias);
      }
    }
    if (sugerencias.length === 0) {
      ctx.pendiente = nuevoTema('sustituto_de', { ingrediente });
      decir('No tengo una sugerencia segura para ese ingrediente. Dime con qué lo quieres reemplazar.', {}, porVoz);
      setChips([
        { texto: textoChip('Quitarlo'), color: colors.accent, mensaje: 'Quitarlo' },
        { texto: textoChip('Otra receta'), color: colors.primaryLight, mensaje: 'Otra receta' },
      ]);
      return;
    }
    mostrarSugerencias(ingrediente, sugerencias, porVoz);
  }

  function aplicarSustitutosDichos(texto: string, porVoz: boolean): boolean {
    const ing = ctx.pendiente?.ingrediente;
    if (!ing || !ctx.receta) return false;
    const catalogo = catalogoActual();
    const suelto = quitarArticulos(texto);
    if (suelto && suelto.split(/,|\sy\s/).length === 1) {
      const corr = resolverCorreccion(suelto, catalogo);
      if (corr.ambiguos) {
        decir(`¿Quisiste decir ${corr.ambiguos[0]} o ${corr.ambiguos[1]}?`, {}, porVoz);
        setChips(corr.ambiguos.map((n, i) => ({
          texto: textoChip(n),
          color: [colors.magic, colors.accent][i],
          mensaje: n,
        })));
        return true;
      }
    }
    const dichos = ingredientesDe(texto, catalogo, true);
    if (dichos.length === 0) return false;
    const yaEstan = dichos.filter((x) => recetaUsa(ctx.receta!.detalle, x));
    const nuevos = dichos.filter((x) => !recetaUsa(ctx.receta!.detalle, x));
    if (yaEstan.length && nuevos.length === 0) {
      decir(`**${ctx.receta.nombre}** ya lleva ${unir(yaEstan)}, puedes usar un poco más. Dime otro ingrediente para reemplazar ${ing}.`, {}, porVoz);
      const previas = ctx.pendiente?.sugerencias ?? [];
      const colores = [colors.magic, colors.accent, colors.primaryLight];
      setChips([
        ...previas.map((s, i) => ({ texto: textoChip(s), color: colores[i % 3], mensaje: s })),
        { texto: textoChip('Quitarlo'), color: colors.accent, mensaje: 'Quitarlo' },
      ]);
      return true;
    }
    sustituirEnReceta([ing], nuevos, porVoz, yaEstan);
    return true;
  }

  function decirPregunta(t: string, extra: Partial<Mensaje>, porVoz: boolean, ejemplo: string) {
    const texto = esMismaPregunta(ctx.ultimaPregunta, t) ? reformular(t, ejemplo) : t;
    ctx.ultimaPregunta = texto;
    decir(texto, extra, porVoz);
  }

  function preguntarQuitarOSustituir(ingrediente: string, porVoz: boolean) {
    ctx.pendiente = nuevoTema('sustituto_de', { ingrediente });
    decirPregunta(
      `¿Lo quito o lo sustituyo por otro? Elige una opción para ${ingrediente}.`,
      { resumen: `¿Quito o sustituyo ${ingrediente}?` },
      porVoz,
      `Toca "Sugerir sustituto", "Quitarlo" o dime qué tienes, por ejemplo "clavo de olor".`
    );
    setChips([
      { texto: textoChip('Sugerir sustituto'), color: colors.magic, mensaje: 'Sugerir sustituto' },
      { texto: textoChip('Quitarlo'), color: colors.accent, mensaje: 'Quitarlo' },
      { texto: textoChip('Tengo otro'), color: colors.primaryLight, mensaje: 'Tengo otro' },
    ]);
  }

  /** Procesa lo que dijo el usuario. Los chips también pasan por aquí para que su mensaje se vea en el chat. */
  async function enviar(contenido: string, esPorVoz = false) {
    const limpio = contenido.trim();
    if (!limpio || cargandoRef.current) return;
    cargandoRef.current = true;

    agregar({ esUsuario: true, texto: limpio });
    setTexto('');
    setChips([]);
    setCargando(true);

    try {
      if (ctx.pendiente) {
        if (pendienteCaduco(ctx.pendiente)) ctx.pendiente = null;
        else ctx.pendiente.turnos += 1;
      }
      if (ctx.pendiente && RE_TEMA_NUEVO.test(limpio)) ctx.pendiente = null;
      recordarBuscaDulce(ctx.ingredientes, limpio);

      if (/^s[ií],?\s*un postre$/i.test(limpio)) {
        ctx.buscaDulce = true;
        ctx.pendiente = null;
        ctx.mostradas.clear();
        return await proponer(esPorVoz);
      }
      if (/^s[ií],?\s*(un )?plato salado$/i.test(limpio)) {
        ctx.buscaDulce = false;
        ctx.pendiente = null;
        ctx.mostradas.clear();
        return await proponer(esPorVoz);
      }
      if (/^no,?\s*(busco )?otra cosa$/i.test(limpio) && !ctx.receta) {
        ctx.pendiente = nuevoTema('ingredientes_nevera');
        decir('Dime qué otros ingredientes tienes y busco de nuevo.', {}, esPorVoz);
        setChips(chipsIniciales());
        return;
      }

      if (/^deshacer( el)? cambio/i.test(limpio) && ctx.cambios.length) {
        if (ctx.receta) {
          ctx.receta.detalle = ctx.detalleOriginal.map((d) => ({ ...d, ingrediente: { ...d.ingrediente } }));
          ctx.cambios = [];
          ctx.pendiente = null;
          decir(`Listo, **${ctx.receta.nombre}** volvió a sus ingredientes originales.`, { resumen: `Restauré ${ctx.receta.nombre}.` }, esPorVoz);
          mostrarTarjetaIngredientes('Ingredientes originales.');
          setChips(chipsDeReceta());
        }
        return;
      }
      if (RE_LISTA.test(limpio)) return await enviarALaLista(esPorVoz);
      if (RE_OTRA.test(limpio) && ctx.receta) {
        ctx.pendiente = null;
        ctx.ultimaPregunta = null;
        ctx.propuestaDebil = null;
        return await proponer(esPorVoz);
      }
      if (/^ver igual$/i.test(limpio) && ctx.propuestaDebil) {
        return await mostrarElegida(ctx.propuestaDebil, esPorVoz);
      }
      if (/^buscar con menos$/i.test(limpio) && (ctx.propuestaDebil || ctx.ingredientes.length > 1)) {
        const usados = ctx.propuestaDebil?.usados ?? [];
        ctx.ingredientes = usados.length ? usados : ctx.ingredientes.slice(0, Math.max(1, ctx.ingredientes.length - 1));
        ctx.propuestaDebil = null;
        ctx.mostradas.clear();
        return await proponer(esPorVoz);
      }
      if (/^quitar un ingrediente$/i.test(limpio) && ctx.ingredientes.length) {
        decir('¿Cuál quito de la búsqueda?', {}, esPorVoz);
        setChips(ctx.ingredientes.slice(0, 6).map((n, i) => ({
          texto: textoChip(`Quitar ${n}`),
          color: [colors.magic, colors.accent, colors.primaryLight][i % 3],
          mensaje: `Quitar ${n}`,
        })));
        return;
      }
      const quitarBusqueda = limpio.match(/^quitar\s+(.+)$/i);
      if (quitarBusqueda && ctx.ingredientes.length && !ctx.pendiente) {
        const nombre = quitarBusqueda[1].trim();
        ctx.ingredientes = ctx.ingredientes.filter((i) => !mismoIngrediente(i, nombre));
        ctx.propuestaDebil = null;
        ctx.mostradas.clear();
        if (ctx.ingredientes.length === 0) {
          ctx.pendiente = nuevoTema('ingredientes_nevera');
          decirPregunta('Sin ese ingrediente no me queda nada para buscar. Dime qué tienes.', {}, esPorVoz, 'Por ejemplo: "pollo y arroz".');
          setChips(chipsIniciales());
          return;
        }
        return await proponer(esPorVoz);
      }
      const pers = extraerPorciones(limpio);
      if (pers && ctx.receta && (ctx.pendiente?.tipo === 'porciones' || RE_PORCIONES.test(limpio))) {
        return ajustarPorciones(pers, esPorVoz);
      }

      if (!ctx.pendiente && esPedidoIdeas(limpio) && !ctx.receta) {
        ctx.pendiente = nuevoTema('ingredientes_nevera');
        decirPregunta('Cuéntame qué tienes en la nevera.', {}, esPorVoz, 'Por ejemplo: "vainilla, azúcar y clavo de olor".');
        setChips(chipsIniciales());
        return;
      }
      if (!ctx.pendiente && (esAfirmacion(limpio) || /^ideas?$/i.test(limpio))) {
        decir('¿Sobre qué quieres que te ayude?', {}, esPorVoz);
        setChips(ctx.receta ? chipsDeReceta() : chipsIniciales());
        return;
      }

      const respuesta = interpretarRespuestaPendiente(ctx.pendiente, limpio);

      if (respuesta?.clase === 'caduco') ctx.pendiente = null;

      if (ctx.pendiente?.tipo === 'porciones') {
        if (respuesta?.clase === 'numero') return ajustarPorciones(respuesta.valor, esPorVoz);
        decirPregunta('¿Para cuántas personas la quieres?', {}, esPorVoz, 'Por ejemplo: "para 4".');
        return;
      }

      if (ctx.pendiente?.tipo === 'ingredientes_nevera') {
        const ing = ingredientesDe(limpio, catalogoActual(), true);
        if (ing.length > 0) {
          ctx.ingredientes = ing;
          recordarBuscaDulce(ing, limpio);
          ctx.excluidos = ctx.excluidos.filter((e) => !ing.some((i) => mismoIngrediente(e, i)));
          ctx.mostradas.clear();
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        }
        decirPregunta('Cuéntame qué tienes en la nevera.', {}, esPorVoz, 'Por ejemplo: "pollo, arroz y zanahoria".');
        setChips(chipsIniciales());
        return;
      }

      if (ctx.pendiente?.tipo === 'ingrediente_a_cambiar') {
        if (respuesta?.clase === 'ideas' || respuesta?.clase === 'afirmar') {
          decirPregunta('Primero dime qué ingrediente quieres cambiar.', {}, esPorVoz, 'Por ejemplo, escribe "canela" o toca uno de los chips.');
          setChips(chipsDeIngredientesReceta());
          return;
        }
        const corr = resolverCorreccion(quitarArticulos(limpio), catalogoActual());
        if (corr.ambiguos) {
          decir(`¿Quisiste decir ${corr.ambiguos[0]} o ${corr.ambiguos[1]}?`, {}, esPorVoz);
          setChips(corr.ambiguos.map((n, i) => ({
            texto: textoChip(n),
            color: [colors.magic, colors.accent][i],
            mensaje: n,
          })));
          return;
        }
        const elegido = resolverIngredienteDeReceta(limpio);
        if (elegido && ctx.receta && recetaUsa(ctx.receta.detalle, elegido)) {
          preguntarQuitarOSustituir(elegido, esPorVoz);
          return;
        }
        ctx.pendiente = null;
        if (ctx.receta) {
          decirPregunta(
            `**${ctx.receta.nombre}** no lleva ${quitarArticulos(limpio) || 'eso'}. ¿Cuál quieres cambiar?`,
            {},
            esPorVoz,
            `Toca uno de los ingredientes de la receta, por ejemplo el primero de la fila.`
          );
          ctx.pendiente = nuevoTema('ingrediente_a_cambiar');
          setChips(chipsDeIngredientesReceta());
        } else {
          decir('Primero elige una receta y luego cambiamos un ingrediente.', {}, esPorVoz);
        }
        return;
      }

      if (ctx.pendiente?.tipo === 'sustituto_de' && ctx.pendiente.ingrediente) {
        const ing = ctx.pendiente.ingrediente;
        const ya = ctx.pendiente.sugerencias ?? [];
        if (respuesta?.clase === 'negar') {
          sustituirEnReceta([ing], [], esPorVoz);
          return;
        }
        if (respuesta?.clase === 'otro') {
          decirPregunta(`Dime qué tienes en lugar de ${ing}.`, {}, esPorVoz, `Por ejemplo: "clavo de olor" o "vainilla".`);
          return;
        }
        if (respuesta?.clase === 'afirmar') {
          if (ya.length > 0) {
            sustituirEnReceta([ing], [ya[0]], esPorVoz);
            return;
          }
          await ofrecerSustitutos(ing, esPorVoz);
          return;
        }
        if (respuesta?.clase === 'ideas') {
          if (ya.length > 0) {
            decirPregunta(
              `Toca una de las opciones para reemplazar ${ing}.`,
              {},
              esPorVoz,
              `Por ejemplo, escribe "${ya[0]}" o toca el chip.`
            );
            setChips([
              ...ya.map((s, i) => ({ texto: textoChip(s), color: [colors.magic, colors.accent, colors.primaryLight][i % 3], mensaje: s })),
              { texto: textoChip('Quitarlo'), color: colors.accent, mensaje: 'Quitarlo' },
            ]);
            return;
          }
          await ofrecerSustitutos(ing, esPorVoz);
          return;
        }
        if (aplicarSustitutosDichos(limpio, esPorVoz)) return;
        decirPregunta(
          `Dime con qué reemplazo ${ing}.`,
          {},
          esPorVoz,
          `Por ejemplo: "clavo de olor", o toca "Sugerir sustituto".`
        );
        setChips([
          ...ya.map((s, i) => ({ texto: textoChip(s), color: [colors.magic, colors.accent, colors.primaryLight][i % 3], mensaje: s })),
          { texto: textoChip('Sugerir sustituto'), color: colors.magic, mensaje: 'Sugerir sustituto' },
          { texto: textoChip('Quitarlo'), color: colors.accent, mensaje: 'Quitarlo' },
        ]);
        return;
      }

      if (ctx.receta && RE_HABLA_CAMBIO.test(limpio) && !/^\s*(hola,?\s*)?(solo\s+)?(tengo|me quedan|me sobran|hay)\b/i.test(limpio)) {
        const mencionado = resolverIngredienteDeReceta(limpio) ?? ctx.pendiente?.ingrediente;
        if (mencionado) {
          if (esPedidoIdeas(limpio)) {
            ctx.pendiente = nuevoTema('sustituto_de', { ingrediente: mencionado });
            await ofrecerSustitutos(mencionado, esPorVoz);
            return;
          }
          preguntarQuitarOSustituir(mencionado, esPorVoz);
          return;
        }
        ctx.pendiente = nuevoTema('ingrediente_a_cambiar');
        decirPregunta('Claro. ¿Qué ingrediente quieres cambiar?', {}, esPorVoz, 'Toca un chip de la receta o escribe el nombre, por ejemplo "canela".');
        setChips(chipsDeIngredientesReceta());
        return;
      }

      // "Tengo pollo y arroz" o una lista suelta ("vainilla, azúcar, clavo"): aquí mismo, sin la IA.
      if (!/\b(no|sin|sino)\b/i.test(limpio)) {
        const ing = ingredientesDe(limpio, catalogoActual());
        if (ing.length > 0) {
          ctx.ingredientes = ing;
          recordarBuscaDulce(ing, limpio);
          ctx.excluidos = ctx.excluidos.filter((e) => !ing.some((i) => mismoIngrediente(e, i)));
          ctx.mostradas.clear();
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        }
      }

      // 2) El chatbot entiende el resto (ingredientes, cambios, charla).
      const historial = [...mensajesRef.current, { id: 'u', esUsuario: true, texto: limpio }];
      const a = await preguntarAlServidor(historial, contextoParaServidor(), setEsperaChef);

      if (!esAccionChat(a)) {
        if (a === 'sin_internet') {
          decir('Parece que no hay internet. Revisa tu conexión e inténtalo de nuevo.', {}, esPorVoz);
          return;
        }
        if (a === 'servidor_lento') {
          decir('El chef está tardando más de lo normal. Inténtalo otra vez en un momento.', {}, esPorVoz);
          return;
        }
        // Plan B: el flujo local de sustitución ya se resolvió arriba; aquí solo recetas o un empujón amable.
        if (ctx.receta && RE_HABLA_CAMBIO.test(limpio)) {
          const mencionado = resolverIngredienteDeReceta(limpio) ?? ctx.pendiente?.ingrediente;
          if (mencionado) {
            await ofrecerSustitutos(mencionado, esPorVoz, false);
            return;
          }
          ctx.pendiente = nuevoTema('ingrediente_a_cambiar');
          decir('Claro. ¿Qué ingrediente quieres cambiar?', {}, esPorVoz);
          setChips(chipsDeIngredientesReceta());
          return;
        }
        const ing = ingredientesDe(limpio, catalogoActual());
        if (ing.length > 0) {
          ctx.ingredientes = ing;
          recordarBuscaDulce(ing, limpio);
          ctx.mostradas.clear();
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        }
        if (ctx.receta) {
          decir('Dime si quieres cambiar un ingrediente, ver otra receta o enviar esto a tu lista.', {}, esPorVoz);
          setChips(chipsDeReceta());
          return;
        }
        ctx.pendiente = nuevoTema('ingredientes_nevera');
        decirPregunta('Ahora mismo no puedo pensar muy bien. Dime tus ingredientes así: "tengo pollo, arroz y zanahoria" y te busco una receta.', {}, esPorVoz, 'Por ejemplo: "pollo, arroz y zanahoria".');
        return;
      }

      // Si hay tema pendiente y el modelo se fue a buscar receta, es un reemplazo, no una receta nueva.
      if (ctx.pendiente?.tipo === 'sustituto_de' && ctx.pendiente.ingrediente && a.accion === 'buscar_receta') {
        a.accion = 'cambiar_ingrediente';
        a.excluir = a.excluir.length ? a.excluir : [ctx.pendiente.ingrediente];
      }

      // Si el modelo se equivocó y dejó una frase tipo "tengo pollo y arroz" como charla, igual se busca la receta.
      if (a.accion === 'ninguna' && !ctx.pendiente && !ctx.receta) {
        const ing = ingredientesDe(limpio, catalogoActual());
        if (ing.length > 0) {
          ctx.ingredientes = ing;
          recordarBuscaDulce(ing, limpio);
          ctx.mostradas.clear();
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        }
      }

      switch (a.accion) {
        case 'buscar_receta':
          ctx.ingredientes = a.ingredientes.length ? a.ingredientes : ctx.ingredientes;
          recordarBuscaDulce(ctx.ingredientes, limpio);
          ctx.excluidos = ctx.excluidos.filter((e) => !ctx.ingredientes.some((i) => mismoIngrediente(e, i)));
          ctx.mostradas.clear();
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        case 'otra_receta':
          ctx.pendiente = null;
          return await proponer(esPorVoz);
        case 'sugerir_sustituto': {
          const ing = a.excluir[0] ?? ctx.pendiente?.ingrediente ?? resolverIngredienteDeReceta(limpio);
          const bruto = a.ingredientes.length ? a.ingredientes : a.sugerencias;
          const sugerencias = filtrarSugerencias(bruto);
          if (!ing) {
            ctx.pendiente = nuevoTema('ingrediente_a_cambiar');
            decir('Claro. ¿Qué ingrediente quieres cambiar?', {}, esPorVoz);
            setChips(chipsDeIngredientesReceta());
            return;
          }
          if (sugerencias.length === 0) {
            await ofrecerSustitutos(ing, esPorVoz, false);
            return;
          }
          mostrarSugerencias(ing, sugerencias, esPorVoz);
          return;
        }
        case 'cambiar_ingrediente': {
          // Solo vale lo que el usuario dijo en ESTE mensaje: el modelo a veces mezcla ingredientes de mensajes anteriores.
          // Si hay un tema pendiente, el ingrediente a quitar ya se eligió y no tiene que repetirlo.
          const texto = limpio.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const dicho = (x: string) => {
            const k = claveIng(x);
            return k.length > 0 && texto.includes(k);
          };
          const hayPendiente = !!ctx.pendiente?.ingrediente;
          const sacar = hayPendiente
            ? (a.excluir.filter(dicho).length ? a.excluir.filter(dicho) : [ctx.pendiente!.ingrediente!])
            : a.excluir.filter(dicho);
          const poner = (hayPendiente ? a.ingredientes : a.ingredientes.filter(dicho)).filter((x) => !sacar.some((s) => mismoIngrediente(s, x)));
          const fuera = new Set(sacar);
          ctx.excluidos = [...ctx.excluidos.filter((e) => !poner.some((n) => mismoIngrediente(e, n))), ...sacar.filter((x) => !ctx.excluidos.includes(x))];
          ctx.ingredientes = [...ctx.ingredientes.filter((i) => !fuera.has(i)), ...poner.filter((i) => !ctx.ingredientes.includes(i))];
          if (ctx.receta && sacar.length > 0) {
            // Si lo que falta le da nombre a la receta (pollo en "Arroz con pollo"), no se "cambia": se busca otra receta.
            const nombreReceta = claveIng(ctx.receta.nombre);
            const daNombre = sacar.some((x) => nombreReceta.includes(claveIng(x)));
            if (!daNombre) return sustituirEnReceta(sacar, poner, esPorVoz);
            ctx.pendiente = null;
            decir(`Sin ${unir(sacar)} esa receta no funciona, te busco otra opción.`, {}, esPorVoz);
          } else if (ctx.receta && poner.length > 0 && sacar.length === 0) {
            decir(`Anotado, tomo en cuenta que tienes ${unir(poner)}.`, {}, esPorVoz);
            ctx.pendiente = null;
          }
          if (ctx.ingredientes.length === 0) {
            if (ctx.receta) {
              decir('Dime qué ingrediente quieres cambiar o qué tienes en su lugar.', {}, esPorVoz);
              setChips(chipsDeReceta());
              return;
            }
            ctx.pendiente = nuevoTema('ingredientes_nevera');
            decirPregunta('Cuéntame qué ingredientes sí tienes y te busco una receta.', {}, esPorVoz, 'Por ejemplo: "pollo, arroz y zanahoria".');
            setChips(chipsIniciales());
            return;
          }
          return await proponer(esPorVoz);
        }
        case 'porciones':
          if (a.porciones) return ajustarPorciones(a.porciones, esPorVoz);
          ctx.pendiente = nuevoTema('porciones');
          decirPregunta('¿Para cuántas personas la quieres?', {}, esPorVoz, 'Por ejemplo: "para 4".');
          return;
        case 'enviar_lista':
          return await enviarALaLista(esPorVoz);
        default: {
          const fallback = ctx.receta
            ? 'Dime si quieres cambiar un ingrediente, ver otra receta o enviar esto a tu lista.'
            : 'Cuéntame qué ingredientes tienes y te armo una receta.';
          if (!ctx.receta && !ctx.pendiente) ctx.pendiente = nuevoTema('ingredientes_nevera');
          decir(a.texto || fallback, {}, esPorVoz);
          if (ctx.receta) setChips(chipsDeReceta());
          else setChips(chipsIniciales());
        }
      }
    } finally {
      cargandoRef.current = false;
      setCargando(false);
      // Los botones nunca se quedan sin aparecer: si ninguna rama puso otros, vuelven los que tocan.
      setChips((prev) => (prev.length > 0 ? prev : ctx.receta ? chipsDeReceta() : chipsIniciales()));
    }
  }

  const chipsIniciales = (): Chip[] => [
    { texto: textoChip('Tengo pollo y arroz'), color: colors.magic, mensaje: 'Tengo pollo y arroz' },
    { texto: textoChip('Algo rápido'), color: colors.accent, mensaje: 'Quiero algo rápido para cocinar hoy' },
    { texto: textoChip('Un postre'), color: colors.primaryLight, mensaje: 'Quiero un postre' },
  ];

  enviarRef.current = enviar;

  useEffect(() => {
    despertarChat();
    despertarServidor();
    cargarCatalogoIngredientes().catch(() => undefined);
    if (!leerSesionChat<FotoSesion>()) setChips(chipsIniciales());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    guardarSesionChat({
      mensajes,
      chips,
      idSeq: idRef.current,
      ctx: { ...ctx, mostradas: Array.from(ctx.mostradas) },
    });
  }, [mensajes, chips, ctx]);

  function nuevaConversacion() {
    toque();
    guardarSesionChat(null);
    idRef.current = 1;
    ctx.ingredientes = [];
    ctx.excluidos = [];
    ctx.resultados = [];
    ctx.mostradas = new Set();
    ctx.receta = null;
    ctx.personas = PORCIONES_BASE;
    ctx.pendiente = null;
    ctx.cambios = [];
    ctx.detalleOriginal = [];
    ctx.etiquetas = [];
    ctx.idsPorClave = {};
    ctx.ultimaPregunta = null;
    ctx.propuestaDebil = null;
    ctx.avisoSoloChat = false;
    ctx.buscaDulce = null;
    setMensajes([{ id: '0', esUsuario: false, texto: SALUDO }]);
    setChips(chipsIniciales());
    setTexto('');
    setEsperaChef(null);
  }

  const estado = esperaChef ?? (escuchando ? 'Escuchando...' : hablando ? 'Hablando...' : cargando ? 'Pensando...' : modoVoz ? 'Modo voz activo' : 'En línea');

  const verReceta = (r: TarjetaChat) => {
    toque();
    router.push({
      pathname: '/receta/[id]',
      params: { id: String(r.id), nombre: r.nombre, portada: r.portada ?? '', minutos: r.minutos ? String(r.minutos) : '' },
    });
  };

  return (
    <KeyboardAvoidingView style={st.pantalla} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Cabecera rosadita con esquinas redondeadas abajo */}
      <View style={[st.cabecera, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => { toque(); router.back(); }} style={st.atras} hitSlop={8} accessibilityLabel="Volver">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <View style={st.avatar}>
          <Ionicons name="restaurant" size={22} color={colors.text} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.nombre}>Chef Cookly</Text>
          <View style={st.estadoFila}>
            <View style={st.estadoPunto} />
            <Text style={st.estadoTexto}>{estado}</Text>
          </View>
        </View>
        <Pressable
          onPress={nuevaConversacion}
          style={st.atras}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Nueva conversación"
        >
          <Ionicons name="add" size={22} color={colors.text} />
        </Pressable>
      </View>

      <FlatList
        ref={lista}
        data={mensajes}
        keyExtractor={(m) => m.id}
        contentContainerStyle={st.lista}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={bajar}
        renderItem={({ item }) => (
          <EntradaSuave distancia={8} style={item.receta || item.lista || item.ingredientes ? { alignSelf: 'flex-start', width: '88%' } : { alignSelf: item.esUsuario ? 'flex-end' : 'flex-start', maxWidth: '86%' }}>
            {item.ingredientes ? (
              <View style={st.tarjetaIng}>
                <Text style={st.tarjetaNombre}>{item.ingredientes.titulo}</Text>
                {item.ingredientes.lineas.map((l, i) => (
                  <Text
                    key={`${l.texto}-${i}`}
                    style={[
                      st.lineaIng,
                      l.estado === 'quitado' && st.lineaIngQuitado,
                      (l.estado === 'nuevo' || l.estado === 'cambiado') && st.lineaIngCambio,
                    ]}
                  >
                    {l.estado === 'cambiado' && l.extra ? `• ${l.extra}` : `• ${l.texto}`}
                  </Text>
                ))}
              </View>
            ) : item.lista ? (
              <View style={st.tarjetaLista} accessibilityRole="summary">
                <Text style={st.tarjetaNombre}>Ya está en tu lista</Text>
                <Text style={st.tarjetaMeta}>Ingredientes de {item.lista.nombre} para {item.lista.personas} {item.lista.personas === 1 ? 'persona' : 'personas'}.</Text>
                <Pressable
                  onPress={() => { toque(); router.push(`/lista-compra/${item.lista!.id}`); }}
                  style={({ pressed }) => [st.verReceta, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Ver mi lista"
                >
                  <Text style={st.verRecetaTexto}>Ver mi lista</Text>
                </Pressable>
              </View>
            ) : item.receta ? (
              <View style={st.tarjetaReceta}>
                <ImagenReceta uri={item.receta.portada} ancho={240} tamanoIcono={26} style={st.tarjetaFoto} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.tarjetaNombre} numberOfLines={2}>{item.receta.nombre}</Text>
                  <Text style={st.tarjetaMeta}>
                    {[item.receta.minutos ? `${item.receta.minutos} min` : null, item.receta.pasos ? `${item.receta.pasos} pasos` : null].filter(Boolean).join(' · ')}
                  </Text>
                  <Pressable onPress={() => verReceta(item.receta!)} style={({ pressed }) => [st.verReceta, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`Ver receta ${item.receta.nombre}`}>
                    <Text style={st.verRecetaTexto}>Ver receta</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={[st.burbuja, item.esUsuario ? st.burbujaUsuario : st.burbujaBot]}>
                <TextoConNegrita
                  texto={item.texto ?? ''}
                  estilo={item.esUsuario ? st.textoUsuario : st.textoBot}
                  estiloNegrita={{ fontFamily: fonts.bodyBold }}
                />
              </View>
            )}
          </EntradaSuave>
        )}
        ListFooterComponent={cargando ? <Escribiendo /> : undefined}
      />

      {chips.length > 0 && !cargando ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={st.chips}
        >
          {chips.map((c, i) => (
            <Pressable
              key={`${c.texto}-${i}`}
              onPress={() => {
                if (c.irA) {
                  toque();
                  router.push(c.irA as `/lista-compra/${string}`);
                  return;
                }
                if (cargandoRef.current) return;
                seleccion();
                enviarRef.current(c.mensaje ?? c.texto);
              }}
              style={({ pressed }) => [st.chip, { backgroundColor: c.color }, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel={c.texto}
            >
              <Text style={st.chipTexto} numberOfLines={1}>
                {c.texto}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View ref={barraRef} collapsable={false} style={[st.barra, { paddingBottom: tecladoAbierto ? 10 : insets.bottom + 12, marginBottom: margenBarra }]}>
        <View style={st.entrada}>
          <Pressable onPress={manejarToqueMicrofono} style={[st.micro, (escuchando || modoVoz) && st.microActivo]} hitSlop={6} accessibilityLabel="Hablar">
            <Ionicons name={modoVoz ? 'mic' : 'mic-outline'} size={20} color={escuchando || modoVoz ? colors.white : colors.primary} />
          </Pressable>
          <TextInput
            style={st.input}
            placeholder={escuchando ? 'Escuchando...' : 'Escribe tu mensaje...'}
            placeholderTextColor={colors.textMuted}
            value={texto}
            onChangeText={setTexto}
            editable={!modoVoz}
            onSubmitEditing={() => enviarRef.current(texto)}
            returnKeyType="send"
          />
          <Pressable onPress={() => { toque(); enviarRef.current(texto); }} style={st.enviar} accessibilityRole="button" accessibilityLabel="Enviar">
            <Ionicons name="paper-plane" size={18} color={colors.white} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.background },
  cabecera: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 22,
    backgroundColor: colors.primaryLight, borderBottomLeftRadius: 36, borderBottomRightRadius: 36,
  },
  atras: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  avatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  nombre: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
  estadoFila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  estadoPunto: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2E8B57' },
  estadoTexto: { fontFamily: fonts.bodyBold, fontSize: 13, color: '#2E8B57' },

  lista: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12, gap: 12 },
  burbuja: { paddingHorizontal: 16, paddingVertical: 14, borderRadius: 24 },
  burbujaBot: { backgroundColor: colors.primaryLight, borderBottomLeftRadius: 8, alignSelf: 'flex-start' },
  burbujaUsuario: {
    backgroundColor: colors.primary, borderBottomRightRadius: 8,
    shadowColor: colors.primary, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4,
  },
  textoBot: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  textoUsuario: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 22, color: colors.white },
  punto: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },

  tarjetaReceta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFE9A8', borderRadius: 24, padding: 12 },
  tarjetaFoto: { width: 68, height: 68, borderRadius: 16 },
  tarjetaNombre: { fontFamily: fonts.heading, fontSize: 16, color: colors.text },
  tarjetaMeta: { fontFamily: fonts.body, fontSize: 13, color: '#6B5360', marginTop: 1 },
  verReceta: { alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, marginTop: 8 },
  verRecetaTexto: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.white },

  chips: { flexDirection: 'row', flexGrow: 0, paddingHorizontal: 20, paddingVertical: 8, paddingRight: 28, gap: 8, alignItems: 'center' },
  chip: { borderRadius: 999, paddingHorizontal: 14, minHeight: 40, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  chipTexto: { fontFamily: fonts.bodyBold, fontSize: 13, lineHeight: 18, color: colors.text, includeFontPadding: false },
  tarjetaLista: { backgroundColor: colors.magic, borderRadius: 24, padding: 16, gap: 6, alignSelf: 'flex-start' },
  tarjetaIng: { backgroundColor: colors.white, borderRadius: 24, padding: 16, gap: 6, borderWidth: 1, borderColor: colors.border },
  lineaIng: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text },
  lineaIngCambio: { fontFamily: fonts.bodyBold, color: colors.primaryDark },
  lineaIngQuitado: { textDecorationLine: 'line-through', color: colors.textMuted },

  barra: { paddingHorizontal: 16, paddingTop: 6 },
  entrada: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: 999,
    paddingLeft: 8, paddingRight: 6, paddingVertical: 6, borderWidth: 1, borderColor: colors.primaryLight,
    shadowColor: colors.text, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  micro: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  microActivo: { backgroundColor: colors.primary },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.text, paddingVertical: 8 },
  enviar: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});