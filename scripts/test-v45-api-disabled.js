/* Test V45 — détection « Photos Picker API non activée » avec le
   message EXACT reçu par l'utilisateur (ticket 29/12/2025). */
const msg =
  'Google Photos Picker API has not been used in project 71775542534 before or it is disabled. ' +
  'Enable it by visiting https://console.developers.google.com/apis/api/photospicker.googleapis.com/overview?project=71775542534 ' +
  'then retry. If you enabled this API recently, wait a few minutes for the action to propagate to our systems and retry.';

function isApiDisabledError(status, message) {
  if (status !== 403 && status !== 400) return false;
  const m = (message ?? '').toLowerCase();
  return (
    m.includes('has not been used in project') ||
    m.includes('enable it by visiting') ||
    m.includes('accessnotconfigured') ||
    m.includes('service_disabled')
  );
}
function extractEnableUrl(message) {
  const match =
    typeof message === 'string'
      ? message.match(/https:\/\/console\.developers\.google\.com\/apis\/api\/[^\s"']+/)
      : null;
  return (
    match?.[0] ??
    'https://console.cloud.google.com/apis/library/photospicker.googleapis.com'
  );
}

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}`); }
}

console.log('— Détection SERVICE_DISABLED —');
check('403 + message exact du ticket → détecté', isApiDisabledError(403, msg));
check('403 + message minuscule → détecté', isApiDisabledError(403, msg.toLowerCase()));
check('403 « accessNotConfigured » → détecté', isApiDisabledError(403, 'Google APIs error - accessNotConfigured'));
check('400 + message désactivé → détecté', isApiDisabledError(400, 'API not been used in project X. Enable it by visiting ...'));
check('200 → NON détecté', !isApiDisabledError(200, msg));
check('403 + autre message (scope) → NON détecté par v45', !isApiDisabledError(403, 'Request had insufficient authentication scopes'));
check('403 + session expirée → NON détecté', !isApiDisabledError(403, 'Requested entity was not found.'));
check('message vide → NON détecté', !isApiDisabledError(403, ''));

console.log('— Extraction du lien d\'activation —');
const url = extractEnableUrl(msg);
check('URL extraite = lien console.developers.google.com', url === 'https://console.developers.google.com/apis/api/photospicker.googleapis.com/overview?project=71775542534');
check('URL contient project=71775542534', url.includes('project=71775542534'));
check('URL contient photospicker.googleapis.com', url.includes('photospicker.googleapis.com'));
check('repli si message sans URL → bibliothèque d\'APIs', extractEnableUrl('API disabled') === 'https://console.cloud.google.com/apis/library/photospicker.googleapis.com');
check('repli si message vide', extractEnableUrl(undefined).startsWith('https://console.cloud.google.com/apis/library/'));
check('URL ne se termine pas par du texte parasite ("then")', !/\s/.test(url));

console.log(`\nRésultat : ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
