import './ui/styles.css';
import { App } from './app.ts';
import { audio } from './core/audio.ts';
import { persist, save } from './core/store.ts';
import { loadClothes, loadDancer, loadHair } from './dancer/model.ts';
import { bootScreen } from './ui/screens.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Only on the development server: /?xp=5000&gold=9000 to look at any level.
if (import.meta.env.DEV) {
  const q = new URLSearchParams(location.search);
  for (const key of ['xp', 'gold'] as const) if (q.has(key)) save[key] = Math.max(0, Number(q.get(key)) || 0);
  persist();
}

async function boot() {
  const screens = document.querySelector('#screens')!;
  screens.innerHTML = bootScreen(false);
  let dancer, hair, clothes;
  try {
    [dancer, hair, clothes] = await Promise.all([
      loadDancer(),
      loadHair(save.outfit.hair),
      loadClothes(save.outfit),
      // Judgement text is painted on canvas, so the font has to be ready first.
      Promise.race([Promise.all([document.fonts.load("italic 800 30px Kanit"), document.fonts.load('600 18px Kanit')]), wait(2500)]),
    ]);
  } catch (e) {
    console.error(e);
    screens.innerHTML = bootScreen(true);
    document.querySelector('#boot-retry')!.addEventListener('click', () => void boot());
    return;
  }
  const app = new App(dancer, hair, clothes);
  app.stage.setQuality(save.settings.quality);
  Object.assign(window, { __gb: { app, audio, save } });
}

void boot();
