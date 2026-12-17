import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((error) => {
  console.error(error);
  // Angular never started, so without this the user would see an empty page.
  document.body.innerHTML = `<main class="stopped"><div class="card" role="alert">
    <p class="muted">Synthetic Data Factory</p>
    <h1>Could not sign you in</h1>
    <p>The sign-in service did not respond. Reload the page to try again.</p>
    <p><a class="button primary" href="/">Reload the page</a></p></div></main>`;
});
