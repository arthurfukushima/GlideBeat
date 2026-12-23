import './ui/styles.css';
import { App } from './app.ts';
import { audio } from './core/audio.ts';
import { save } from './core/store.ts';

async function boot() {
  // Judgement text is painted on canvas, so the font has to be ready first.
  await Promise.race([
    Promise.all([document.fonts.load("italic 800 30px Kanit"), document.fonts.load('600 18px Kanit')]),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
  const app = new App();
  app.stage.setQuality(save.settings.quality);
  Object.assign(window, { __gb: { app, audio, save } });
}

void boot();
