function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🇳🇴 Flashcards')
    .addItem('Open Study Popup', 'openFlashcardDialog')
    .addItem('Sync Missing Words to Suggestion', 'syncMissingWordsToSuggestion')
    .addItem('Refresh Suggestion & Next Section', 'refreshSuggestionAndNextSection')
    .addToUi();
}

const createFlashcardTemplate_ = (isStandalone = false) => {
  const tpl = HtmlService.createTemplateFromFile('FlashcardUI');
  const state = getInitialFlashcardState();
  tpl.isStandalone = Boolean(isStandalone);
  tpl.initialStateJson = JSON.stringify(state).replace(/</g, '\\u003c');
  return tpl;
};

function openFlashcardDialog() {
  const html = createFlashcardTemplate_(false)
    .evaluate()
    .setWidth(600)
    .setHeight(800);
  SpreadsheetApp.getUi().showModalDialog(html, 'Norwegian Flashcards');
}

function showFlashcardSidebar() {
  openFlashcardDialog();
}

// Standalone Web App URL
function doGet() {
  return createFlashcardTemplate_(true)
    .evaluate()
    .setTitle('Norwegian Flashcards')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
