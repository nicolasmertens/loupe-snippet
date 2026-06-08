// i18n string table for the Loupe widget.
// `en` is the guaranteed-complete source of truth; all other locales are
// merged on top and fall back to `en` for any missing key at runtime.

export type LoupeLocale = 'en' | 'de' | 'es' | 'fr' | 'pt';

export interface LoupeStrings {
  triggerLabel: string;
  panelTitle: string;
  youPointedAt: string;
  feedbackType: string;
  typeBug: string;
  typeIdea: string;
  typeQuestion: string;
  placeholder: string;
  screenshotBtn: string;
  screenshotCaptured: string;
  submitBtn: string;
  poweredBy: string;
  bannerDefault: string;
  bannerKeyboard: string;
  emptyElement: string;
  requesting: string;
  screenshotOk: string;
  screenshotErr: string;
  aiDraftBtn: string;
  drafting: string;
  aiDraftAdded: string;
  aiNotEnabled: string;
  noDraft: string;
  noteRequired: string;
  creating: string;
  doneBtn: string;
  failed: string;
  selfHostLink: string;
  screenshotRemove: string;
  screenshotRetake: string;
  annotationClear: string;
  annotationHint: string;
}

export const STRINGS: Record<LoupeLocale, LoupeStrings> = {
  en: {
    triggerLabel: 'Inspect & give feedback',
    panelTitle: 'Leave a note',
    youPointedAt: 'You pointed at:',
    feedbackType: 'Feedback type',
    typeBug: '🐞 Bug',
    typeIdea: '💡 Idea',
    typeQuestion: '❓ Question',
    placeholder: 'Describe what you want changed or ask a question…',
    screenshotBtn: '📷 Screenshot',
    screenshotCaptured: '✓ Screenshot',
    submitBtn: 'Create GitHub issue',
    poweredBy: 'Powered by',
    bannerDefault: 'Click any element to inspect · Esc to cancel',
    bannerKeyboard:
      'Click any element to inspect · ↑/↓ to select parent/child · Esc to cancel',
    emptyElement: '(empty element)',
    requesting: 'Requesting screen capture…',
    screenshotOk: 'Screenshot captured.',
    screenshotErr: 'Screenshot unavailable or cancelled.',
    aiDraftBtn: '✨ AI draft',
    drafting: 'Drafting with AI…',
    aiDraftAdded: 'AI draft added — edit before submitting.',
    aiNotEnabled: 'AI drafting is not enabled on this endpoint.',
    noDraft: 'No draft returned.',
    noteRequired: 'Please write a note first.',
    creating: 'Creating issue…',
    doneBtn: 'Done ✓',
    failed: 'Failed to create issue.',
    selfHostLink: 'Read the self-host guide →',
    screenshotRemove: 'Remove',
    screenshotRetake: 'Retake',
    annotationClear: 'Clear marks',
    annotationHint: 'Drag to highlight',
  },

  de: {
    triggerLabel: 'Inspizieren & Feedback geben',
    panelTitle: 'Notiz hinterlassen',
    youPointedAt: 'Sie haben ausgewählt:',
    feedbackType: 'Feedback-Typ',
    typeBug: '🐞 Fehler',
    typeIdea: '💡 Idee',
    typeQuestion: '❓ Frage',
    placeholder:
      'Beschreiben Sie, was geändert werden soll, oder stellen Sie eine Frage…',
    screenshotBtn: '📷 Screenshot',
    screenshotCaptured: '✓ Screenshot',
    submitBtn: 'GitHub-Issue erstellen',
    poweredBy: 'Bereitgestellt von',
    bannerDefault: 'Element anklicken zum Untersuchen · Esc zum Abbrechen',
    bannerKeyboard:
      'Element anklicken · ↑/↓ für Elternteil/Kind · Esc zum Abbrechen',
    emptyElement: '(leeres Element)',
    requesting: 'Bildschirmaufnahme wird angefordert…',
    screenshotOk: 'Screenshot aufgenommen.',
    screenshotErr: 'Screenshot nicht verfügbar oder abgebrochen.',
    aiDraftBtn: '✨ KI-Entwurf',
    drafting: 'KI erstellt Entwurf…',
    aiDraftAdded: 'KI-Entwurf hinzugefügt – vor dem Absenden bearbeiten.',
    aiNotEnabled: 'KI-Entwurf an diesem Endpunkt nicht aktiviert.',
    noDraft: 'Kein Entwurf zurückgegeben.',
    noteRequired: 'Bitte erst eine Notiz schreiben.',
    creating: 'Issue wird erstellt…',
    doneBtn: 'Fertig ✓',
    failed: 'Issue konnte nicht erstellt werden.',
    selfHostLink: 'Self-Hosting-Anleitung lesen →',
    screenshotRemove: 'Entfernen',
    screenshotRetake: 'Wiederholen',
    annotationClear: 'Markierungen löschen',
    annotationHint: 'Ziehen zum Markieren',
  },

  es: {
    triggerLabel: 'Inspeccionar y dar retroalimentación',
    panelTitle: 'Dejar una nota',
    youPointedAt: 'Seleccionaste:',
    feedbackType: 'Tipo de comentario',
    typeBug: '🐞 Error',
    typeIdea: '💡 Idea',
    typeQuestion: '❓ Pregunta',
    placeholder: 'Describe lo que quieres cambiar o haz una pregunta…',
    screenshotBtn: '📷 Captura',
    screenshotCaptured: '✓ Captura',
    submitBtn: 'Crear issue en GitHub',
    poweredBy: 'Desarrollado por',
    bannerDefault:
      'Haz clic en un elemento para inspeccionarlo · Esc para cancelar',
    bannerKeyboard:
      'Haz clic en un elemento · ↑/↓ para padre/hijo · Esc para cancelar',
    emptyElement: '(elemento vacío)',
    requesting: 'Solicitando captura de pantalla…',
    screenshotOk: 'Captura obtenida.',
    screenshotErr: 'Captura no disponible o cancelada.',
    aiDraftBtn: '✨ Borrador IA',
    drafting: 'Generando borrador con IA…',
    aiDraftAdded: 'Borrador de IA añadido — edita antes de enviar.',
    aiNotEnabled:
      'El borrador de IA no está habilitado en este punto de acceso.',
    noDraft: 'No se devolvió ningún borrador.',
    noteRequired: 'Por favor, escribe una nota primero.',
    creating: 'Creando issue…',
    doneBtn: 'Listo ✓',
    failed: 'No se pudo crear el issue.',
    selfHostLink: 'Leer la guía de auto-alojamiento →',
    screenshotRemove: 'Eliminar',
    screenshotRetake: 'Recapturar',
    annotationClear: 'Borrar marcas',
    annotationHint: 'Arrastrar para resaltar',
  },

  fr: {
    triggerLabel: 'Inspecter et donner un avis',
    panelTitle: 'Laisser une note',
    youPointedAt: 'Vous avez pointé :',
    feedbackType: 'Type de retour',
    typeBug: '🐞 Bug',
    typeIdea: '💡 Idée',
    typeQuestion: '❓ Question',
    placeholder:
      'Décrivez ce que vous souhaitez modifier ou posez une question…',
    screenshotBtn: '📷 Capture',
    screenshotCaptured: '✓ Capture',
    submitBtn: 'Créer une issue GitHub',
    poweredBy: 'Propulsé par',
    bannerDefault:
      "Cliquez sur un élément pour l'inspecter · Échap pour annuler",
    bannerKeyboard:
      "Cliquez sur un élément · ↑/↓ pour parent/enfant · Échap pour annuler",
    emptyElement: '(élément vide)',
    requesting: "Capture d'écran en cours…",
    screenshotOk: 'Capture effectuée.',
    screenshotErr: 'Capture indisponible ou annulée.',
    aiDraftBtn: '✨ Brouillon IA',
    drafting: "Rédaction par l'IA…",
    aiDraftAdded: "Brouillon IA ajouté — modifiez avant d'envoyer.",
    aiNotEnabled: "Le brouillon IA n'est pas activé sur ce serveur.",
    noDraft: 'Aucun brouillon retourné.',
    noteRequired: "Veuillez d'abord écrire une note.",
    creating: "Création de l'issue…",
    doneBtn: 'Terminé ✓',
    failed: "Impossible de créer l'issue.",
    selfHostLink: "Lire le guide d'auto-hébergement →",
    screenshotRemove: 'Supprimer',
    screenshotRetake: 'Recapturer',
    annotationClear: 'Effacer les annotations',
    annotationHint: 'Glisser pour surligner',
  },

  pt: {
    triggerLabel: 'Inspecionar e dar feedback',
    panelTitle: 'Deixar uma nota',
    youPointedAt: 'Você apontou para:',
    feedbackType: 'Tipo de feedback',
    typeBug: '🐞 Bug',
    typeIdea: '💡 Ideia',
    typeQuestion: '❓ Pergunta',
    placeholder: 'Descreva o que você quer mudar ou faça uma pergunta…',
    screenshotBtn: '📷 Captura',
    screenshotCaptured: '✓ Captura',
    submitBtn: 'Criar issue no GitHub',
    poweredBy: 'Desenvolvido por',
    bannerDefault: 'Clique em um elemento para inspecionar · Esc para cancelar',
    bannerKeyboard:
      'Clique em um elemento · ↑/↓ para pai/filho · Esc para cancelar',
    emptyElement: '(elemento vazio)',
    requesting: 'Solicitando captura de tela…',
    screenshotOk: 'Captura realizada.',
    screenshotErr: 'Captura indisponível ou cancelada.',
    aiDraftBtn: '✨ Rascunho IA',
    drafting: 'Gerando rascunho com IA…',
    aiDraftAdded: 'Rascunho de IA adicionado — edite antes de enviar.',
    aiNotEnabled: 'O rascunho de IA não está habilitado neste endpoint.',
    noDraft: 'Nenhum rascunho retornado.',
    noteRequired: 'Por favor, escreva uma nota primeiro.',
    creating: 'Criando issue…',
    doneBtn: 'Concluído ✓',
    failed: 'Falha ao criar issue.',
    selfHostLink: 'Leia o guia de auto-hospedagem →',
    screenshotRemove: 'Remover',
    screenshotRetake: 'Recapturar',
    annotationClear: 'Limpar marcações',
    annotationHint: 'Arraste para destacar',
  },
};

// Returns the string for `key` in `lang`, falling back to `en` for any
// unknown locale or missing key so the widget never shows a blank.
export function t(lang: string, key: keyof LoupeStrings): string {
  const locale: LoupeLocale = lang in STRINGS ? (lang as LoupeLocale) : 'en';
  const val = (STRINGS[locale] as unknown as Record<string, string>)[key as string];
  return val !== undefined ? val : STRINGS.en[key];
}
