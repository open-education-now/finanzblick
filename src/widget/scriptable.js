// Widget für die iPhone-App „Scriptable“. Die App setzt NAME und FARBEN beim Kopieren davor.
// Gespeichert wird nur ein Datum: der Tag, für den etwas eingetragen ist.
const files = FileManager.local();
const file = files.joinPath(files.documentsDirectory(), 'finanzblick-widget.txt');

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

const isDone = () => files.fileExists(file) && files.readString(file) === today;
const save = (day) => files.writeString(file, day);

function label(parent, text, font, color) {
  const element = parent.addText(text);
  element.font = font;
  element.textColor = new Color(color);
  element.minimumScaleFactor = 0.7;
  return element;
}

function buildWidget() {
  const done = isDone();
  const text = done ? FARBEN.erledigtText : FARBEN.offenText;
  const quiet = done ? FARBEN.erledigtLeise : FARBEN.offenText;
  const widget = new ListWidget();
  widget.backgroundColor = new Color(done ? FARBEN.erledigt : FARBEN.offen);
  widget.setPadding(14, 14, 14, 14);

  const symbol = SFSymbol.named(done ? 'checkmark.circle.fill' : 'square.and.pencil');
  symbol.applyFont(Font.semiboldSystemFont(30));
  const image = widget.addImage(symbol.image);
  image.imageSize = new Size(34, 34);
  image.tintColor = new Color(done ? FARBEN.erledigtSymbol : FARBEN.offenText);

  widget.addSpacer();
  label(widget, done ? 'Heute eingetragen' : 'Heutige Ausgaben eintragen', Font.boldSystemFont(17), text).lineLimit = 3;
  widget.addSpacer(4);
  // Mit Datum: So fällt auf, wenn iOS das Widget noch nicht erneuert hat.
  const weekday = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'][now.getDay()];
  label(widget, `${weekday}, ${now.getDate()}.${now.getMonth() + 1}. · ${NAME}`, Font.mediumSystemFont(11), quiet).lineLimit = 1;

  // Erledigt gilt bis Mitternacht. Solange offen, schaut das Widget öfter nach.
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  const soon = new Date(now.getTime() + 15 * 60 * 1000);
  widget.refreshAfterDate = done || midnight < soon ? midnight : soon;
  return widget;
}

/** Antippen des Widgets: Status ansehen und bei Bedarf von Hand ändern. */
async function showMenu() {
  const done = isDone();
  const menu = new Alert();
  menu.title = done ? 'Heute eingetragen' : 'Noch nichts eingetragen';
  menu.message = done ? 'Morgen erinnert dich das Widget wieder.' : `Öffne ${NAME} über das App-Symbol und trage deine Ausgaben ein.`;
  menu.addAction(done ? 'Wieder auf offen setzen' : 'Heute erledigt');
  menu.addCancelAction('Schließen');
  if ((await menu.presentAlert()) === 0) save(done ? '' : today);
}

const { status, tag } = args.queryParameters;
if (config.runsInWidget) {
  // Nur anzeigen.
} else if (status === 'erledigt' && /^\d{4}-\d{2}-\d{2}$/.test(tag || '')) {
  save(tag);
} else if (status === 'offen') {
  save('');
} else {
  await showMenu();
}
Script.setWidget(buildWidget());
Script.complete();
