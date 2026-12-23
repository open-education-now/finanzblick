import { isAndroid, isIos, useInstallPrompt } from '../state/device.ts';

const IOS = [
  'Öffne diese Seite in Safari.',
  'Tippe auf das Teilen-Symbol (Quadrat mit Pfeil nach oben). Je nach iOS-Version liegt es hinter den drei Punkten.',
  'Wähle „Zum Home-Bildschirm“ und tippe auf „Hinzufügen“.',
  'Starte die App ab jetzt immer über das neue Symbol.',
];
const ANDROID = [
  'Öffne diese Seite in Chrome.',
  'Tippe oben rechts auf die drei Punkte.',
  'Wähle „Zum Startbildschirm hinzufügen“ und dann „Installieren“.',
  'Starte die App ab jetzt über das neue Symbol.',
];

function Steps({ title, steps }: { title?: string; steps: string[] }) {
  return (
    <>
      {title && <h3 className="zwischentitel">{title}</h3>}
      <ol className="schritte">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
    </>
  );
}

export function InstallGuide() {
  const install = useInstallPrompt();
  return (
    <div className="stapel">
      {install && <button type="button" className="knopf breit" onClick={install}>Jetzt installieren</button>}
      {isIos ? <Steps steps={IOS} /> : isAndroid ? <Steps steps={ANDROID} /> : (
        <>
          <Steps title="iPhone" steps={IOS} />
          <Steps title="Android" steps={ANDROID} />
          <p className="block-text">Am PC kannst du die App direkt im Browser nutzen oder in Chrome und Edge über das Symbol in der Adresszeile installieren.</p>
        </>
      )}
      {isIos && <p className="hinweis"><span>Auf dem iPhone hat die installierte App einen eigenen Speicher. Was du in Safari einträgst, ist dort nicht zu sehen. Richte sie deshalb erst nach der Installation ein.</span></p>}
    </div>
  );
}
