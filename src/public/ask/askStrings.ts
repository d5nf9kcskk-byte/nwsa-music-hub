/**
 * The words on the Ask screen (#ask), English and Spanish. They live here and
 * not in src/shared/translations.ts because that table ships to every org,
 * and a personnel build (AISO) has no Ask: nothing here may reach it.
 *
 * Informal "tú", and Miami music-program words, as in translations.ts.
 * No DOM, so askLogic.selfcheck.ts can load it in plain Node.
 */
import type { AskIntent } from '../../shared/ask/corpus.ts';
import type { AskPageId } from '../../shared/ask/answer.ts';
// On the screen before this file is: the panel is still on its way.
import { ASK_LOOKING } from './askEntry.ts';

export type AskLang = 'en' | 'es';
interface Said { en: string; es: string }

export const ASK_STRINGS = {
  tryAsking: { en: 'Try asking', es: 'Prueba a preguntar' },
  looking: ASK_LOOKING,
  offline: { en: 'No connection. Here is the last page you had open.', es: 'No hay conexión. Aquí está la última página que tenías abierta.' },
  backToPage: { en: 'Go back to the page', es: 'Volver a la página' },
  notUnderstood: { en: 'I do not have an answer for that.', es: 'No tengo una respuesta para eso.' },
  didYouMean: { en: 'Did you mean this?', es: '¿Quisiste decir esto?' },
  alsoMatching: { en: 'Also matching your words', es: 'También coincide con tus palabras' },
  forName: { en: 'For {name}', es: 'Para {name}' },
  forEveryone: { en: 'For everyone', es: 'Para todos' },
  and: { en: 'and', es: 'y' },
  notYou: { en: 'Not you?', es: '¿No eres tú?' },
  askOnce: { en: 'Ask as someone else, just this once', es: 'Preguntar como otra persona, solo esta vez' },
  askOnceHint: { en: 'This does not change who is saved on this device.', es: 'Esto no cambia quién está guardado en este dispositivo.' },
  forget: { en: 'Stop remembering {name} on this device', es: 'Dejar de recordar a {name} en este dispositivo' },
  backTo: { en: 'Back to {name}', es: 'Volver a {name}' },
  keep: { en: 'Keep it as it is', es: 'Dejarlo como está' },
  whoAsking: { en: 'Who is asking?', es: '¿Quién pregunta?' },
  whoHint: { en: 'Find your name and the Hub will remember you on this device.', es: 'Busca tu nombre y el Hub te recordará en este dispositivo.' },
  whichGroup: { en: 'Or which group?', es: '¿O qué ensamble?' },
  justVisiting: { en: 'Just visiting: show the next concert', es: 'Solo estoy de visita: ver el próximo concierto' },
  yesMe: { en: 'Yes', es: 'Sí' },
  preparingFor: { en: 'Preparing for', es: 'Preparando para' },
  showAll: { en: 'Show all {n}', es: 'Ver los {n}' },
  due: { en: 'Due {date}', es: 'Entrega: {date}' },
  concertTally: { en: 'Concert count, on {name}’s page', es: 'Cuenta de conciertos, en la página de {name}' },
  studentPage: { en: '{name}’s schedule', es: 'Horario de {name}' },
  campusMap: { en: 'See it on the campus map', es: 'Verlo en el mapa del campus' },
  seatingChart: { en: 'Seating chart', es: 'Plano de asientos' },
} as const satisfies Record<string, Said>;

export function askText(lang: AskLang, key: keyof typeof ASK_STRINGS, params: Record<string, string | number> = {}): string {
  return ASK_STRINGS[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

/** Pages a card can link to, by the menu's own translation key. The two that
 *  are a student's own page are named by the screen. */
export const ASK_PAGE_KEYS: Record<Exclude<AskPageId, 'concertTally' | 'mySchedule'>, string> = {
  absence: 'nav.absence', assignments: 'nav.assignments', checkin: 'nav.checkin', calendar: 'nav.calendar',
  copies: 'nav.copies', start: 'nav.startHere', glossary: 'nav.startHere', lookup: 'home.findMySchedule',
  documents: 'nav.documents', forms: 'nav.signups', announcements: 'nav.announcements', concerts: 'nav.concerts',
  requiredConcerts: 'nav.requiredConcerts', contact: 'nav.contact',
};

/**
 * A question put back in plain words: "What do I have" + "tomorrow" + "?".
 * It labels every chip and says, above an answer, what was understood. `{w}`
 * is where the day goes and `{t}` the thing asked about; where there is no
 * `{t}`, the thing goes in front ("Symphony Orchestra: What do I have today?").
 */
export const ASK_QUESTIONS: Partial<Record<AskIntent, Said>> = {
  myDay: { en: 'What do I have{w}?', es: '¿Qué tengo{w}?' },
  playing: { en: 'What am I rehearsing{w}?', es: '¿Qué ensayamos{w}?' },
  where: { en: 'Which room are we in{w}?', es: '¿Dónde es el ensayo{w}?' },
  cancelled: { en: 'Did anything change{w}?', es: '¿Hay cambios{w}?' },
  lesson: { en: 'When is my lesson{w}?', es: '¿Cuándo es mi clase particular{w}?' },
  due: { en: 'What is due{w}?', es: '¿Qué tengo que entregar{w}?' },
  seat: { en: 'Where do I sit?', es: '¿Dónde me siento?' },
  parts: { en: 'Where is my music?', es: '¿Dónde está mi música?' },
  forms: { en: 'What forms do I need?', es: '¿Qué formularios necesito?' },
  concert: { en: 'When is the concert{w}?', es: '¿Cuándo es el concierto{w}?' },
  callTime: { en: 'When is call time{w}?', es: '¿A qué hora hay que llegar{w}?' },
  dress: { en: 'What do I wear{w}?', es: '¿Qué me pongo{w}?' },
  pickup: { en: 'When is pickup{w}?', es: '¿A qué hora es la recogida{w}?' },
  required: { en: 'Which concerts are required{w}?', es: '¿Qué conciertos son obligatorios{w}?' },
  noSchool: { en: 'Is there school{w}?', es: '¿Hay clases{w}?' },
  group: { en: 'About {t}', es: 'Sobre {t}' },
  piece: { en: 'About {t}', es: 'Sobre {t}' },
  news: { en: 'Any announcements?', es: '¿Hay anuncios?' },
  documents: { en: 'Where are the documents?', es: '¿Dónde están los documentos?' },
  howAbsence: { en: 'How do I report an absence?', es: '¿Cómo reporto una ausencia?' },
  howSubmit: { en: 'How do I turn in my playing exam?', es: '¿Cómo entrego mi examen?' },
  howCheckin: { en: 'How do I check in?', es: '¿Cómo registro mi llegada?' },
  howCalendar: { en: 'How do I add this to my calendar?', es: '¿Cómo pongo esto en mi calendario?' },
  howCopy: { en: 'I need another copy of my music', es: 'Necesito otra copia de mi música' },
  howAlerts: { en: 'How do I get alerts?', es: '¿Cómo recibo alertas?' },
  howFindMe: { en: 'How do I find my schedule?', es: '¿Cómo encuentro mi horario?' },
  glossary: { en: 'What does “{t}” mean?', es: '¿Qué significa “{t}”?' },
  parking: { en: 'Where do we park?', es: '¿Dónde nos estacionamos?' },
  tickets: { en: 'Do we need tickets?', es: '¿Necesitamos boletos?' },
  bring: { en: 'What do I bring?', es: '¿Qué llevo?' },
  duration: { en: 'How long is the concert?', es: '¿Cuánto dura el concierto?' },
  whoStaff: { en: 'Who is my {t}?', es: '¿Quién es mi {t}?' },
  contactStaff: { en: 'How do I contact the office?', es: '¿Cómo me comunico con la oficina?' },
};

/** The day, as it goes into a question above. */
export const ASK_WHEN: Record<'today' | 'tonight' | 'tomorrow' | 'thisWeek' | 'nextWeek' | 'weekend', Said> = {
  today: { en: ' today', es: ' hoy' },
  tonight: { en: ' tonight', es: ' esta noche' },
  tomorrow: { en: ' tomorrow', es: ' mañana' },
  thisWeek: { en: ' this week', es: ' esta semana' },
  nextWeek: { en: ' next week', es: ' la próxima semana' },
  weekend: { en: ' this weekend', es: ' este fin de semana' },
};
/** "The next one", for the questions where it reads differently. */
export const ASK_NEXT: Partial<Record<AskIntent, Said>> = {
  myDay: { en: 'What do I have next?', es: '¿Qué tengo después?' },
  where: { en: 'Which room are we in next?', es: '¿Dónde es lo próximo?' },
  playing: { en: 'What am I playing at the next concert?', es: '¿Qué tocamos en el próximo concierto?' },
  concert: { en: 'When is the next concert?', es: '¿Cuándo es el próximo concierto?' },
  callTime: { en: 'When is call time for the next concert?', es: '¿A qué hora hay que llegar al próximo concierto?' },
  dress: { en: 'What do I wear to the next concert?', es: '¿Qué me pongo para el próximo concierto?' },
  pickup: { en: 'When is pickup after the next concert?', es: '¿A qué hora es la recogida del próximo concierto?' },
  required: { en: 'Is the next concert required?', es: '¿El próximo concierto es obligatorio?' },
  noSchool: { en: 'When is the next day off?', es: '¿Cuándo es el próximo día sin clases?' },
  cancelled: { en: 'Is the next one still on?', es: '¿Sigue en pie lo próximo?' },
};
/** The questions the parser reads about "the concert" or "the winter concert",
 *  a word and not a record, said as somebody would say them. */
export const ASK_OF_WORD: Partial<Record<AskIntent, Said>> = {
  cancelled: { en: 'Is the {t} cancelled{w}?', es: '¿Se canceló el {t}{w}?' },
  concert: { en: 'When is the {t} concert?', es: '¿Cuándo es el concierto de {t}?' },
};
/** The questions that mean "the next one" when no day is said (answer.ts:
 *  `window` and the concert program). Left out: `concert` and `required`,
 *  where no day means all of them. */
export const ASK_BARE_IS_NEXT: ReadonlySet<AskIntent> = new Set(['myDay', 'where', 'playing', 'callTime', 'dress', 'pickup', 'noSchool', 'cancelled']);
/** The parser's own words for a thing ("sectional"), said in Spanish. A word
 *  that is not here is printed as the parser spells it. */
export const ASK_WORDS_ES: Record<string, string> = {
  sectional: 'seccional', sectionals: 'seccionales', masterclass: 'clase magistral',
  'playing exam': 'examen de instrumento', exam: 'examen', test: 'examen', quiz: 'examen corto',
  winter: 'invierno', spring: 'primavera', fall: 'otoño', autumn: 'otoño', summer: 'verano',
  holiday: 'fiestas', christmas: 'Navidad', thanksgiving: 'Acción de Gracias',
  'study guide': 'guía de estudio', scales: 'escalas',
  teacher: 'maestro', conductor: 'director', director: 'director',
  concert: 'concierto', show: 'concierto', performance: 'concierto', recital: 'recital',
  otono: 'otoño', navidad: 'Navidad',
};
/** The same the other way: a question typed in Spanish on an English page. */
export const ASK_WORDS_EN: Record<string, string> = {
  invierno: 'winter', primavera: 'spring', otono: 'fall', verano: 'summer', fiestas: 'holiday', navidad: 'Christmas', christmas: 'Christmas',
  concierto: 'concert', seccional: 'sectional', examen: 'exam', vacaciones: 'break',
  maestro: 'teacher', maestra: 'teacher', profesor: 'teacher', profesora: 'teacher',
};
/** What is asked about the music of one concert, by name. */
export const ASK_PROGRAM: Said = { en: 'What am I playing?', es: '¿Qué tocamos?' };
/** `{t}` when nothing was named. */
export const ASK_NO_THING: Said = { en: 'teacher', es: 'maestro' };
