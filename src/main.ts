import './ui/styles.css';
import { App } from './app.ts';
import { audio } from './core/audio.ts';
import { save } from './core/store.ts';
import { loadClothes, loadDancer, loadHair } from './dancer/model.ts';
import { bootScreen } from './ui/screens.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
