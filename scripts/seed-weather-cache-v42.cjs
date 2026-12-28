/* Peuple WeatherCache (v42) pour tester les chemins cache/stale
   de l'API météo quand Open-Meteo est injoignable (quota IP
   partagé du sandbox). En production le 1er appel passe en live. */
const { PrismaClient } = require('/home/z/my-project/maison-consciente/node_modules/@prisma/client');
const p = new PrismaClient();

const DAKAR_KEY = 'geo-14.72,-17.47';
const PAYLOAD = {
  city: 'Dakar',
  latitude: 14.7167,
  longitude: -17.4677,
  temperature: 28,
  humidity: 45,
  windSpeed: 12,
  condition: 'Ensoleillé',
  icon: '☀️',
  sunset: '18:42',
  sunrise: '07:31',
  isDay: true,
  updatedAt: new Date().toISOString(),
};

async function main() {
  await p.weatherCache.upsert({
    where: { cacheKey: DAKAR_KEY },
    create: { cacheKey: DAKAR_KEY, payload: JSON.stringify(PAYLOAD), fetchedAt: new Date() },
    update: { payload: JSON.stringify(PAYLOAD), fetchedAt: new Date() },
  });
  console.log('WeatherCache seedé :', DAKAR_KEY);
  await p.$disconnect();
}

main().catch((e) => { console.error('ERR:', e.message); process.exit(1); });
